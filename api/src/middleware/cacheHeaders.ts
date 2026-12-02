import type { NextFunction, Request, Response } from "express";

/**
 * API responses carry bills, payments, khata, customers and stock, so by
 * default nothing may be stored by the browser, the service worker or any
 * proxy. Only public, non-sensitive marketplace reference lists may be
 * cached, and only briefly.
 */
const SHORT_PUBLIC_CACHE: RegExp[] = [
  /^\/marketplace\/categories\/?$/, // category names + counts (path is relative to /api)
];

export function apiCacheHeaders(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" && !req.headers.authorization && SHORT_PUBLIC_CACHE.some((r) => r.test(req.path))) {
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
  } else {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
}

/** Adds Server-Timing so slow endpoints are visible in browser dev tools. */
export function serverTiming(_req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();
  const writeHead = res.writeHead;
  (res as any).writeHead = function (this: Response, ...args: any[]) {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    if (!this.headersSent) this.setHeader("Server-Timing", `app;dur=${ms.toFixed(1)}`);
    return (writeHead as any).apply(this, args);
  };
  next();
}
