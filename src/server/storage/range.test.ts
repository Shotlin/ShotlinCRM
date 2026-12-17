import { describe, expect, it } from 'vitest';
import { byteRange } from './range';

describe('byteRange', () => {
  it('reads the pieces a player asks for', () => {
    expect(byteRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
    expect(byteRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
    expect(byteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 });
    expect(byteRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 });
  });
  it('sends the whole file or refuses otherwise', () => {
    expect(byteRange(null, 100)).toBeNull();
    expect(byteRange('bytes=100-', 100)).toBe('invalid');
    expect(byteRange('items=1-2', 100)).toBeNull();
  });
});
