#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { MAX_REPLAYLAB_BUNDLE_BYTES, type RegressionTestSpec } from '@replaylab-ai/shared';
import {
  buildExportBundle,
  importUntrustedBundle,
  resolveSafeBundleOutputPath,
  sanitizeBundleFilename,
} from './bundle.js';
import { loadConfig } from './config.js';
import { ReplaylabStore } from './db.js';
import { loadTestSpecsFromDisk, runRegressionSpec } from './regression.js';

export interface CliResult {
  exitCode: number;
  passed: number;
  failed: number;
}

export async function runCli(argv: string[]): Promise<CliResult> {
  const normalizedArgv = [...argv];
  if (normalizedArgv[0] === '--export') normalizedArgv[0] = 'export';
  if (normalizedArgv[0] === '--import') normalizedArgv[0] = 'import';

  const [command = 'test', ...rest] = normalizedArgv;
  const config = loadConfig();

  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(`Replaylab AI CLI

Usage:
  replaylab-ai test [--offline | --live] [--dir <testsDir>] [--filter <name>] [--upstream <url>]
  replaylab-ai export <runId> [--out <filenameWithinDataDir>]
  replaylab-ai import <bundlePath>
  replaylab-ai --export <runId> [--out <filenameWithinDataDir>]
  replaylab-ai --import <bundlePath>
  replaylab-ai serve
`);
    return { exitCode: 0, passed: 0, failed: 0 };
  }

  if (command === 'serve') {
    await import('./index.js');
    return { exitCode: 0, passed: 0, failed: 0 };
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

  let mode: 'offline' | 'live' = rest.includes('--live') ? 'live' : 'offline';
  let testsDir = config.testsDir;
  let filter = '';
  let upstreamBaseUrl: string | undefined;
  let explicitDir = false;

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--offline') mode = 'offline';
    else if (arg === '--live') mode = 'live';
    else if (arg === '--dir' && rest[i + 1]) {
      testsDir = path.resolve(process.cwd(), rest[i + 1]);
      explicitDir = true;
      i += 1;
    } else if (arg === '--filter' && rest[i + 1]) {
      filter = rest[i + 1].toLowerCase();
      i += 1;
    } else if (arg === '--upstream' && rest[i + 1]) {
      upstreamBaseUrl = rest[i + 1];
      i += 1;
    }
  }

  const bySlug = new Map<string, RegressionTestSpec>();
  const diskSpecs = loadTestSpecsFromDisk(
    testsDir,
    explicitDir ? undefined : config.legacyTestsDir
  );
  for (const diskSpec of diskSpecs) {
    bySlug.set(diskSpec.slug, diskSpec);
  }

  // Load persisted SQLite tests unless --dir explicitly isolates a folder
  if (!explicitDir && fs.existsSync(config.dbPath)) {
    const store = new ReplaylabStore(config.dbPath);
    try {
      for (const row of store.listRegressionTests()) {
        if (!bySlug.has(row.spec.slug)) {
          bySlug.set(row.spec.slug, row.spec);
        }
      }
    } finally {
      store.close();
    }
  }

  let specs = Array.from(bySlug.values());
  if (filter) {
    specs = specs.filter(
      (s) =>
        s.name.toLowerCase().includes(filter) || s.slug.toLowerCase().includes(filter)
    );
  }

  if (specs.length === 0) {
    console.log(`No Replaylab AI regression tests found in ${testsDir}.`);
    return { exitCode: 0, passed: 0, failed: 0 };
  }

  console.log(`Running ${specs.length} Replaylab AI regression test(s) [${mode} mode]...\n`);
  let passed = 0;
  let failed = 0;

  for (const spec of specs) {
    const result = await runRegressionSpec(spec, {
      mode,
      config,
      upstreamBaseUrl,
    });

    if (result.passed) {
      passed += 1;
      console.log(`PASS  ${result.name} (${result.slug})`);
    } else {
      failed += 1;
      console.log(`FAIL  ${result.name} (${result.slug})`);
    }
    for (const a of result.assertions) {
      console.log(`      ${a.passed ? '[ok]' : '[x] '} ${a.type}: ${a.message}`);
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  return {
    exitCode: failed > 0 ? 1 : 0,
    passed,
    failed,
  };
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('cli.js') || process.argv[1].endsWith('cli.ts'));

if (isEntrypoint) {
  runCli(process.argv.slice(2))
    .then((r) => process.exit(r.exitCode))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
