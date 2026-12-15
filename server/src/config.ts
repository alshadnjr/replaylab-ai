import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export interface ReplaylabConfig {
  host: string;
  port: number;
  dbPath: string;
  testsDir: string;
  legacyTestsDir: string;
  upstreamBaseUrl: string;
  upstreamApiKey: string;
  demoSeed: boolean;
}

function resolveDefaultDbPath(): string {
  const explicit = process.env.REPLAYLAB_DB_PATH || process.env.REWIND_DB_PATH;
  if (explicit) return explicit;

  const primary = path.resolve(process.cwd(), 'data/replaylab.db');
  const legacy = path.resolve(process.cwd(), 'data/rewind.db');
  if (!fs.existsSync(primary) && fs.existsSync(legacy)) {
    return legacy;
  }
  return primary;
}

export function loadConfig(): ReplaylabConfig {
  const demoFlag = process.env.REPLAYLAB_DEMO_SEED ?? process.env.REWIND_DEMO_SEED;
  return {
    host: process.env.REPLAYLAB_HOST || process.env.REWIND_HOST || '127.0.0.1',
    port: Number(process.env.REPLAYLAB_PORT || process.env.REWIND_PORT || 4100),
    dbPath: resolveDefaultDbPath(),
    testsDir:
      process.env.REPLAYLAB_TESTS_DIR ||
      process.env.REWIND_TESTS_DIR ||
      path.resolve(process.cwd(), '.replaylab/tests'),
    legacyTestsDir: path.resolve(process.cwd(), '.rewind/tests'),
    upstreamBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(
      /\/+$/,
      ''
    ),
    upstreamApiKey: process.env.OPENAI_API_KEY || '',
    demoSeed: demoFlag !== 'false',
  };
}
