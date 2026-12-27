'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildInbox, filterInbox, countsByState, digestMarkdown } = require('../src/inbox');
const store = require('../src/store');

function session(id, text) {
  const { parseSessionText } = require('../src/parse');
  return parseSessionText(text, id);
}

test('waiting and error sessions sort before done ones', () => {
  const items = buildInbox([
    session('done.jsonl', '{"role":"assistant","content":"Done, all tests pass."}'),
    session('wait.jsonl', '{"role":"assistant","content":"Should I proceed?"}'),
    session('err.jsonl', '{"role":"assistant","content":"Error: it failed"}'),
  ]);
  assert.deepEqual(items.map((i) => i.id), ['wait.jsonl', 'err.jsonl', 'done.jsonl']);
});

test('unread waiting sessions get a priority boost', () => {
  const sessions = [
    session('a.jsonl', '{"role":"assistant","content":"Proceed?"}'),
    session('b.jsonl', '{"role":"assistant","content":"Proceed?"}'),
  ];
  const items = buildInbox(sessions, { readIds: new Set(['a.jsonl']) });
  assert.equal(items[0].id, 'b.jsonl');
});

test('filter by state, query, and unread', () => {
  const items = buildInbox([
    session('auth.jsonl', '{"role":"user","content":"Fix auth"}\n{"role":"assistant","content":"Proceed?"}'),
    session('db.jsonl', '{"role":"assistant","content":"Done."}'),
  ], { readIds: new Set(['db.jsonl']) });
  assert.equal(filterInbox(items, { state: 'waiting' }).length, 1);
  assert.equal(filterInbox(items, { query: 'auth' }).length, 1);
  assert.equal(filterInbox(items, { unread: true }).length, 1);
  assert.equal(filterInbox(items, { query: 'nope' }).length, 0);
});

test('counts and digest group by state', () => {
  const items = buildInbox([
    session('a.jsonl', '{"role":"assistant","content":"Proceed?"}'),
    session('b.jsonl', '{"role":"assistant","content":"Done."}'),
  ]);
  const counts = countsByState(items);
  assert.equal(counts.waiting, 1);
  assert.equal(counts.done, 1);
  const digest = digestMarkdown(items, 0);
  assert.match(digest, /## Waiting \(1\)/);
  assert.match(digest, /## Done \(1\)/);
});

test('store: scan, queue, drain, and read state round-trip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'in8-'));
  fs.writeFileSync(path.join(dir, 'one.jsonl'), '{"role":"assistant","content":"Proceed?"}\n');
  fs.writeFileSync(path.join(dir, 'notes.bin'), 'ignored');
  const sessions = store.scanSessions(dir);
  assert.equal(sessions.length, 1);

  const entry = store.queueReply(dir, 'one.jsonl', 'yes, go ahead');
  assert.equal(entry.status, 'queued');
  assert.equal(store.queuedCounts(dir).get('one.jsonl'), 1);
  assert.throws(() => store.queueReply(dir, 'one.jsonl', '  '), /empty/);

  const drained = store.drainOutbox(dir, 'one.jsonl');
  assert.equal(drained.length, 1);
  assert.equal(drained[0].text, 'yes, go ahead');
  assert.equal(store.drainOutbox(dir).length, 0);
  assert.equal(store.readOutbox(dir)[0].status, 'sent');

  store.markRead(dir, 'one.jsonl');
  assert.deepEqual(store.loadState(dir).read, ['one.jsonl']);
});
