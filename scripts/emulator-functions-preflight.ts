#!/usr/bin/env ts-node-transpile-only
/**
 * emulator-functions-preflight — refuse to start the Functions emulator unless it is fenced off production
 * (ADR-905 §6.6 · ADR-899 §3.7.4). The ONE fence for BOTH doors: root `npm run emulator:full` and `functions` `npm run serve`
 * (both via `npm run emulator:preflight`).
 *
 * Why: the emulator loads the TRACKED `functions/.env.pagonis-87766` (INTERNAL_WEBHOOK_BASE_URL = the production
 * origin) and, WITHOUT `functions/.secret.local`, reads the REAL `INTERNAL_WEBHOOK_SECRET` from Secret Manager
 * (firebase-tools `functionsEmulator.resolveSecretEnvs`). Together ⇒ validly signed webhooks to production.
 * `.env.local` overrides `.env.<projectId>` in the emulator, so both local files are REQUIRED:
 *   - functions/.env.local    → INTERNAL_WEBHOOK_BASE_URL on a loopback host
 *   - functions/.secret.local → INTERNAL_WEBHOOK_SECRET set, not the template placeholder
 * The relay itself also refuses non-loopback inside the emulator (dependency-relay.ts) — this is the second line.
 * "Loopback" has ONE definition: `functions/src/shared/loopback-url.ts` (leaf, read here without a build via ts-node).
 */

import * as fs from 'fs';
import * as path from 'path';

import { isLoopbackUrl } from '../functions/src/shared/loopback-url';

export const SECRET_PLACEHOLDER = 'replace-with-a-local-test-value';

/** Minimal dotenv reader: KEY=VALUE lines, `#` comments, optional surrounding quotes. `null` ⇔ file absent. */
export function readEnvFile(file: string): Record<string, string> | null {
  if (!fs.existsSync(file)) return null;
  const env: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

function envProblems(env: Record<string, string> | null): string[] {
  if (!env) return ['functions/.env.local λείπει — αντέγραψε το functions/.env.local.example'];
  const url = env.INTERNAL_WEBHOOK_BASE_URL ?? '';
  return isLoopbackUrl(url) ? [] : [`functions/.env.local: το INTERNAL_WEBHOOK_BASE_URL δεν είναι loopback (${url || 'κενό'})`];
}

function secretProblems(secrets: Record<string, string> | null): string[] {
  if (!secrets) return ['functions/.secret.local λείπει — χωρίς αυτό ο emulator διαβάζει το ΠΡΑΓΜΑΤΙΚΟ secret'];
  const value = secrets.INTERNAL_WEBHOOK_SECRET ?? '';
  return value && value !== SECRET_PLACEHOLDER ? [] : ['functions/.secret.local: το INTERNAL_WEBHOOK_SECRET είναι κενό ή η τιμή του προτύπου'];
}

/** Everything that keeps the emulator from being fenced; `[]` ⇔ safe to start. */
export function preflightProblems(functionsDir: string): string[] {
  return [
    ...envProblems(readEnvFile(path.join(functionsDir, '.env.local'))),
    ...secretProblems(readEnvFile(path.join(functionsDir, '.secret.local'))),
  ];
}

if (require.main === module) {
  const found = preflightProblems(path.resolve(__dirname, '..', 'functions'));
  if (found.length > 0) {
    console.error('❌ emulator preflight — ο emulator των Functions ΔΕΝ είναι φραγμένος από την παραγωγή:');
    for (const p of found) console.error(`   • ${p}`);
    process.exit(1);
  }
  console.log('✅ emulator preflight — functions/.env.local (loopback) + functions/.secret.local παρόντα');
}
