import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export interface ReplaylabConfig {
  host: string;
  port: number;
  dbPath: string;
  testsDir: string;
  bundledTestsDir?: string;
  legacyTestsDir: string;
  upstreamBaseUrl: string;
  upstreamApiKey: string;
  demoSeed: boolean;
  serverless?: boolean;
  /** Public demo: no proxy, no live model calls, and a private in-memory store per visitor. */
  publicDemo?: boolean;
  /** When set, every /api and /v1 request must present this token. */
  accessToken?: string;
  /** Extra Host names accepted besides loopback names and literal IP addresses. */
  allowedHosts?: string[];
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.toLowerCase());
}

/** Refuses to expose recorded prompts to a network without an access token. */
export function assertSafeBinding(config: ReplaylabConfig): void {
  if (!isLoopbackHost(config.host) && !config.accessToken) {
    throw new Error(
      `Refusing to listen on ${config.host} without a login. Set REPLAYLAB_ACCESS_TOKEN, or use REPLAYLAB_HOST=127.0.0.1.`
    );
  }
}

function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function resolveDefaultDbPath(serverless: boolean): string {
  const explicit = process.env.REPLAYLAB_DB_PATH || process.env.REWIND_DB_PATH;
  if (explicit) return explicit;

  if (serverless) return ':memory:';

  const primary = path.resolve(process.cwd(), 'data/replaylab.db');
  const legacy = path.resolve(process.cwd(), 'data/rewind.db');
  if (!fs.existsSync(primary) && fs.existsSync(legacy)) {
    return legacy;
  }
  return primary;
}

export function loadConfig(): ReplaylabConfig {
  const serverless = isServerlessRuntime();
  const demoFlag = process.env.REPLAYLAB_DEMO_SEED ?? process.env.REWIND_DEMO_SEED;
  const defaultTestsDir = serverless
    ? path.join(os.tmpdir(), 'replaylab-tests')
    : path.resolve(process.cwd(), '.replaylab/tests');

  return {
    host: process.env.REPLAYLAB_HOST || process.env.REWIND_HOST || '127.0.0.1',
    port: Number(process.env.REPLAYLAB_PORT || process.env.REWIND_PORT || 4100),
    dbPath: resolveDefaultDbPath(serverless),
    testsDir: process.env.REPLAYLAB_TESTS_DIR || process.env.REWIND_TESTS_DIR || defaultTestsDir,
    bundledTestsDir: path.resolve(process.cwd(), '.replaylab/tests'),
    legacyTestsDir: path.resolve(process.cwd(), '.rewind/tests'),
    upstreamBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(
      /\/+$/,
      ''
    ),
    upstreamApiKey: process.env.OPENAI_API_KEY || '',
    demoSeed: demoFlag !== 'false',
    serverless,
    publicDemo: serverless || process.env.REPLAYLAB_PUBLIC_DEMO === 'true',
    accessToken: process.env.REPLAYLAB_ACCESS_TOKEN?.trim() || undefined,
    allowedHosts: (process.env.REPLAYLAB_ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  };
}
