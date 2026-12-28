# Contributing to Replaylab AI (`replaylab-ai`)

Thanks for helping improve **Replaylab AI**, the local-first debugger that turns failed AI agent runs into CI tests.

## Local Setup

Requires **Node.js >= 22.5.0** (uses built-in `node:sqlite`, with no native C++ compilation or Docker required).

```bash
git clone https://github.com/alshadnjr/replaylab-ai.git replaylab-ai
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
npm run build
npm run test:regressions
npm run test:example
```

## Security & Replay Rules

1. Never store unredacted `Authorization`, `x-api-key`, `Bearer`, `Cookie`, or `sk-...` tokens in SQLite or exported `.replaylab/tests/` files.
2. Never execute live side-effecting tools during replay runs. Replay must inject recorded tool stub results or deterministic stubs only.
3. Never commit `.env` or `*.db` files. Inspect `git diff --cached` before every commit.
4. Keep backwards compatibility intact for legacy `./data/rewind.db`, `.rewind/tests/*.rewind-test.json`, `x-rewind-*` headers, and `REWIND_*` environment variables.

## Reporting Bugs

For security problems, follow [SECURITY.md](SECURITY.md) instead of opening an issue. For everything else, check [GitHub Issues](https://github.com/alshadnjr/replaylab-ai/issues). Include reproduction steps, `node -v`, and sanitized trace JSON where possible.

## Publishing to npm (maintainers)

```bash
npm run build:package
npm publish ./package
```

`build:package` bundles the server, shared code, and web app into one package. Update the version in `package.json` first, and change the "not on npm yet" note in the README after the first release.
