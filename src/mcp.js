'use strict';

// Minimal MCP stdio server (JSON-RPC 2.0, newline-delimited).
// Tools: list_sessions, get_session, queue_reply.

const readline = require('node:readline');
const { inboxFor } = require('./server');
const store = require('./store');

const TOOLS = [
  {
    name: 'list_sessions',
    description: 'List agent sessions in the inbox, most urgent first (waiting/error before running/done).',
    inputSchema: { type: 'object', properties: { state: { type: 'string', enum: ['waiting', 'error', 'running', 'idle', 'done'] } } },
  },
  {
    name: 'get_session',
    description: 'Read the full message history of one session by id (file name).',
    inputSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
  },
  {
    name: 'queue_reply',
    description: 'Queue a reply for a session. Wrapper scripts drain the outbox and deliver it to the agent.',
    inputSchema: {
      type: 'object',
      properties: { sessionId: { type: 'string' }, text: { type: 'string' } },
      required: ['sessionId', 'text'],
    },
  },
];

function callTool(dir, name, args = {}) {
  if (name === 'list_sessions') {
    const { items } = inboxFor(dir);
    return args.state ? items.filter((i) => i.state === args.state) : items;
  }
  if (name === 'get_session') {
    const session = store.scanSessions(dir).find((s) => s.id === args.sessionId);
    if (!session) throw new Error(`unknown session: ${args.sessionId}`);
    return { id: session.id, messages: session.messages };
  }
  if (name === 'queue_reply') {
    return store.queueReply(dir, args.sessionId, args.text);
  }
  throw new Error(`unknown tool: ${name}`);
}

function handleMessage(dir, msg) {
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') {
    return reply({
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'in-8', version: '1.0.0' },
    });
  }
  if (msg.method === 'tools/list') return reply({ tools: TOOLS });
  if (msg.method === 'tools/call') {
    try {
      const value = callTool(dir, msg.params.name, msg.params.arguments || {});
      return reply({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });
    } catch (err) {
      return reply({ content: [{ type: 'text', text: err.message }], isError: true });
    }
  }
  if (msg.id != null) {
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `method not found: ${msg.method}` } };
  }
  return null;
}

function runMcp(dir, input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const response = handleMessage(dir, msg);
    if (response) output.write(`${JSON.stringify(response)}\n`);
  });
  return rl;
}

module.exports = { TOOLS, callTool, handleMessage, runMcp };
