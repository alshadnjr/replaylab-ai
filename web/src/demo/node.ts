/**
 * The few Node.js features that the server code uses, for the browser-only demo.
 * Everything that would touch files, processes, or the network is missing on purpose.
 */
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const SQL = await initSqlJs({ locateFile: () => wasmUrl });

/** The part of `node:sqlite` that ReplaylabStore uses. */
export class DatabaseSync {
  private readonly db: Database = new SQL.Database();

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string) {
    const all = (...params: SqlValue[]) => {
      const statement = this.db.prepare(sql, params);
      const rows = [];
      while (statement.step()) rows.push(statement.getAsObject());
      statement.free();
      return rows;
    };
    return {
      all,
      get: (...params: SqlValue[]) => all(...params)[0],
      run: (...params: SqlValue[]) => {
        this.db.run(sql, params);
        return { changes: this.db.getRowsModified() };
      },
    };
  }

  close(): void {
    this.db.close();
  }
}

function notInDemo(): never {
  throw new Error('This is not available in the demo. Run Replaylab on your own computer.');
}
export const createProxyRouter = notInDemo;
export const spawn = notInDemo;

interface DemoRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  params: Record<string, string>;
  body: unknown;
  header: (name: string) => string | undefined;
}
interface DemoResponse {
  status: (code: number) => DemoResponse;
  setHeader: (name: string, value: string) => void;
  json: (value: unknown) => void;
}
type Handler = (req: DemoRequest, res: DemoResponse, next: () => void) => unknown;

/** The part of an Express router that the API uses. */
class DemoRouter {
  private readonly routes: Array<{ method: string; pattern: RegExp; handler: Handler }> = [];

  private add(method: string, path: string, handler: Handler): void {
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`);
    this.routes.push({ method, pattern, handler });
  }
  get = (path: string, handler: Handler) => this.add('GET', path, handler);
  post = (path: string, handler: Handler) => this.add('POST', path, handler);
  delete = (path: string, handler: Handler) => this.add('DELETE', path, handler);
  use = (handler: Handler) => this.routes.push({ method: '*', pattern: /^/, handler });

  handle(url: string, init: RequestInit = {}): Promise<Response> {
    return new Promise((resolve, reject) => {
      const { pathname, searchParams } = new URL(url, 'http://demo.invalid');
      const headers = new Headers(init.headers);
      const method = init.method ?? 'GET';
      let status = 200;
      const res: DemoResponse = {
        status: (code) => {
          status = code;
          return res;
        },
        setHeader: () => {},
        json: (value) => resolve(Response.json(value, { status })),
      };
      const next = (from: number): void => {
        const index = this.routes.findIndex(
          (route, i) =>
            i >= from && (route.method === '*' || route.method === method) && route.pattern.test(pathname)
        );
        if (index < 0) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        const { pattern, handler } = this.routes[index]!;
        const params = Object.entries(pattern.exec(pathname)?.groups ?? {});
        const req: DemoRequest = {
          method,
          path: pathname,
          query: Object.fromEntries(searchParams),
          params: Object.fromEntries(params.map(([key, value]) => [key, decodeURIComponent(value)])),
          body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
          header: (name) => headers.get(name) ?? undefined,
        };
        Promise.resolve(handler(req, res, () => next(index + 1))).catch(reject);
      };
      next(0);
    });
  }
}

/** Stands in for the default export of each replaced module: crypto, fs, path, http, express. */
export default {
  Router: () => new DemoRouter(),
  randomBytes: (size: number) => {
    const bytes = crypto.getRandomValues(new Uint8Array(size));
    return { toString: () => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') };
  },
};
