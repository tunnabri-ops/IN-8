# IN-8

**Every coding agent session in one inbox — see who is waiting on you, and answer from anywhere.**

You run several coding agents at once. One is waiting for approval, one
crashed, one finished an hour ago — and each lives in its own terminal.
IN-8 reads their session logs, sorts them like an inbox (waiting and
error first), and gives you one place to read and reply: a CLI, a
mobile-friendly local web page, and an MCP server for other agents.

Zero dependencies. Node.js 18+.

Inspired by [yetone/alma](https://github.com/yetone/alma).

## Quick start

```sh
git clone https://github.com/tunnabri-ops/IN-8.git
cd IN-8
node bin/in-8.js demo          # bundled example sessions
node bin/in-8.js serve --dir examples/sessions
# open http://127.0.0.1:8420/
```

## How it works

Point IN-8 at a directory of session logs — one file per agent run:

```
sessions/
  refactor-auth.jsonl
  fix-flaky-test.jsonl
  migrate-db.log
```

Supported formats:

- **JSONL** in the shapes agents commonly emit: `{role, content, ts}`,
  `{message: {role, content}}`, content as a string or as
  `[{type: "text", text}]` parts, `human` is read as `user`.
- **Plain text** with `user:` / `assistant:` / `system:` / `tool:`
  prefixes, or bare lines (read as assistant output).

Each session is classified from its newest messages:

| State | Meaning |
|---|---|
| `waiting` | Last assistant message asks a question or needs approval |
| `error` | Newest output reports a failure |
| `running` | Fresh activity, or the last message is yours |
| `idle` | Quiet, nothing pending |
| `done` | The agent reported completion |

The inbox sorts by urgency — waiting and error first, unread boosted,
fresher sessions floated up — so the agent blocked on you is always on top.

### Replies

Answering in the web UI or CLI appends to `outbox.jsonl` in the sessions
directory:

```json
{"sessionId":"refactor-auth.jsonl","text":"yes, migrate all three","ts":1766880000000,"status":"queued"}
```

A wrapper script (or the agent itself) drains the queue and delivers each
reply to the right process:

```sh
node bin/in-8.js drain refactor-auth.jsonl
# refactor-auth.jsonl	yes, migrate all three
```

Drained entries are marked `sent`, so each reply is delivered once.

## CLI

```sh
node bin/in-8.js list --dir sessions              # the inbox
node bin/in-8.js list --state waiting --unread    # only what needs you
node bin/in-8.js list --q auth --json             # search, machine-readable
node bin/in-8.js show refactor-auth.jsonl         # full history
node bin/in-8.js reply refactor-auth.jsonl yes, migrate all three
node bin/in-8.js drain                            # print + mark sent
node bin/in-8.js digest                           # Markdown summary by state
node bin/in-8.js serve --port 8420                # web inbox (localhost)
node bin/in-8.js mcp                              # MCP stdio server
```

`--dir` defaults to `./sessions`, or `$IN8_DIR` when set.

## Web inbox

`serve` starts a small local server with a responsive page that works
well on a phone browser: state filter chips, unread dots, tap a session
to read the history and reply inline. It binds to `127.0.0.1` by
default. Binding beyond localhost (`--host 0.0.0.0`) exposes it to your
network **with no authentication** — only do that on a trusted network,
or put it behind your own tunnel/VPN.

JSON API: `GET /api/sessions?state=&q=&unread=1`,
`GET /api/sessions/:id`, `GET /api/digest`, `POST /api/reply`,
`POST /api/read`, `POST /api/drain`.

## MCP server

For AI agents that want to check on other agents:

```json
{
  "mcpServers": {
    "in-8": { "command": "node", "args": ["bin/in-8.js", "mcp", "--dir", "sessions"] }
  }
}
```

Tools: `list_sessions` (optional `state` filter), `get_session`,
`queue_reply`. See [SKILL.md](SKILL.md) for agent-facing notes.

## Honest limits

- IN-8 reads log files; it does not attach to running processes or
  terminals. Delivering a queued reply into a live agent is your wrapper
  script's job — `drain` is the hand-off point.
- State detection is heuristic (question/approval/failure phrasing plus
  recency). It is right for typical agent output, not a guarantee.
- The web server has no authentication and no TLS. Localhost by default;
  anything wider is your network decision.
- One directory, flat: subdirectories are not scanned.

## Development

```sh
npm test    # node --test, no dependencies to install
```

## License

MIT — see [LICENSE](LICENSE).
