import { afterEach, describe, expect, it, vi } from 'vitest';
import { uid } from './uid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uid', () => {
  afterEach(() => vi.restoreAllMocks());

  it('produces a v4 uuid', () => {
    expect(uid()).toMatch(V4);
  });

  it('produces a v4 uuid without crypto.randomUUID (insecure context)', () => {
    const original = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
    vi.stubGlobal('crypto', { getRandomValues: original });
    const value = uid();
    vi.unstubAllGlobals();
    expect(value).toMatch(V4);
  });

  it('produces unique values', () => {
    const values = new Set(Array.from({ length: 1000 }, () => uid()));
    expect(values.size).toBe(1000);
  });
});
