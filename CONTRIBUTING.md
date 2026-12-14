# Contributing to Rewind

Thanks for helping improve **Rewind**, the local-first time-travel debugger for AI agents.

## Local Setup

Requires **Node.js >= 22.5.0** (uses built-in `node:sqlite` — no native compiler or Docker needed).

```bash
git clone https://github.com/alshadnjr/rewind-agent.git
cd rewind-agent
npm install
cp .env.example .env
npm run dev
```

- Proxy & API: `http://127.0.0.1:4100` (`POST /v1/chat/completions`, `GET /api/runs`)
- Web UI (dev): `http://127.0.0.1:4101`

## Quality Checks

Run these before opening any pull request:

```bash
npm run lint
npm run typecheck
npm test
npm run test:regressions
npm run build
```

## Security & Secret Hygiene Rules

1. Never store unredacted `Authorization`, `x-api-key`, `Bearer`, or `sk-...` tokens in SQLite or exported test specs.
2. Never execute live side-effecting external tools during replay runs—only recorded tool results or explicit mock stubs.
3. Never commit `.env` or `*.db` files. Check `git diff --cached` before committing.

## Reporting Bugs & Good First Issues

Check [GitHub Issues](https://github.com/alshadnjr/rewind-agent/issues) for `good first issue` tasks. Include steps to reproduce, node version (`node -v`), and sanitized request/response fixtures where possible.
