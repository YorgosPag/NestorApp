/**
 * The ONE definition of "loopback receiver" (ADR-905 §6.6). Leaf — zero imports — so it is consumed both by the
 * CDC relay (compiled into `functions/lib`) and, WITHOUT a build, by `scripts/emulator-functions-preflight.ts` (ts-node-transpile-only).
 *
 * @module functions/shared/loopback-url
 */

/** Loopback hosts, as `URL.hostname` spells them (IPv6 keeps its brackets). `0.0.0.0` is NOT loopback. */
export const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Judged on the PARSED url — never a substring (`https://localhost.evil.example` is not loopback).
 * An unparseable url is not loopback (fails closed).
 */
export function isLoopbackUrl(url: string): boolean {
  try {
    return LOOPBACK_HOSTNAMES.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}
