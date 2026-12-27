# Changelog

## 1.0.0 — 2026-12-27

- Session log parsing for JSONL (common agent shapes) and prefixed plain text.
- State detection: waiting, error, running, idle, done — with urgency sorting.
- CLI: `list`, `show`, `reply`, `drain`, `digest`, `serve`, `demo`, `mcp`.
- Mobile-friendly local web inbox with JSON API.
- Reply outbox (`outbox.jsonl`) with drain-once delivery for wrapper scripts.
- MCP stdio server: `list_sessions`, `get_session`, `queue_reply`.
