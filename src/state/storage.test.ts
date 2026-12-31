import { describe, expect, it } from 'vitest';
import { parseFirebaseConfigInput } from './firebase';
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

  it('normalise un jeu de collections v2 en complétant les collections manquantes et les statuts recettes', () => {
    const empty = createEmptyData();
    const result = normalizeAppData(
      {
        settings: empty.settings,
        recipes: [{ id: 'r1', name: 'Test', status: 'maitrisee' }],
      },
      '2026-12-31',
    );
    expect(result.isEmpty).toBe(false);
    expect(result.data.settings.demoMode).toBe(false);
    expect(result.data.recipes).toHaveLength(1);
    expect(result.data.recipes[0].status).toBe('validee');
    expect(result.data.stock).toEqual({ purchases: [], adjustments: [] });
    expect(result.data.plan).toEqual({ batches: [], slots: [] });
    expect(result.data.journal).toEqual({ sides: [], weights: [] });
    expect(result.data.shopping).toEqual({ manualItems: [], recurring: [], checkedAutoKeys: [] });
  });
});

describe('parseFirebaseConfigInput', () => {
  it('accepte du JSON strict complet', () => {
    const parsed = parseFirebaseConfigInput(
      JSON.stringify({
        apiKey: 'AIzaTest123',
        authDomain: 'sitos-app.firebaseapp.com',
        projectId: 'sitos-app',
        storageBucket: 'sitos-app.firebasestorage.app',
        messagingSenderId: '123456',
        appId: '1:123:web:abc',
      }),
    );
    expect(parsed).toEqual({
      apiKey: 'AIzaTest123',
      authDomain: 'sitos-app.firebaseapp.com',
      projectId: 'sitos-app',
      storageBucket: 'sitos-app.firebasestorage.app',
      messagingSenderId: '123456',
      appId: '1:123:web:abc',
    });
  });

  it('accepte le snippet JS copié depuis la Console Firebase et refuse les configs incomplètes', () => {
    const snippet = `const firebaseConfig = {
      apiKey: "AIzaSnippet",
      authDomain: 'demo.firebaseapp.com',
      projectId: "demo",
      appId: "1:999:web:xyz",
    };`;
    const parsed = parseFirebaseConfigInput(snippet);
    expect(parsed?.projectId).toBe('demo');
    expect(parsed?.appId).toBe('1:999:web:xyz');

    expect(parseFirebaseConfigInput('{"apiKey":"only"}')).toBeNull();
    expect(parseFirebaseConfigInput('pas du json')).toBeNull();
  });
});
