/**
 * @jest-environment node
 *
 * ADR-905 §6.6 — the emulator preflight: the Functions emulator starts ONLY when fenced off production.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { preflightProblems, SECRET_PLACEHOLDER } from '../emulator-functions-preflight';

function dirWith(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emu-preflight-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

const GOOD_ENV = 'INTERNAL_WEBHOOK_BASE_URL=http://localhost:3000\n';
const GOOD_SECRET = 'INTERNAL_WEBHOOK_SECRET=local-test-value\n';

describe('preflightProblems', () => {
  it('both local files present, loopback url, own secret ⇒ []', () => {
    expect(preflightProblems(dirWith({ '.env.local': GOOD_ENV, '.secret.local': GOOD_SECRET }))).toEqual([]);
  });

  it('missing .env.local ⇒ refused (the tracked .env.<projectId> would point at production)', () => {
    expect(preflightProblems(dirWith({ '.secret.local': GOOD_SECRET }))).toEqual([expect.stringContaining('.env.local λείπει')]);
  });

  it.each(['https://nestorconstruct.gr', 'http://0.0.0.0:3000', 'https://localhost.evil.example', ''])(
    'non-loopback url %p ⇒ refused',
    (url) => {
      const found = preflightProblems(dirWith({ '.env.local': `INTERNAL_WEBHOOK_BASE_URL=${url}\n`, '.secret.local': GOOD_SECRET }));
      expect(found).toEqual([expect.stringContaining('δεν είναι loopback')]);
    },
  );

  it('missing .secret.local ⇒ refused (the emulator would read the REAL secret)', () => {
    expect(preflightProblems(dirWith({ '.env.local': GOOD_ENV }))).toEqual([expect.stringContaining('.secret.local λείπει')]);
  });

  it.each([SECRET_PLACEHOLDER, ''])('template / empty secret %p ⇒ refused', (value) => {
    const found = preflightProblems(dirWith({ '.env.local': GOOD_ENV, '.secret.local': `INTERNAL_WEBHOOK_SECRET=${value}\n` }));
    expect(found).toEqual([expect.stringContaining('τιμή του προτύπου')]);
  });

  it('quoted values and comments are read as dotenv', () => {
    const dir = dirWith({
      '.env.local': '# comment\nINTERNAL_WEBHOOK_BASE_URL="http://127.0.0.1:3000"\n',
      '.secret.local': "INTERNAL_WEBHOOK_SECRET='x'\r\n",
    });
    expect(preflightProblems(dir)).toEqual([]);
  });
});
