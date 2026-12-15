# Contributing to Replaylab AI (`replaylab-ai`)

Thanks for helping improve **Replaylab AI**, the local-first debugger that turns failed AI agent runs into CI tests.

## Local Setup

Requires **Node.js >= 22.5.0** (uses built-in `node:sqlite`, with no native C++ compilation or Docker required).

```bash
git clone -b redesign https://github.com/alshadnjr/rewind-agent.git replaylab-ai
cd replaylab-ai
npm install
cp .env.example .env
npm run dev
```

- Proxy & REST API: `http://127.0.0.1:4100` (`POST /v1/chat/completions`, `GET /api/runs`)
- Web UI (dev): `http://127.0.0.1:4101`

## Quality Checks

Run every check before opening a pull request:

```bash
npm run lint
npm run typecheck
npm test
npm run test:regressions
npm run build
```

## Security & Replay Rules

1. Never store unredacted `Authorization`, `x-api-key`, `Bearer`, `Cookie`, or `sk-...` tokens in SQLite or exported `.replaylab/tests/` files.
2. Never execute live side-effecting tools during replay runs. Replay must inject recorded tool stub results or deterministic stubs only.
3. Never commit `.env` or `*.db` files. Inspect `git diff --cached` before every commit.
4. Keep backwards compatibility intact for legacy `./data/rewind.db`, `.rewind/tests/*.rewind-test.json`, `x-rewind-*` headers, and `REWIND_*` environment variables.

## Reporting Bugs

Check [GitHub Issues](https://github.com/alshadnjr/rewind-agent/issues). Include reproduction steps, `node -v`, and sanitized trace JSON where possible.
