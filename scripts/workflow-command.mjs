import {spawn} from 'node:child_process';

const minute = 60_000;
// Build also verifies complete published history during missed-day recovery.
const budgets = Object.freeze({refresh: 15 * minute, 'publish:newsletter': 15 * minute, 'verify:live': 10 * minute, test: 5 * minute, build: 15 * minute});
export function workflowCommandTimeout(program, args = []) {
  if (program === 'gh') return 30_000;
  if (program === 'pnpm' && Object.hasOwn(budgets, args[0])) return budgets[args[0]];
  throw Error('No bounded workflow budget is configured for this command');
}

// Each stage owns a process group so pnpm, Node and their subprocesses stop
// together. Keep escalation alive after the leader exits: its children may
// ignore TERM or outlive the inherited output streams.
export function runWorkflowCommand(program, args, {capture = false, cwd, env = process.env, timeoutMs = workflowCommandTimeout(program, args), killGraceMs = 5000} = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 15 * minute || !Number.isSafeInteger(killGraceMs) || killGraceMs <= 0 || killGraceMs > 10_000) throw Error('Invalid bounded workflow command timing');
  return new Promise((resolve, reject) => {
    const grouped = process.platform !== 'win32';
    let child, timer, killer, failure, closed = false, stopping = false, stopped = false, settled = false, output = '', bytes = 0;
    const error = (code, message) => Object.assign(Error(`${message}; progress retained`), {code});
    const clean = () => {
      clearTimeout(timer); clearTimeout(killer);
      process.removeListener('SIGTERM', interrupted); process.removeListener('SIGINT', interrupted);
    };
    const finish = () => {
      if (settled || !closed || (stopping && !stopped)) return;
      settled = true; clean(); failure ? reject(failure) : resolve(output);
    };
    const signal = name => {
      if (!child?.pid) return;
      try { if (grouped) process.kill(-child.pid, name); else child.kill(name); } catch (e) { if (e.code !== 'ESRCH') failure ||= error('COMMAND_STOP_FAILED', 'The workflow command could not be stopped cleanly'); }
    };
    const stop = reason => {
      failure ||= reason;
      if (stopping || settled) return;
      stopping = true; clearTimeout(timer); signal('SIGTERM');
      killer = setTimeout(() => { signal('SIGKILL'); stopped = true; finish(); }, killGraceMs);
    };
    const interrupted = () => stop(error('COMMAND_INTERRUPTED', 'The workflow command was interrupted'));
    try { child = spawn(program, args, {cwd, env, detached: grouped, stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit']}); }
    catch { closed = true; failure = error('COMMAND_START_FAILED', 'The workflow command could not start'); finish(); return; }
    process.on('SIGTERM', interrupted); process.on('SIGINT', interrupted);
    timer = setTimeout(() => stop(error('COMMAND_TIMED_OUT', `The workflow command exceeded its ${timeoutMs} ms limit`)), timeoutMs);
    if (capture) {
      child.stdout.on('data', chunk => { bytes += chunk.length; if (bytes > 16_000_000) stop(error('COMMAND_OUTPUT_LIMIT', 'The workflow command exceeded its capture limit')); else output += chunk; });
      child.stderr.resume();
    }
    child.once('error', () => {
      failure ||= error('COMMAND_START_FAILED', 'The workflow command could not start');
      if (!child.pid) { closed = true; finish(); } else stop(failure);
    });
    child.once('close', code => {
      closed = true;
      if (code !== 0 && !failure) stop(error('COMMAND_FAILED', 'The workflow command failed'));
      finish();
    });
  });
}
