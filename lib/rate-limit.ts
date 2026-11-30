// Simple fixed-window limiter stored in the database (works across serverless instances).

import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

export class RateLimited extends Error {
  constructor(public retryAfterSec: number) { super(`Too many attempts. Try again in ${Math.ceil(retryAfterSec / 60)} min.`); }
}

/** Count one attempt for `key`; throws RateLimited when more than `max` happen inside `windowMs`. */
export async function hit(key: string, max: number, windowMs: number) {
  const now = new Date();
  const row = await prisma.rateLimit.findUnique({ where: { key } });
  if (!row || row.resetAt <= now) {
    await prisma.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt: new Date(now.getTime() + windowMs) }, update: { count: 1, resetAt: new Date(now.getTime() + windowMs) } });
    return;
  }
  if (row.count >= max) throw new RateLimited((row.resetAt.getTime() - now.getTime()) / 1000);
  await prisma.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
}

/** Forget a key (e.g. after a successful login). */
export async function clear(key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/** The caller's IP, hashed (we never store raw IPs). */
export function ipKey(headers: Headers | Record<string, string | string[] | undefined>) {
  const get = (h: string) => (headers instanceof Headers ? headers.get(h) : (headers[h] as string | undefined)) ?? "";
  const ip = (get("x-forwarded-for").split(",")[0] || get("x-real-ip") || "unknown").trim();
  return createHash("sha256").update(ip).digest("hex").slice(0, 24);
}
