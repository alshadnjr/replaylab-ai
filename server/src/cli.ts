#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  MAX_REPLAYLAB_BUNDLE_BYTES,
  redactString,
  type RegressionTestSpec,
} from '@replaylab-ai/shared';
import {
  buildExportBundle,
  importUntrustedBundle,
  resolveSafeBundleOutputPath,
  sanitizeBundleFilename,
} from './bundle.js';
import { loadConfig } from './config.js';
import { ReplaylabStore } from './db.js';
import { readTestSpecs, runRegressionSpec } from './regression.js';
import { scopeServerKey } from './upstream.js';

export interface CliResult {
  exitCode: number;
  passed: number;
  failed: number;
  /** The web server was started, so the process must stay open. */
  keepRunning?: boolean;
}

const HELP = `Replaylab AI

Usage:
  replaylab-ai                      Start the app and open http://127.0.0.1:4100
  replaylab-ai test [options]       Run your saved tests
  replaylab-ai export <runId> [--out <filenameWithinDataDir>]
  replaylab-ai import <bundlePath>

Ways to run tests:
  --agent "<command>"   Run your real agent. Recorded model replies are played back, so this
                        needs no API key and fails when the agent behaves differently.
  --agent "..." --live  Run your real agent against the real model.
  --live                Send the saved prompt to the real model, without your agent.
  --offline             Only re-check the saved answer. This cannot notice agent changes.

Test options:
  --dir <testsDir>          Only use tests from this folder
  --filter <name>           Only run tests whose name contains this text
  --upstream <url>          Model server for --live (default: OPENAI_BASE_URL)
  --timeout <seconds>       Time limit for each agent run (default: 120)
  --allow-prompt-changes    With --agent, accept changed prompts, models, and tool lists
  --pass-with-no-tests      Exit with success when there are no tests
`;

const FAILURE: CliResult = { exitCode: 1, passed: 0, failed: 1 };
const SUCCESS: CliResult = { exitCode: 0, passed: 0, failed: 0 };

interface TestOptions {
  live: boolean;
  offline: boolean;
  allowPromptChanges: boolean;
  passWithNoTests: boolean;
  dir?: string;
  filter: string;
  upstream?: string;
  agent?: string;
  timeoutMs?: number;
}

/** Unknown flags are errors: a typo such as `--agnet` must not turn into a passing run. */
function parseTestOptions(args: string[]): TestOptions {
  const { values } = parseArgs({
    args,
    options: {
      live: { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false },
      'allow-prompt-changes': { type: 'boolean', default: false },
      'pass-with-no-tests': { type: 'boolean', default: false },
      dir: { type: 'string' },
      filter: { type: 'string', default: '' },
      upstream: { type: 'string' },
      agent: { type: 'string' },
      timeout: { type: 'string' },
    },
  });
  if (values.offline && (values.live || values.agent)) {
    throw new Error('--offline cannot be combined with --live or --agent');
  }
  if (values.agent !== undefined && !values.agent.trim()) {
    throw new Error('--agent needs the command that starts your agent');
  }
  const seconds = values.timeout === undefined ? undefined : Number(values.timeout);
  if (seconds !== undefined && !(seconds > 0)) {
    throw new Error('--timeout needs a number of seconds above 0');
  }
  return {
    live: values.live,
    offline: values.offline,
    allowPromptChanges: values['allow-prompt-changes'],
    passWithNoTests: values['pass-with-no-tests'],
    dir: values.dir && path.resolve(process.cwd(), values.dir),
    filter: values.filter.toLowerCase(),
    upstream: values.upstream,
    agent: values.agent,
    timeoutMs: seconds === undefined ? undefined : seconds * 1000,
  };
}

export async function runCli(argv: string[]): Promise<CliResult> {
  const normalizedArgv = [...argv];
  if (normalizedArgv[0] === '--export') normalizedArgv[0] = 'export';
  if (normalizedArgv[0] === '--import') normalizedArgv[0] = 'import';

  const [command = 'serve', ...rest] = normalizedArgv;

  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return SUCCESS;
  }

  const config = loadConfig();

  if (command === 'serve') {
    await import('./index.js');
    return { ...SUCCESS, keepRunning: true };
  }

  if (command === 'export') {
    const runId = rest.find((a) => !a.startsWith('-'));
    if (!runId) {
      console.error('Usage: replaylab-ai export <runId> [--out <filenameWithinDataDir>]');
      return { exitCode: 1, passed: 0, failed: 1 };
    }
    const outFlagIdx = rest.indexOf('--out');
    const requestedOut = outFlagIdx >= 0 ? rest[outFlagIdx + 1] : undefined;
    if (outFlagIdx >= 0 && !requestedOut) {
      console.error('Missing path after --out');
      return { exitCode: 1, passed: 0, failed: 1 };
    }

    const store = new ReplaylabStore(config.dbPath);
    try {
      const detail = store.getRunDetail(runId);
      if (!detail) {
        console.error(`Run "${runId}" not found.`);
        return { exitCode: 1, passed: 0, failed: 1 };
      }

      const dataDir =
        config.dbPath === ':memory:'
          ? path.resolve(process.cwd(), 'data')
          : path.dirname(path.resolve(config.dbPath));
      const safeOut = resolveSafeBundleOutputPath(
        dataDir,
        requestedOut || sanitizeBundleFilename(detail.run.id)
      );
      const bundle = buildExportBundle(detail);
      fs.writeFileSync(safeOut, JSON.stringify(bundle, null, 2), 'utf8');
      console.log(`Exported redacted bundle to ${safeOut}`);
      return { exitCode: 0, passed: 1, failed: 0 };
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      return { exitCode: 1, passed: 0, failed: 1 };
    } finally {
      store.close();
    }
  }

  if (command === 'import') {
    const bundleArg = rest.find((a) => !a.startsWith('-'));
    if (!bundleArg) {
      console.error('Usage: replaylab-ai import <bundlePath>');
      return { exitCode: 1, passed: 0, failed: 1 };
    }

    const bundlePath = path.resolve(process.cwd(), bundleArg);
    const store = new ReplaylabStore(config.dbPath);
    try {
      if (!fs.existsSync(bundlePath)) {
        console.error(`Bundle file not found: ${bundlePath}`);
        return { exitCode: 1, passed: 0, failed: 1 };
      }
      const stat = fs.statSync(bundlePath);
      if (stat.size > MAX_REPLAYLAB_BUNDLE_BYTES) {
        console.error(
          `Bundle exceeds maximum allowed size (${MAX_REPLAYLAB_BUNDLE_BYTES} bytes).`
        );
        return { exitCode: 1, passed: 0, failed: 1 };
      }
      const rawText = fs.readFileSync(bundlePath, 'utf8');
      const detail = importUntrustedBundle(store, rawText, stat.size);
      console.log(
        `Imported run ${detail.run.id} (${detail.steps.length} steps, source=${detail.run.source})`
      );
      return { exitCode: 0, passed: 1, failed: 0 };
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      return { exitCode: 1, passed: 0, failed: 1 };
    } finally {
      store.close();
    }
  }

  if (command !== 'test') {
    console.error(`Unknown Replaylab command: "${command}". Run "replaylab-ai --help".`);
    return { exitCode: 1, passed: 0, failed: 1 };
  }

  let options: TestOptions;
  try {
    options = parseTestOptions(rest);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return FAILURE;
  }

  const testsDir = options.dir ?? config.testsDir;
  const { specs: diskSpecs, problems } = readTestSpecs([
    testsDir,
    options.dir ? undefined : config.legacyTestsDir,
  ]);
  const bySlug = new Map<string, RegressionTestSpec>(diskSpecs.map((s) => [s.slug, s]));

  // Load persisted SQLite tests unless --dir explicitly isolates a folder
  if (!options.dir && fs.existsSync(config.dbPath)) {
    const store = new ReplaylabStore(config.dbPath);
    try {
      for (const row of store.listRegressionTests()) {
        // The built-in sample belongs to the demo, not to the user's own agent.
        const isSample = row.spec.id === 'tst_demo_refund_json';
        if (!bySlug.has(row.spec.slug) && !(options.agent && isSample)) {
          bySlug.set(row.spec.slug, row.spec);
        }
      }
    } finally {
      store.close();
    }
  }

  for (const problem of problems) console.error(`BROKEN TEST FILE  ${problem}`);

  const specs = Array.from(bySlug.values()).filter(
    (s) =>
      s.name.toLowerCase().includes(options.filter) ||
      s.slug.toLowerCase().includes(options.filter)
  );

  if (specs.length === 0) {
    const ok = options.passWithNoTests && problems.length === 0;
    console.log(
      `No matching tests found in ${testsDir}.${
        ok ? '' : ' Add --pass-with-no-tests if that is expected.'
      }`
    );
    return ok ? SUCCESS : { exitCode: 1, passed: 0, failed: problems.length };
  }

  const mode = options.agent ? 'agent' : options.live ? 'live' : 'offline';
  const label = {
    agent: options.live ? 'your agent, real model' : 'your agent, recorded model replies',
    live: 'saved prompt, real model',
    offline: 'saved answers only',
  }[mode];
  console.log(`Running ${specs.length} test(s): ${label}\n`);
  let passed = 0;
  let failed = problems.length;

  for (const spec of specs) {
    const result = await runRegressionSpec(spec, {
      mode,
      config: scopeServerKey(config, options.upstream),
      upstreamBaseUrl: options.upstream,
      ...(options.agent
        ? {
            agent: {
              command: options.agent,
              live: options.live,
              timeoutMs: options.timeoutMs,
              allowPromptChanges: options.allowPromptChanges,
            },
          }
        : {}),
    });

    if (result.passed) passed += 1;
    else failed += 1;
    console.log(`${result.passed ? 'PASS' : 'FAIL'}  ${result.name} (${result.slug})`);
    for (const problem of result.problems) console.log(`      [x]  ${problem}`);
    for (const a of result.assertions) {
      console.log(`      ${a.passed ? '[ok]' : '[x] '} ${a.type}: ${a.message}`);
    }
    if (!result.passed && result.commandOutput?.trim()) {
      const lines = redactString(result.commandOutput).trim().split('\n').slice(-15);
      console.log(`      Agent output:\n${lines.map((l) => `        ${l}`).join('\n')}`);
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (mode === 'offline') {
    console.log(
      'Note: this only re-checked saved answers. Use --agent "<command>" to test your real agent.'
    );
  }
  return { exitCode: failed > 0 ? 1 : 0, passed, failed };
}

// npm starts this file through a link named after the command, so compare the real paths.
const isEntrypoint =
  process.argv[1] !== undefined &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  runCli(process.argv.slice(2))
    .then((r) => {
      if (!r.keepRunning) process.exit(r.exitCode);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
