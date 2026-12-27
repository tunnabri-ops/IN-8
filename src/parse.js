'use strict';

// Parse agent session logs into a common shape.
// Supported inputs:
//   - JSONL, one object per line, in the common shapes agents emit:
//       { role, content, ts }            { type: 'message', role, text }
//       { message: { role, content } }   { event: 'assistant', data: '...' }
//       content may be a string or an array of { type: 'text', text } parts
//   - Plain text logs with "user:" / "assistant:" / "system:" prefixes,
//     or bare lines (treated as assistant output).

const WAITING_PATTERNS = [
  /\?\s*$/,
  /\[y\/n\]/i,
  /\b(should i|do you want|please confirm|waiting for (your|input|approval)|approve|approval needed|shall i|may i proceed|continue\?|proceed\?)\b/i,
];
const ERROR_PATTERNS = [
  /\b(error|failed|failure|exception|traceback|fatal|crash(ed)?)\b/i,
];
const DONE_PATTERNS = [
  /\b(done|completed|complete|finished|all tests pass|successfully)\b/i,
  /[✓✔]/,
];

function toText(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        if (part && typeof part.content === 'string') return part.content;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (typeof content === 'object' && typeof content.text === 'string') return content.text;
  return String(content);
}

function toTime(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function normalizeRole(role) {
  const r = String(role || 'assistant').toLowerCase();
  if (r === 'human') return 'user';
  if (['user', 'assistant', 'system', 'tool'].includes(r)) return r;
  return 'assistant';
}

function normalizeRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const inner = record.message && typeof record.message === 'object' ? record.message : record;
  const role = normalizeRole(inner.role || record.role || record.event || record.type);
  const text = toText(
    inner.content != null ? inner.content
      : inner.text != null ? inner.text
        : record.data != null ? record.data
          : record.text,
  ).trim();
  if (!text) return null;
  const ts = toTime(record.ts != null ? record.ts : record.timestamp != null ? record.timestamp : inner.ts);
  return { role, text, ts };
}

function parseSessionText(text, name) {
  const messages = [];
  let jsonLines = 0;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('{')) {
      try {
        const msg = normalizeRecord(JSON.parse(line));
        if (msg) { messages.push(msg); jsonLines += 1; continue; }
      } catch { /* fall through to plain text */ }
    }
    const prefixed = line.match(/^(user|assistant|system|tool|human)\s*:\s*(.*)$/i);
    if (prefixed) {
      messages.push({ role: normalizeRole(prefixed[1]), text: prefixed[2], ts: null });
    } else {
      messages.push({ role: 'assistant', text: line, ts: null });
    }
  }
  return { id: name, messages, format: jsonLines > 0 ? 'jsonl' : 'text' };
}

function lastOfRole(messages, role) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === role) return messages[i];
  }
  return null;
}

function detectState(messages, now = Date.now(), runningWindowMs = 5 * 60 * 1000) {
  if (!messages.length) return 'idle';
  const last = messages[messages.length - 1];
  const lastAssistant = lastOfRole(messages, 'assistant');
  const tail = messages.slice(-2).map((m) => m.text).join('\n');

  if (last.role !== 'user' && ERROR_PATTERNS.some((re) => re.test(tail)) &&
      !(lastAssistant && DONE_PATTERNS.some((re) => re.test(lastAssistant.text)) && !ERROR_PATTERNS.some((re) => re.test(lastAssistant.text)))) {
    // Only call it an error when the newest output itself looks broken.
    if (ERROR_PATTERNS.some((re) => re.test(last.text))) return 'error';
  }
  if (lastAssistant && last.role === 'assistant' &&
      WAITING_PATTERNS.some((re) => re.test(lastAssistant.text.trim()))) {
    return 'waiting';
  }
  if (lastAssistant && last.role === 'assistant' &&
      DONE_PATTERNS.some((re) => re.test(lastAssistant.text))) {
    return 'done';
  }
  if (last.ts != null && now - last.ts <= runningWindowMs && now >= last.ts) return 'running';
  if (last.role === 'user') return 'running';
  return 'idle';
}

function summarize(messages, maxLength = 140) {
  const candidate = lastOfRole(messages, 'assistant') || messages[messages.length - 1];
  if (!candidate) return '';
  const flat = candidate.text.replace(/\s+/g, ' ').trim();
  return flat.length > maxLength ? `${flat.slice(0, maxLength - 1)}…` : flat;
}

function titleOf(messages, fallback) {
  const firstUser = messages.find((m) => m.role === 'user');
  if (!firstUser) return fallback;
  const flat = firstUser.text.replace(/\s+/g, ' ').trim();
  return flat.length > 72 ? `${flat.slice(0, 71)}…` : flat;
}

module.exports = {
  parseSessionText, detectState, summarize, titleOf, normalizeRecord, toText,
  WAITING_PATTERNS, ERROR_PATTERNS, DONE_PATTERNS,
};
