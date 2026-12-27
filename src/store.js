'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseSessionText } = require('./parse');

const SESSION_EXTENSIONS = new Set(['.jsonl', '.log', '.txt', '.md']);

function scanSessions(dir) {
  const sessions = [];
  if (!fs.existsSync(dir)) return sessions;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!SESSION_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const full = path.join(dir, entry.name);
    const stat = fs.statSync(full);
    const parsed = parseSessionText(fs.readFileSync(full, 'utf8'), entry.name);
    sessions.push({ ...parsed, path: full, mtime: stat.mtimeMs });
  }
  sessions.sort((a, b) => a.id.localeCompare(b.id));
  return sessions;
}

function statePath(dir) { return path.join(dir, '.in8-state.json'); }
function outboxPath(dir) { return path.join(dir, 'outbox.jsonl'); }

function loadState(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(statePath(dir), 'utf8'));
    return { read: Array.isArray(data.read) ? data.read : [] };
  } catch {
    return { read: [] };
  }
}

function saveState(dir, state) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath(dir), `${JSON.stringify(state, null, 2)}\n`);
}

function markRead(dir, sessionId) {
  const state = loadState(dir);
  if (!state.read.includes(sessionId)) state.read.push(sessionId);
  saveState(dir, state);
  return state;
}

function readOutbox(dir) {
  const file = outboxPath(dir);
  if (!fs.existsSync(file)) return [];
  const entries = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { entries.push(JSON.parse(line)); } catch { /* skip corrupt line */ }
  }
  return entries;
}

function queueReply(dir, sessionId, text, now = Date.now()) {
  const clean = String(text || '').trim();
  if (!sessionId) throw new Error('session id is required');
  if (!clean) throw new Error('reply text is empty');
  fs.mkdirSync(dir, { recursive: true });
  const entry = { sessionId, text: clean, ts: now, status: 'queued' };
  fs.appendFileSync(outboxPath(dir), `${JSON.stringify(entry)}\n`);
  return entry;
}

function queuedCounts(dir) {
  const counts = new Map();
  for (const entry of readOutbox(dir)) {
    if (entry.status === 'queued') counts.set(entry.sessionId, (counts.get(entry.sessionId) || 0) + 1);
  }
  return counts;
}

// Drain queued replies for one session (or all), marking them sent.
// Agents and wrapper scripts call this to pick up answers typed in the inbox.
function drainOutbox(dir, sessionId = null) {
  const entries = readOutbox(dir);
  const drained = [];
  for (const entry of entries) {
    if (entry.status === 'queued' && (sessionId == null || entry.sessionId === sessionId)) {
      entry.status = 'sent';
      drained.push(entry);
    }
  }
  if (drained.length) {
    fs.writeFileSync(outboxPath(dir), entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  }
  return drained;
}

module.exports = {
  scanSessions, loadState, saveState, markRead,
  readOutbox, queueReply, queuedCounts, drainOutbox, outboxPath, statePath,
};
