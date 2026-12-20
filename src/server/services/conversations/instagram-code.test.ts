import { describe, expect, it } from 'vitest';
import { extractInstagramCode } from './instagram-code';

describe('extractInstagramCode', () => {
  it('finds the code in the pre-filled message', () => {
    expect(extractInstagramCode('[IG-AB2K] Hi, meri requirement: restaurant app')).toBe('IG-AB2K');
  });
  it('is not case sensitive and can sit anywhere', () => {
    expect(extractInstagramCode('Hi\n[ig-ab2k] app chahiye')).toBe('IG-AB2K');
  });
  it('ignores messages without a code or with a malformed one', () => {
    expect(extractInstagramCode('Hi, I need an app')).toBeNull();
    expect(extractInstagramCode('[IG-AB]')).toBeNull();
    expect(extractInstagramCode('IG-AB2K')).toBeNull();
    expect(extractInstagramCode('[IG-0O1I]')).toBeNull(); // letters and digits the code never uses
    expect(extractInstagramCode(null)).toBeNull();
  });
});
