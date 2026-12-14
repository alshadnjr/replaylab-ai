import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export interface RewindConfig {
  host: string;
  port: number;
  dbPath: string;
  testsDir: string;
  upstreamBaseUrl: string;
  upstreamApiKey: string;
  demoSeed: boolean;
}

export function loadConfig(): RewindConfig {
  return {
    host: process.env.REWIND_HOST || '127.0.0.1',
    port: Number(process.env.REWIND_PORT || 4100),
    dbPath: process.env.REWIND_DB_PATH || path.resolve(process.cwd(), 'data/rewind.db'),
    testsDir: process.env.REWIND_TESTS_DIR || path.resolve(process.cwd(), '.rewind/tests'),
    upstreamBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(
      /\/+$/,
      ''
    ),
    upstreamApiKey: process.env.OPENAI_API_KEY || '',
    demoSeed: process.env.REWIND_DEMO_SEED !== 'false',
  };
}
