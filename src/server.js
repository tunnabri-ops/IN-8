'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { buildInbox, filterInbox, countsByState, digestMarkdown } = require('./inbox');
const store = require('./store');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function inboxFor(dir) {
  const sessions = store.scanSessions(dir);
  const state = store.loadState(dir);
  return {
    sessions,
    items: buildInbox(sessions, {
      readIds: new Set(state.read),
      queuedCounts: store.queuedCounts(dir),
    }),
  };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) reject(new Error('body too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function createServer(dir) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const route = url.pathname;

      if (req.method === 'GET' && (route === '/' || route === '/index.html')) {
        const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && route === '/api/sessions') {
        const { items } = inboxFor(dir);
        const filtered = filterInbox(items, {
          state: url.searchParams.get('state') || undefined,
          query: url.searchParams.get('q') || undefined,
          unread: url.searchParams.get('unread') === '1',
        });
        sendJson(res, 200, { counts: countsByState(items), items: filtered });
        return;
      }

      const sessionMatch = route.match(/^\/api\/sessions\/(.+)$/);
      if (req.method === 'GET' && sessionMatch) {
        const id = decodeURIComponent(sessionMatch[1]);
        const { sessions, items } = inboxFor(dir);
        const session = sessions.find((s) => s.id === id);
        if (!session) { sendJson(res, 404, { error: `unknown session: ${id}` }); return; }
        sendJson(res, 200, {
          item: items.find((i) => i.id === id),
          messages: session.messages,
          replies: store.readOutbox(dir).filter((e) => e.sessionId === id),
        });
        return;
      }

      if (req.method === 'GET' && route === '/api/digest') {
        const { items } = inboxFor(dir);
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
        res.end(digestMarkdown(items));
        return;
      }

      if (req.method === 'POST' && route === '/api/reply') {
        const body = await readBody(req);
        const entry = store.queueReply(dir, body.sessionId, body.text);
        store.markRead(dir, body.sessionId);
        sendJson(res, 201, { queued: entry });
        return;
      }

      if (req.method === 'POST' && route === '/api/read') {
        const body = await readBody(req);
        if (!body.sessionId) { sendJson(res, 400, { error: 'sessionId is required' }); return; }
        store.markRead(dir, body.sessionId);
        sendJson(res, 200, { read: body.sessionId });
        return;
      }

      if (req.method === 'POST' && route === '/api/drain') {
        const body = await readBody(req);
        sendJson(res, 200, { drained: store.drainOutbox(dir, body.sessionId || null) });
        return;
      }

      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
  });
}

function serve(dir, port = 8420, host = '127.0.0.1') {
  const server = createServer(dir);
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

module.exports = { createServer, serve, inboxFor };
