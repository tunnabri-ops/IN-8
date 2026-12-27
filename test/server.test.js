'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { serve } = require('../src/server');
const { handleMessage } = require('../src/mcp');

let server;
let base;
let dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'in8-web-'));
  fs.writeFileSync(path.join(dir, 'wait.jsonl'),
    '{"role":"user","content":"Ship it"}\n{"role":"assistant","content":"Should I ship now?"}\n');
  server = await serve(dir, 0, '127.0.0.1');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('GET / serves the inbox page', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /IN-8/);
});

test('GET /api/sessions lists with counts and filters', async () => {
  const data = await (await fetch(`${base}/api/sessions`)).json();
  assert.equal(data.counts.waiting, 1);
  assert.equal(data.items[0].id, 'wait.jsonl');
  const none = await (await fetch(`${base}/api/sessions?state=done`)).json();
  assert.equal(none.items.length, 0);
});

test('GET /api/sessions/:id returns history, 404 for unknown', async () => {
  const data = await (await fetch(`${base}/api/sessions/wait.jsonl`)).json();
  assert.equal(data.messages.length, 2);
  const missing = await fetch(`${base}/api/sessions/nope.jsonl`);
  assert.equal(missing.status, 404);
});

test('POST /api/reply queues and marks read; drain delivers once', async () => {
  const res = await fetch(`${base}/api/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'wait.jsonl', text: 'yes ship it' }),
  });
  assert.equal(res.status, 201);
  const drained = await (await fetch(`${base}/api/drain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'wait.jsonl' }),
  })).json();
  assert.equal(drained.drained.length, 1);
  assert.equal(drained.drained[0].text, 'yes ship it');
});

test('GET /api/digest returns markdown', async () => {
  const res = await fetch(`${base}/api/digest`);
  assert.match(await res.text(), /# Agent inbox digest/);
});

test('MCP tools list, call, and error paths', () => {
  const list = handleMessage(dir, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['list_sessions', 'get_session', 'queue_reply']);
  const call = handleMessage(dir, {
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'list_sessions', arguments: { state: 'waiting' } },
  });
  assert.match(call.result.content[0].text, /wait\.jsonl/);
  const bad = handleMessage(dir, {
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'get_session', arguments: { sessionId: 'nope' } },
  });
  assert.equal(bad.result.isError, true);
});
