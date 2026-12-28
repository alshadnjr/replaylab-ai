# Security

## Report a problem

Please do not open a public issue. Use **Report a vulnerability** on the [Security tab](https://github.com/alshadnjr/replaylab-ai/security) and include the steps to reproduce it. Remove real API keys and customer data from anything you send.

Only the latest version on `main` gets security fixes.

## What Replaylab protects against

- **Other websites** cannot change your data or read it through a domain that points at your computer (Origin and Host checks).
- **Leaking keys:** known secret formats are masked before anything is saved, and the server's own API key only goes to the configured `OPENAI_BASE_URL`.
- **Network exposure:** the server refuses to listen on a network address without `REPLAYLAB_ACCESS_TOKEN`.

## What it does not protect against

- Personal data and unusual secrets inside prompts and tool results. Masking is a safety net, not a guarantee.
- Other programs running under your user account, which can read `./data/replaylab.db`.
- People who have the access token. It is one shared token with no separate accounts or permissions.
- The command you pass to `--agent`. It runs with your permissions, so only use commands you trust.
