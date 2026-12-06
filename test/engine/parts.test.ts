import { describe, expect, test } from 'bun:test';
import { checkRow, partRow, SAYS_MAX } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';

describe('what a row says', () => {
  test('a says line of the longest allowed length passes, one more fails', () => {
    expect(() => checkRow(partRow({ kind: 'k', role: 'gate', says: 'x'.repeat(SAYS_MAX) }))).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'k', role: 'gate', says: 'x'.repeat(SAYS_MAX + 1) }))).toThrow('a says line is at most 70 characters');
  });

  test('a row not given the fields leaves them empty', () => {
    const row = partRow({ kind: 'k', role: 'gate' });
    expect([row.icon, row.says, row.unlock]).toEqual(['', '', '']);
  });

  test('every part names its icon after its kind and says one sentence', () => {
    for (const row of PARTS) {
      const icon = row.kind.replaceAll(' ', '-');
      expect(row.icon).toBe(icon);
      expect(row.says).not.toBe('');
      expect(row.says.endsWith('.')).toBe(true);
    }
  });
});
