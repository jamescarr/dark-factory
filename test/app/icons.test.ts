import { describe, expect, test } from 'bun:test';
import { PARTS } from '../../src/engine/parts';
import { pathFault } from '../../src/app/icon-path';
import { ICONS, ROLE_ICONS, iconFor, onRoleIcon } from '../../src/app/icons';

describe('icon paths', () => {
  test('every registered icon is a good path', () => {
    for (const icon of ICONS) expect([icon.name, pathFault(icon.d)]).toEqual([icon.name, null]);
  });

  test('a path that uses another command, a relative point or a stray character is bad', () => {
    expect(pathFault('m1 1 L5 5')).not.toBeNull();
    expect(pathFault('M1 1 l4 4')).not.toBeNull();
    expect(pathFault('M1 1 Q5 5 8 1')).not.toBeNull();
    expect(pathFault('L1 1 L5 5')).not.toBeNull();
    expect(pathFault('M1 1 L5 5 #')).not.toBeNull();
    expect(pathFault('M1 1 L5')).not.toBeNull();
    expect(pathFault('M1 1 L')).not.toBeNull();
    expect(pathFault('')).not.toBeNull();
  });

  test('a point off the grid is bad, on any command', () => {
    expect(pathFault('M0 0 L24 24')).toBeNull();
    expect(pathFault('M-1 4 L5 5')).not.toBeNull();
    expect(pathFault('M1 1 H25')).not.toBeNull();
    expect(pathFault('M1 1 V24.5')).not.toBeNull();
    expect(pathFault('M1 1 C2 2 30 3 4 4')).not.toBeNull();
  });

  test('an arc counts by the curve it draws, not by its end points', () => {
    // A half circle from (7, 12) to (17, 12), either way round, stays inside.
    expect(pathFault('M7 12 A5 5 0 0 1 17 12')).toBeNull();
    expect(pathFault('M7 12 A5 5 0 0 0 17 12')).toBeNull();
    // The same half circle at the top edge bulges past it on the sweep that goes up.
    expect(pathFault('M7 2 A5 5 0 0 1 17 2')).not.toBeNull();
    expect(pathFault('M7 2 A5 5 0 0 0 17 2')).toBeNull();
    expect(pathFault('M1 1 A5 5 0 2 1 9 9')).not.toBeNull();
  });

  test('a closed shape with several runs of points is good', () => {
    expect(pathFault('M4 7H8V11H4Z M10 14H14V18H10Z')).toBeNull();
    expect(pathFault('M1 1 L5 5 8 1 Z')).toBeNull();
  });
});

describe('the registry', () => {
  test('icons are sorted by name and named once', () => {
    const names = ICONS.map(icon => icon.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort());
  });

  test('no two icons draw the same path', () => {
    expect(new Set(ICONS.map(icon => icon.d)).size).toBe(ICONS.length);
  });

  test('a row shows the icon it names, and its role icon when the registry lacks the name', () => {
    expect(iconFor({ icon: 'worker-mid', role: 'worker' }).name).toBe('worker-mid');
    expect(iconFor({ icon: 'no-such-icon', role: 'gate' })).toBe(ROLE_ICONS.gate);
    expect(iconFor({ icon: '', role: 'sensor' })).toBe(ROLE_ICONS.sensor);
    expect(onRoleIcon({ icon: 'worker-mid', role: 'worker' })).toBe(false);
    expect(onRoleIcon({ icon: '', role: 'sensor' })).toBe(true);
  });

  test('the three worker tiers have their own icons, told apart by their pips', () => {
    const tiers = PARTS.filter(row => row.role === 'worker').map(row => iconFor(row));
    expect(tiers.length).toBe(3);
    expect(new Set(tiers.map(icon => icon.d)).size).toBe(3);
    for (const icon of tiers) expect(icon).not.toBe(ROLE_ICONS.worker);
    const pips = tiers.map(icon => (icon.d.match(/M\d+ 16V20/g) ?? []).length).sort();
    expect(pips).toEqual([1, 2, 3]);
  });

  test('each part the I2 table names has an icon of its own, named as its row says', () => {
    const named = [
      'analytics', 'cost meter', 'deploy', 'drop', 'feature flags', 'fixture', 'integration suite', 'lint', 'merge',
      'metrics', 'monitoring', 'postmortem', 'production', 'responder', 'review', 'rollback', 'staging', 'unit tests',
    ];
    const rows = PARTS.filter(row => named.includes(row.kind));
    expect(rows.map(row => row.kind).sort()).toEqual([...named].sort());
    for (const row of rows) {
      expect(row.icon).toBe(row.kind.replace(/ /g, '-'));
      expect(onRoleIcon(row)).toBe(false);
    }
    expect(new Set(rows.map(row => iconFor(row).d)).size).toBe(rows.length);
  });

  test('the five roles have five different icons', () => {
    expect(new Set(Object.values(ROLE_ICONS).map(icon => icon.d)).size).toBe(5);
  });
});
