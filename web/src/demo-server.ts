/**
 * Only the browser-only demo has a server inside the page. `vite build --mode demo` swaps this
 * file for `demo/server.ts`; the normal app leaves the server code out.
 */
export const startDemoServer: null | (() => Promise<(url: string, init?: RequestInit) => Promise<Response>>) =
  null;
