'use strict';

const { detectState, summarize, titleOf } = require('./parse');

const STATE_PRIORITY = { waiting: 100, error: 90, running: 50, idle: 20, done: 10 };
const STATES = Object.keys(STATE_PRIORITY);

function enrichSession(session, options = {}) {
  const now = options.now != null ? options.now : Date.now();
  const state = detectState(session.messages, now, options.runningWindowMs);
  const timestamps = session.messages.map((m) => m.ts).filter((t) => t != null);
  const lastTs = timestamps.length ? Math.max(...timestamps) : (session.mtime || null);
  const read = Boolean(options.readIds && options.readIds.has(session.id));
  let score = STATE_PRIORITY[state] || 0;
  if (!read && (state === 'waiting' || state === 'error')) score += 15;
  if (lastTs != null) {
    const ageHours = Math.max(0, (now - lastTs) / 3600000);
    score += Math.max(0, 10 - ageHours); // fresher sessions float up, capped
  }
  return {
    id: session.id,
    title: titleOf(session.messages, session.id),
    state,
    summary: summarize(session.messages),
    messageCount: session.messages.length,
    lastTs,
    read,
    score: Math.round(score * 10) / 10,
    format: session.format || 'text',
    queuedReplies: options.queuedCounts ? (options.queuedCounts.get(session.id) || 0) : 0,
  };
}

function buildInbox(sessions, options = {}) {
  const items = sessions.map((s) => enrichSession(s, options));
  items.sort((a, b) => (b.score - a.score) || ((b.lastTs || 0) - (a.lastTs || 0)) || a.id.localeCompare(b.id));
  return items;
}

function filterInbox(items, filter = {}) {
  return items.filter((item) => {
    if (filter.state && item.state !== filter.state) return false;
    if (filter.unread && item.read) return false;
    if (filter.query) {
      const q = filter.query.toLowerCase();
      const haystack = `${item.id} ${item.title} ${item.summary}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function countsByState(items) {
  const counts = Object.fromEntries(STATES.map((s) => [s, 0]));
  for (const item of items) counts[item.state] = (counts[item.state] || 0) + 1;
  return counts;
}

function digestMarkdown(items, now = Date.now()) {
  const counts = countsByState(items);
  const lines = [
    '# Agent inbox digest',
    '',
    `Generated ${new Date(now).toISOString()} · ${items.length} session(s) · ` +
      STATES.map((s) => `${s}: ${counts[s]}`).join(' · '),
    '',
  ];
  for (const state of STATES) {
    const group = items.filter((i) => i.state === state);
    if (!group.length) continue;
    lines.push(`## ${state[0].toUpperCase()}${state.slice(1)} (${group.length})`, '');
    for (const item of group) {
      lines.push(`- **${item.id}** — ${item.title}`);
      if (item.summary) lines.push(`  ${item.summary}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

module.exports = { buildInbox, filterInbox, countsByState, digestMarkdown, enrichSession, STATES, STATE_PRIORITY };
