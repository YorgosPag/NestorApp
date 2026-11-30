/**
 * ⚓ ADR-951 §4.11.2 · ADR-742 §3.3 — the ONE showcase «not found» on the wire.
 *
 * The builders already throw the same error for «missing» and «foreign»
 * (`showcase-snapshot-surfaces.test.ts`). This pins the other half: that error
 * becomes `404` with a body that carries NO id, and nothing else is rewritten.
 */

import { ApiError } from '@/lib/api/api-error-types';
import { ShowcaseEntityNotFoundError } from '../snapshot-builder-factory';
import { withShowcaseNotFound } from '../api/showcase-not-found';

async function caught(load: () => Promise<unknown>): Promise<unknown> {
  return withShowcaseNotFound(load).then(() => undefined, (err: unknown) => err);
}

describe('withShowcaseNotFound', () => {
  it('maps a showcase not-found to 404 without leaking the id', async () => {
    const err = await caught(async () => {
      throw new ShowcaseEntityNotFoundError('Project', 'proj_secret');
    });
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).statusCode).toBe(404);
    expect((err as ApiError).message).toBe('Project not found');
    expect((err as ApiError).message).not.toContain('proj_secret');
  });

  it('answers the property surface with the same text as the property PDF path', async () => {
    const err = await caught(async () => {
      throw new ShowcaseEntityNotFoundError('Property', 'prop_1');
    });
    expect((err as ApiError).message).toBe('Property not found');
  });

  it('passes every other failure through untouched', async () => {
    const original = new ApiError(409, 'retired');
    expect(await caught(async () => { throw original; })).toBe(original);
    const plain = new Error('boom');
    expect(await caught(async () => { throw plain; })).toBe(plain);
  });

  it('returns the loaded value when nothing fails', async () => {
    await expect(withShowcaseNotFound(async () => 42)).resolves.toBe(42);
  });
});
