import crypto from 'node:crypto';
import net from 'node:net';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import express from 'express';
import { isLoopbackHost, type ReplaylabConfig } from './config.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SESSION_COOKIE = 'replaylab_session';

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export const securityHeaders: RequestHandler = (_req, res, next) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  next();
};

function hostnameOf(hostHeader: string): string {
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Blocks DNS rebinding: a hostile page can point its own domain at 127.0.0.1, but the
 * browser still sends that domain in Host. Literal IP addresses cannot be rebound.
 */
export function hostGuard(config: ReplaylabConfig): RequestHandler {
  const allowed = new Set([config.host.toLowerCase(), ...(config.allowedHosts ?? [])]);
  return (req: Request, res: Response, next: NextFunction) => {
    const hostname = hostnameOf(req.headers.host ?? '');
    const literalIp = net.isIP(hostname.replace(/^\[|\]$/g, '')) !== 0;
    if (literalIp || isLoopbackHost(hostname) || allowed.has(hostname)) {
      next();
      return;
    }
    res.status(403).json({
      error: 'Host not allowed. Add it to REPLAYLAB_ALLOWED_HOSTS if you trust it.',
    });
  };
}

/** Rejects state-changing requests that a different website triggers in the user's browser. */
export function crossSiteGuard(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const origin = req.headers.origin;
    let trusted: boolean;
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        // "null" and malformed origins stay untrusted
      }
      trusted = allowed.has(origin) || (originHost !== '' && originHost === req.headers.host);
    } else {
      // SDKs, curl, and other non-browser clients send neither header.
      trusted = req.headers['sec-fetch-site'] !== 'cross-site';
    }
    if (trusted) next();
    else res.status(403).json({ error: 'Cross-site request blocked' });
  };
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function sameSecret(a: string, b: string): boolean {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

/** Optional shared login, enabled by REPLAYLAB_ACCESS_TOKEN. */
export function createAccessControl(config: ReplaylabConfig): {
  guard: RequestHandler;
  sessionRouter: Router;
} {
  const token = config.accessToken;
  // The cookie holds a derived value, so reading it does not reveal the token itself.
  const sessionValue = token
    ? crypto.createHmac('sha256', token).update('replaylab-session-v1').digest('hex')
    : '';

  const guard: RequestHandler = (req, res, next) => {
    if (!token) {
      next();
      return;
    }
    const header = req.header('x-replaylab-access-token');
    const cookie = readCookie(req, SESSION_COOKIE);
    if ((header && sameSecret(header, token)) || (cookie && sameSecret(cookie, sessionValue))) {
      next();
      return;
    }
    res.status(401).json({ error: 'Access token required', code: 'access_token_required' });
  };

  const sessionRouter = express.Router();
  sessionRouter.post('/', (req, res) => {
    const supplied = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || !supplied || !sameSecret(supplied, token)) {
      res.status(401).json({ error: 'That access token is not correct' });
      return;
    }
    res.cookie(SESSION_COOKIE, sessionValue, {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.secure,
      maxAge: 12 * 60 * 60 * 1000,
    });
    res.json({ ok: true });
  });
  sessionRouter.delete('/', (_req, res) => {
    res.clearCookie(SESSION_COOKIE);
    res.json({ ok: true });
  });

  return { guard, sessionRouter };
}
