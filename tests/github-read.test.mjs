import test from 'node:test';
import assert from 'node:assert/strict';
import {readGitHubJSON} from '../scripts/github-read.mjs';

const endpoint = 'repos/example/newsletter/git/ref/heads/main';
const transport = Object.assign(new Error('private details'), {stderr: 'error connecting to api.github.com'});

test('a GitHub read retries transient transport once and uses the bounded read-only command', async () => {
  let calls = 0, waits = 0;
  const execute = async (program, args, options) => {
    assert.equal(program, 'gh');
    assert.deepEqual(args, ['api', endpoint]);
    assert.ok(options.timeout > 0 && options.maxBuffer > 0);
    if (++calls === 1) throw transport;
    return {stdout: '{"fresh":true}'};
  };
  const result = await readGitHubJSON(endpoint, {execute, wait: async () => { waits++; }});
  assert.deepEqual(result, {fresh: true});
  assert.equal(calls, 2);
  assert.equal(waits, 1);
});

for (const [detail, code, calls] of [
  ['bad credentials (HTTP 401)', 'GITHUB_ACCESS', 1],
  ['API rate limit exceeded (HTTP 403)', 'GITHUB_RATE_LIMIT', 1],
  ['Not Found (HTTP 404)', 'GITHUB_NOT_FOUND', 1],
  ['unknown', 'GITHUB_UNAVAILABLE', 1],
  ['Service Unavailable (HTTP 503)', 'GITHUB_TRANSPORT', 2]
]) test(`GitHub failure is classified and private diagnostics stay out of logs: ${code}`, async () => {
  let attempts = 0;
  const execute = async () => {
    attempts++;
    throw Object.assign(new Error('sensitive marker'), {stdout:'sensitive marker', stderr:detail+' sensitive marker'});
  };
  await assert.rejects(readGitHubJSON(endpoint, {execute, wait: async () => {}}), error => {
    assert.equal(error.code, code);
    assert.doesNotMatch(String(error.stack), /sensitive marker/);
    assert.equal(error.stderr, undefined);
    return true;
  });
  assert.equal(attempts, calls);
});

test('invalid JSON fails closed and scheduler can own transport retry', async () => {
  await assert.rejects(readGitHubJSON(endpoint, {execute: async () => ({stdout:'sensitive non-JSON'})}), {code:'GITHUB_INVALID'});
  let calls = 0;
  await assert.rejects(readGitHubJSON(endpoint, {retry: false, execute: async () => { calls++; throw transport; }}), {code:'GITHUB_TRANSPORT'});
  assert.equal(calls, 1);
});
