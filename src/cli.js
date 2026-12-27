'use strict';

const path = require('node:path');
const { filterInbox, countsByState, digestMarkdown } = require('./inbox');
const { inboxFor, serve } = require('./server');
const { runMcp } = require('./mcp');
const store = require('./store');

const HELP = `IN-8 — every coding agent session in one inbox

Usage: in-8 <command> [options]

Commands:
  list [--state waiting|error|running|idle|done] [--q text] [--unread] [--json]
  show <session-id> [--json]
  reply <session-id> <text...>
  drain [session-id]        Print queued replies and mark them sent
  digest                    Markdown summary grouped by state
  serve [--port 8420] [--host 127.0.0.1]
  demo                      List the bundled example sessions
  mcp                       MCP stdio server for AI agents

Options:
  --dir <path>              Sessions directory (default: ./sessions or $IN8_DIR)

Sessions are .jsonl/.log/.txt/.md files, one per agent run.
Replies are appended to <dir>/outbox.jsonl for wrapper scripts to deliver.`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      if (['json', 'unread'].includes(key)) args[key] = true;
      else { args[key] = argv[i + 1]; i += 1; }
    } else {
      args._.push(token);
    }
  }
  return args;
}

function sessionsDir(args) {
  return path.resolve(args.dir || process.env.IN8_DIR || 'sessions');
}

const STATE_LABEL = { waiting: 'WAIT ', error: 'ERROR', running: 'RUN  ', idle: 'IDLE ', done: 'DONE ' };

async function main(argv = process.argv.slice(2), out = console.log) {
  const args = parseArgs(argv);
  const command = args._[0] || 'list';
  const dir = command === 'demo'
    ? path.join(__dirname, '..', 'examples', 'sessions')
    : sessionsDir(args);

  if (command === 'help' || command === '--help' || command === '-h') { out(HELP); return 0; }

  if (command === 'list' || command === 'demo') {
    const { items } = inboxFor(dir);
    const filtered = filterInbox(items, { state: args.state, query: args.q, unread: args.unread });
    if (args.json) { out(JSON.stringify(filtered, null, 2)); return 0; }
    const counts = countsByState(items);
    out(`${items.length} session(s) in ${dir} — waiting ${counts.waiting}, error ${counts.error}, running ${counts.running}, idle ${counts.idle}, done ${counts.done}`);
    for (const item of filtered) {
      out(`${STATE_LABEL[item.state]} ${item.id}${item.read ? '' : ' *'}  ${item.title}`);
      if (item.summary) out(`       ${item.summary}`);
    }
    if (!filtered.length) out('Nothing matches.');
    return 0;
  }

  if (command === 'show') {
    const id = args._[1];
    const session = store.scanSessions(dir).find((s) => s.id === id);
    if (!session) { out(`Unknown session: ${id}`); return 1; }
    if (args.json) { out(JSON.stringify(session, null, 2)); return 0; }
    for (const msg of session.messages) out(`${msg.role}: ${msg.text}`);
    return 0;
  }

  if (command === 'reply') {
    const [, id, ...rest] = args._;
    const entry = store.queueReply(dir, id, rest.join(' '));
    store.markRead(dir, id);
    out(`Queued reply for ${entry.sessionId}: ${entry.text}`);
    return 0;
  }

  if (command === 'drain') {
    const drained = store.drainOutbox(dir, args._[1] || null);
    if (args.json) { out(JSON.stringify(drained, null, 2)); return 0; }
    for (const entry of drained) out(`${entry.sessionId}\t${entry.text}`);
    if (!drained.length) out('Outbox is empty.');
    return 0;
  }

  if (command === 'digest') {
    out(digestMarkdown(inboxFor(dir).items));
    return 0;
  }

  if (command === 'serve') {
    const port = Number(args.port || 8420);
    const host = args.host || '127.0.0.1';
    const server = await serve(dir, port, host);
    out(`IN-8 inbox at http://${host}:${server.address().port}/  (sessions: ${dir})`);
    if (host !== '127.0.0.1' && host !== 'localhost') {
      out('Warning: bound beyond localhost with no authentication. Use only on a trusted network.');
    }
    return 0;
  }

  if (command === 'mcp') { runMcp(dir); return 0; }

  out(`Unknown command: ${command}\n\n${HELP}`);
  return 1;
}

module.exports = { main, parseArgs, HELP };
