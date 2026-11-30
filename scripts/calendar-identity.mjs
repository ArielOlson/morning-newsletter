import assert from 'node:assert/strict';

// Google’s literal "primary" is relative to an authenticated account. Only an
// explicit calendar ID identifies the same shared calendar across connections.
export function calendarIdentity(entry) {
  assert.ok(typeof entry?.calendarId === 'string' && entry.calendarId.length, 'A configured calendar identity is required');
  if (entry.calendarId === 'primary') {
    assert.ok(typeof entry.linkId === 'string' && entry.linkId.length, 'A primary calendar requires its configured account connection');
    return JSON.stringify(['account-primary', entry.linkId]);
  }
  return JSON.stringify(['explicit-calendar', entry.calendarId]);
}
