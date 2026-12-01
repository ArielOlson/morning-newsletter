import test from 'node:test';
import assert from 'node:assert/strict';
import {readRecommendationState} from '../scripts/recommendation-state.mjs';
import {encrypt} from '../src/crypto.mjs';
import {emptyState, syncRepo} from '../src/sync.mjs';

const password = 'state-read-fixture';
const repo = {private: true, full_name: syncRepo};
const endpoint = 'repos/' + syncRepo;
const contents = endpoint + '/contents/state.enc.json?ref=main';
const readSecurity = async () => JSON.stringify({password});

test('each state read checks the designated repository and restores the latest confirmed choices', async () => {
  const requests = [];
  let file;
  const readGitHub = async (path, options) => {
    requests.push([path, options.retry]);
    return path === endpoint ? repo : file;
  };
  for (const [sha, mark] of [['a'.repeat(40), true], ['b'.repeat(40), null]]) {
    const state = emptyState();
    state.history.completed.fixture = mark;
    const envelope = await encrypt(JSON.stringify(state), password);
    file = {type: 'file', encoding: 'base64', sha, content: btoa(JSON.stringify(envelope)).match(/.{1,60}/g).join('\n')};
    const before = Date.now();
    const restored = await readRecommendationState({retry: false, readGitHub, readSecurity});
    assert.deepEqual(restored.state, state);
    assert.equal(restored.sha, sha);
    assert.ok(Date.parse(restored.checkedAt) >= before && Date.parse(restored.checkedAt) <= Date.now());
  }
  assert.deepEqual(requests, [[endpoint, false], [contents, false], [endpoint, false], [contents, false]]);
});

test('state validation distinguishes local configuration, remote content and repository identity without exposing input', async () => {
  const file = {type: 'file', encoding: 'base64', sha: 'a'.repeat(40), content: btoa('private fixture value')};
  const failure = async (repository, entry, config, code) => {
    let count = 0;
    await assert.rejects(readRecommendationState({
      readGitHub: async path => { count++; return path === endpoint ? repository : entry; },
      readSecurity: async () => config
    }), error => error.code === code && !error.message.includes('private fixture value'));
    assert.equal(count, code === 'STATE_REPOSITORY_INVALID' ? 1 : 2);
  };
  await failure({...repo, private: false}, file, '', 'STATE_REPOSITORY_INVALID');
  await failure({...repo, full_name: 'other/repo'}, file, '', 'STATE_REPOSITORY_INVALID');
  await failure(repo, {...file, sha: ''}, '', 'STATE_INVALID');
  await failure(repo, {...file, encoding: 'none'}, '', 'STATE_INVALID');
  await failure(repo, file, 'private fixture value', 'STATE_CONFIG_INVALID');
  await failure(repo, file, await readSecurity(), 'STATE_INVALID');
  const badState = await encrypt(JSON.stringify({version: 999, private: 'private fixture value'}), password);
  await failure(repo, {...file, content: btoa(JSON.stringify(badState))}, await readSecurity(), 'STATE_INVALID');
  const denied = Object.assign(new Error('GitHub denied access.'), {code: 'GITHUB_ACCESS'});
  await assert.rejects(readRecommendationState({readGitHub: async () => { throw denied; }}), error => error === denied);
});
