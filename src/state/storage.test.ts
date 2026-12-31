import { describe, expect, it } from 'vitest';
import { normalizeAppData, stripUndefined } from './storage';
import { createEmptyData } from '../domain/demo';

describe('stripUndefined', () => {
  it('supprime récursivement les clés undefined tout en préservant null, 0, false et chaînes vides', () => {
    const input = {
      id: 'p-1',
      expiresAt: undefined,
      note: null,
      amount: 0,
      checked: false,
      label: '',
      nested: {
        keep: 'ok',
        drop: undefined,
        items: [1, undefined, { a: 'x', b: undefined }],
      },
    };

    expect(stripUndefined(input)).toEqual({
      id: 'p-1',
      note: null,
      amount: 0,
      checked: false,
      label: '',
      nested: {
        keep: 'ok',
        items: [1, { a: 'x' }],
      },
    });
  });

  it('préserve les instances non-plain (Date)', () => {
    const d = new Date('2026-12-31T12:00:00Z');
    const out = stripUndefined({ when: d, skip: undefined });
    expect(out.when).toBe(d);
    expect('skip' in out).toBe(false);
  });
});

describe('normalizeAppData', () => {
  it('retourne isEmpty: true si settings v2 est absent', () => {
    const result = normalizeAppData({}, '2026-12-31');
    expect(result.isEmpty).toBe(true);
    expect(result.data.settings.schemaVersion).toBe(2);
    expect(result.data.settings.demoMode).toBe(true);
  });

  it('normalise un jeu de collections v2 en complétant les collections manquantes', () => {
    const empty = createEmptyData();
    const result = normalizeAppData(
      {
        settings: empty.settings,
        recipes: [{ id: 'r1', name: 'Test' }],
      },
      '2026-12-31',
    );
    expect(result.isEmpty).toBe(false);
    expect(result.data.settings.demoMode).toBe(false);
    expect(result.data.recipes).toHaveLength(1);
    expect(result.data.stock).toEqual({ purchases: [], adjustments: [] });
    expect(result.data.plan).toEqual({ batches: [], slots: [] });
    expect(result.data.journal).toEqual({ sides: [], weights: [] });
    expect(result.data.shopping).toEqual({ manualItems: [], recurring: [], checkedAutoKeys: [] });
  });
});
