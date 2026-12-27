# IN-8 — agent skill

IN-8 turns a directory of coding-agent session logs (`.jsonl`, `.log`,
`.txt`, `.md`, one file per run) into a prioritized inbox. Sessions are
classified as `waiting`, `error`, `running`, `idle`, or `done` from
their newest messages; waiting and error sessions sort first.

## Use it

- Check what needs a human: `node bin/in-8.js list --state waiting --unread --dir <sessions>`
- Read one session: `node bin/in-8.js show <session-id> --dir <sessions>`
- Answer a waiting agent: `node bin/in-8.js reply <session-id> <text> --dir <sessions>`
  (appended to `<sessions>/outbox.jsonl`; a wrapper drains it with
  `node bin/in-8.js drain [session-id] --dir <sessions>`)
- Summarize for a report: `node bin/in-8.js digest --dir <sessions>`
- MCP: `node bin/in-8.js mcp --dir <sessions>` exposes `list_sessions`,
  `get_session`, and `queue_reply`.

## Notes

- State detection is heuristic; confirm by reading the session before
  acting on a `waiting` or `error` label.
- IN-8 never writes into session logs. Its only writes are
  `outbox.jsonl` and `.in8-state.json` in the sessions directory.
