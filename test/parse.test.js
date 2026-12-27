'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseSessionText, detectState, summarize, titleOf } = require('../src/parse');

test('parses role/content JSONL', () => {
  const s = parseSessionText('{"role":"user","content":"hi"}\n{"role":"assistant","content":"hello"}', 'a.jsonl');
  assert.equal(s.format, 'jsonl');
  assert.equal(s.messages.length, 2);
  assert.equal(s.messages[1].text, 'hello');
});

test('parses nested message and content-part shapes', () => {
  const s = parseSessionText([
    '{"message":{"role":"assistant","content":[{"type":"text","text":"part one"},{"type":"text","text":"part two"}]}}',
    '{"type":"message","role":"human","text":"thanks"}',
  ].join('\n'), 'b.jsonl');
  assert.equal(s.messages[0].text, 'part one\npart two');
  assert.equal(s.messages[1].role, 'user');
});

test('parses prefixed plain-text logs', () => {
  const s = parseSessionText('user: do it\nassistant: on it\nbare line', 'c.log');
  assert.equal(s.format, 'text');
  assert.deepEqual(s.messages.map((m) => m.role), ['user', 'assistant', 'assistant']);
});

test('waiting when the last assistant message asks a question', () => {
  const s = parseSessionText('{"role":"assistant","content":"Should I delete the old table?"}', 'd');
  assert.equal(detectState(s.messages), 'waiting');
});

test('waiting on approval phrasing without a question mark', () => {
  const s = parseSessionText('{"role":"assistant","content":"Plan ready. Please confirm to continue [y/n]"}', 'd');
  assert.equal(detectState(s.messages), 'waiting');
});

test('error when newest output failed', () => {
  const s = parseSessionText('user: go\nassistant: Error: build failed', 'e.log');
  assert.equal(detectState(s.messages), 'error');
});

test('done when the agent reports completion', () => {
  const s = parseSessionText('{"role":"assistant","content":"Done, all tests pass."}', 'f');
  assert.equal(detectState(s.messages), 'done');
});

test('running when the last message is fresh or from the user', () => {
  const now = Date.now();
  const fresh = [{ role: 'assistant', text: 'working on it', ts: now - 1000 }];
  assert.equal(detectState(fresh, now), 'running');
  const userLast = [{ role: 'user', text: 'and also this', ts: null }];
  assert.equal(detectState(userLast, now), 'running');
});

test('idle for old, quiet sessions', () => {
  const now = Date.now();
  const old = [{ role: 'assistant', text: 'here is the summary', ts: now - 86400000 }];
  assert.equal(detectState(old, now), 'idle');
  assert.equal(detectState([], now), 'idle');
});

test('summary and title come from the right messages', () => {
  const s = parseSessionText('{"role":"user","content":"Build the thing"}\n{"role":"assistant","content":"Built it"}', 'g');
  assert.equal(titleOf(s.messages, 'g'), 'Build the thing');
  assert.equal(summarize(s.messages), 'Built it');
});
