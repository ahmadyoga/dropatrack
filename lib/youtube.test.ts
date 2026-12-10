import { describe, it, expect } from 'vitest';
import { formatDuration } from './youtube';

describe('formatDuration', () => {
  it('formats m:ss, h:mm:ss, and junk', () => {
    expect(formatDuration(65.9)).toBe('1:05');
    expect(formatDuration(11994)).toBe('3:19:54');
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(NaN)).toBe('0:00');
    expect(formatDuration(-3)).toBe('0:00');
  });
});
