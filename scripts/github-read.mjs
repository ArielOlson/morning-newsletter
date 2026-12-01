import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';

const exec = promisify(execFile);
const messages = {
  GITHUB_TRANSPORT: 'Could not reach GitHub to verify the current data.',
  GITHUB_ACCESS: 'GitHub denied access. Check the credentials on the producing server.',
  GITHUB_RATE_LIMIT: 'GitHub rate-limited the verification request.',
  GITHUB_NOT_FOUND: 'GitHub could not find the requested resource with the current credentials.',
  GITHUB_UNAVAILABLE: 'The GitHub read could not be completed.',
  GITHUB_INVALID: 'GitHub returned an invalid response.'
};
const failure = code => Object.assign(new Error(messages[code]), {code});

export function classifyGitHubReadError(error) {
  const detail = String(error.stderr || '');
  if (/rate limit|HTTP 429/i.test(detail)) return 'GITHUB_RATE_LIMIT';
  if (/HTTP (401|403)\b|authentication required|gh auth login|bad credentials/i.test(detail)) return 'GITHUB_ACCESS';
  if (/HTTP 404\b/i.test(detail)) return 'GITHUB_NOT_FOUND';
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'GITHUB_UNAVAILABLE';
  if ((error.killed && error.signal === 'SIGKILL') ||
      /HTTP (408|502|503|504)\b|error connecting to|connection (reset|refused)|timed? ?out|no such host|temporary failure in name resolution|TLS handshake timeout|unexpected EOF|network is unreachable/i.test(detail)) return 'GITHUB_TRANSPORT';
  return 'GITHUB_UNAVAILABLE';
}

// Read-only gh invocations. Never attach the raw command error to a diagnostic:
// stdout and stderr can contain private configuration and state payloads.
export async function readGitHubJSON(endpoint, {retry = true, execute = exec, wait = delay} = {}) {
  for (let attempt = 0; ; attempt++) {
    let stdout;
    try {
      ({stdout} = await execute('gh', ['api', endpoint], {
        encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL', maxBuffer: 6000000
      }));
    } catch (error) {
      const code = classifyGitHubReadError(error);
      if (retry && !attempt && code === 'GITHUB_TRANSPORT') { await wait(1000); continue; }
      throw failure(code);
    }
    try { return JSON.parse(stdout); } catch { throw failure('GITHUB_INVALID'); }
  }
}
