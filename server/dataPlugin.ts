import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Plugin de développement navigateur (`npm run dev`) :
 * - Lit et écrit les collections JSON de `/data/` (ignoré par Git).
 * - Expose les endpoints `/api/ai/*`, `/api/foods/off` et `/api/sylloge/recipes`
 *   avec le même contrat JSON que les commandes Tauri (`src-tauri/src/ai.rs` & `sylloge.rs`).
 */
const FILES = ['foods', 'stock', 'recipes', 'plan', 'journal', 'shopping', 'settings'] as const;
const KEEP_BACKUPS = 60;
const DEFAULT_MODEL = 'gemini-2.5-flash';
const EXCLUDED_MODEL_PARTS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'aqa',
  'robotics',
  'computer-use',
  'audio-dialog',
  'live',
];

function isValidGeminiModelId(id: string): boolean {
  return (
    id.length >= 8 &&
    id.length <= 64 &&
    /^gemini-[a-z0-9][a-z0-9._-]*$/.test(id) &&
    !id.includes('..')
  );
}

interface AiSecrets {
  geminiApiKey?: string;
  geminiModel?: string;
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function sanitizeModel(model?: string): string {
  const trimmed = model?.trim();
  if (trimmed && isValidGeminiModelId(trimmed)) return trimmed;
  return DEFAULT_MODEL;
}

async function backupFile(dataDir: string, name: string): Promise<void> {
  const file = path.join(dataDir, `${name}.json`);
  const dir = path.join(dataDir, '.sauvegardes');
  try {
    await fs.mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await fs.copyFile(file, path.join(dir, `${name}-${stamp}.json`));
    const old = (await fs.readdir(dir)).filter((f) => f.startsWith(`${name}-`)).sort();
    for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) {
      await fs.unlink(path.join(dir, f));
    }
  } catch {
    // pas de fichier précédent : rien à sauvegarder
  }
}

function stripJsonFences(input: string): string {
  const t = input.trim();
  if (t.startsWith('```json') && t.endsWith('```')) return t.slice(7, -3).trim();
  if (t.startsWith('```') && t.endsWith('```')) return t.slice(3, -3).trim();
  return t;
}

function isYoutubeUrl(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('youtube.com/watch') ||
    lower.includes('youtube.com/shorts/') ||
    lower.includes('m.youtube.com/watch') ||
    lower.includes('youtu.be/')
  );
}

function validatePublicUrl(raw: string): string {
  const trimmed = raw.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error("L'URL doit commencer par https:// ou http://");
  }
  const h = parsed.hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h === '::1' ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  ) {
    throw new Error('Adresse locale ou privée refusée.');
  }
  return trimmed;
}

function extractOgImage(html: string): string | undefined {
  const m =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ??
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  const url = m?.[1]?.trim();
  return url && (url.startsWith('https://') || url.startsWith('http://')) ? url : undefined;
}

function extractJsonLdBlocks(html: string): string[] {
  const out: string[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const content = m[1].trim();
    if (/recipe/i.test(content) || content.length < 12000) out.push(content);
  }
  return out;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24000);
}

const RECIPE_PROMPT = `Tu es un assistant culinaire précis. Extrais la recette complète en français et réponds UNIQUEMENT avec un objet JSON valide suivant exactement ce schéma :
{
  "name": "Nom court et clair de la recette",
  "dishType": "Plat | Entrée | Accompagnement | Petit-déjeuner | Dessert | Sauce | Autre",
  "portions": 2,
  "prepMinutes": 20,
  "fridgeDays": 3,
  "coverUrl": null,
  "source": "",
  "note": "",
  "tags": [],
  "ingredients": [
    { "name": "nom de l'ingrédient", "amount": 200, "unit": "g | ml | piece", "raw": "texte d'origine", "note": "" }
  ],
  "steps": ["Étape 1 claire et concise", "Étape 2..."]
}
Règles :
- Convertis kg en g, L/cl/dl en ml, c. à s. en 15 g/ml, c. à c. en 5 g/ml quand pertinent.
- Garde des noms d'ingrédients génériques en français.
- Sépare bien chaque étape d'exécution.`;

async function callGeminiJson(apiKey: string, model: string, parts: unknown[]): Promise<unknown> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('Clé API Gemini invalide ou refusée. Vérifie la clé dans Paramètres.');
    }
    if (res.status === 429) {
      throw new Error('Quota Gemini dépassé pour le moment.');
    }
    throw new Error(`Erreur Gemini (HTTP ${res.status}).`);
  }
  const outer = JSON.parse(text) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const inner = outer.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!inner) throw new Error("Gemini n'a pas renvoyé de texte exploitable.");
  return JSON.parse(stripJsonFences(inner));
}

export function dataPlugin(dataDir: string): Plugin {
  const secretsFile = path.join(dataDir, 'ai-secrets.json');

  async function readSecrets(): Promise<AiSecrets> {
    try {
      return JSON.parse(await fs.readFile(secretsFile, 'utf8')) as AiSecrets;
    } catch {
      return {};
    }
  }

  async function writeSecrets(next: AiSecrets): Promise<void> {
    await fs.mkdir(dataDir, { recursive: true });
    const tmp = `${secretsFile}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(next, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmp, secretsFile);
  }

  async function configStatus() {
    const s = await readSecrets();
    const key = s.geminiApiKey?.trim() || undefined;
    return { configured: Boolean(key), maskedKey: key ? maskKey(key) : null, model: sanitizeModel(s.geminiModel) };
  }

  async function readAll() {
    const out: Record<string, unknown> = {};
    for (const name of FILES) {
      try {
        const raw = await fs.readFile(path.join(dataDir, `${name}.json`), 'utf8');
        out[name] = JSON.parse(raw);
      } catch {
        // absent : l'app démarre sur le jeu de découverte v2
      }
    }
    return out;
  }

  const writeQueues = new Map<string, Promise<void>>();

  async function write(name: string, value: unknown) {
    const prev = writeQueues.get(name) ?? Promise.resolve();
    const job = prev
      .catch(() => {})
      .then(async () => {
        const file = path.join(dataDir, `${name}.json`);
        const tmp = `${file}.${Date.now()}-${Math.random().toString(36).slice(2, 7)}.tmp`;
        await fs.mkdir(dataDir, { recursive: true });
        await backupFile(dataDir, name);
        await fs.writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
        await fs.rename(tmp, file);
      });
    writeQueues.set(name, job);
    await job;
  }

  async function readBody(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    if (chunks.length === 0) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  }

  return {
    name: 'sitos-data',
    configureServer(server) {
      const sendJson = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(body));
      };

      server.middlewares.use('/api/data', async (req, res) => {
        try {
          const url = new URL(req.url ?? '/', 'http://sitos.local');
          const name = url.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
          if (req.method === 'GET' && name === '') return sendJson(res, 200, await readAll());
          if (req.method === 'PUT' && (FILES as readonly string[]).includes(name)) {
            await write(name, await readBody(req));
            return sendJson(res, 200, { ok: true });
          }
          return sendJson(res, 404, { error: 'Ressource inconnue' });
        } catch (err) {
          return sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });

      server.middlewares.use('/api/ai', async (req, res) => {
        try {
          const url = new URL(req.url ?? '/', 'http://sitos.local');
          const route = url.pathname.replace(/^\/+/, '').replace(/\/+$/, '');

          if (req.method === 'GET' && route === 'config') {
            return sendJson(res, 200, await configStatus());
          }
          if (req.method === 'PUT' && route === 'config') {
            const body = await readBody(req);
            const cur = await readSecrets();
            if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
              cur.geminiApiKey = body.apiKey.trim();
            }
            if (typeof body.model === 'string') {
              cur.geminiModel = sanitizeModel(body.model);
            }
            await writeSecrets(cur);
            return sendJson(res, 200, await configStatus());
          }
          if (req.method === 'DELETE' && route === 'key') {
            const cur = await readSecrets();
            delete cur.geminiApiKey;
            await writeSecrets(cur);
            return sendJson(res, 200, await configStatus());
          }
          if (req.method === 'GET' && route === 'models') {
            const cur = await readSecrets();
            const key = cur.geminiApiKey?.trim();
            if (!key) return sendJson(res, 400, { error: 'Aucune clé API Gemini configurée.' });
            const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
              headers: { 'x-goog-api-key': key },
            });
            if (!r.ok) return sendJson(res, 400, { error: 'Impossible de lister les modèles Gemini.' });
            const payload = (await r.json()) as {
              models?: {
                name?: string;
                displayName?: string;
                description?: string;
                supportedGenerationMethods?: string[];
              }[];
            };
            const out = (payload.models ?? [])
              .map((m) => {
                const rawName = String(m.name ?? '');
                const id = rawName.startsWith('models/') ? rawName.slice(7).trim() : rawName.trim();
                if (!isValidGeminiModelId(id)) return null;
                if (EXCLUDED_MODEL_PARTS.some((part) => id.includes(part))) return null;
                if (!(m.supportedGenerationMethods ?? []).includes('generateContent')) return null;
                return {
                  id,
                  displayName: m.displayName?.trim() || id,
                  description: m.description?.trim() || null,
                };
              })
              .filter(Boolean);
            return sendJson(res, 200, out);
          }
          if (req.method === 'POST' && route === 'test') {
            const cur = await readSecrets();
            const key = cur.geminiApiKey?.trim();
            if (!key) return sendJson(res, 400, { error: 'Aucune clé API Gemini configurée.' });
            const model = sanitizeModel(cur.geminiModel);
            const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
              headers: { 'x-goog-api-key': key },
            });
            if (!r.ok) return sendJson(res, 400, { error: 'Clé API Gemini invalide ou refusée.' });
            return sendJson(res, 200, { ok: true, model });
          }
          if (req.method === 'POST' && route === 'extract-recipe') {
            const cur = await readSecrets();
            const key = cur.geminiApiKey?.trim();
            if (!key) {
              return sendJson(res, 400, {
                error: 'Aucune clé API Gemini configurée. Ajoute-la dans Paramètres › Assistant IA (Gemini).',
              });
            }
            const model = sanitizeModel(cur.geminiModel);
            const body = await readBody(req);
            const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
            const rawText = typeof body.text === 'string' ? body.text.trim() : '';
            const b64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
            const mime = typeof body.imageMime === 'string' && body.imageMime.trim() ? body.imageMime.trim() : 'image/jpeg';

            let fallbackCover: string | undefined;
            let result: Record<string, unknown> | undefined;

            if (rawUrl) {
              const valid = validatePublicUrl(rawUrl);
              if (isYoutubeUrl(valid)) {
                let ytTitle = '';
                try {
                  const oe = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(valid)}&format=json`);
                  if (oe.ok) {
                    const meta = (await oe.json()) as { title?: string; thumbnail_url?: string };
                    ytTitle = meta.title ?? '';
                    fallbackCover = meta.thumbnail_url;
                  }
                } catch {
                  // ignore oembed failure
                }
                try {
                  result = (await callGeminiJson(key, model, [
                    { text: `${RECIPE_PROMPT}\n\nAnalyse cette vidéo de recette YouTube (titre indicatif : ${ytTitle}).` },
                    { fileData: { fileUri: valid } },
                  ])) as Record<string, unknown>;
                } catch {
                  const html = await (await fetch(valid)).text();
                  fallbackCover ??= extractOgImage(html);
                  const descMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
                  const desc = descMatch ? (JSON.parse(`"${descMatch[1]}"`) as string) : htmlToPlainText(html);
                  result = (await callGeminiJson(key, model, [
                    { text: `${RECIPE_PROMPT}\n\nSource YouTube : ${valid}\nTitre : ${ytTitle}\nDescription :\n${desc}` },
                  ])) as Record<string, unknown>;
                }
              } else {
                const html = await (await fetch(valid, { headers: { 'User-Agent': 'Sitos/2.0' } })).text();
                fallbackCover = extractOgImage(html);
                const ld = extractJsonLdBlocks(html).join('\n---\n');
                const plain = htmlToPlainText(html);
                const content = ld
                  ? `URL : ${valid}\n\nJSON-LD :\n${ld}\n\nExtrait :\n${plain.slice(0, 8000)}`
                  : `URL : ${valid}\n\nContenu :\n${plain}`;
                result = (await callGeminiJson(key, model, [{ text: `${RECIPE_PROMPT}\n\n${content}` }])) as Record<
                  string,
                  unknown
                >;
              }
              if (!result.coverUrl && fallbackCover) result.coverUrl = fallbackCover;
              if (!result.source) result.source = valid;
            } else {
              const parts: unknown[] = [{ text: RECIPE_PROMPT }];
              if (rawText) parts.push({ text: `Texte de la recette :\n${rawText}` });
              if (b64) parts.push({ inlineData: { mimeType: mime, data: b64 } });
              if (parts.length === 1) return sendJson(res, 400, { error: 'Fournis un lien, un texte ou une image.' });
              result = (await callGeminiJson(key, model, parts)) as Record<string, unknown>;
            }
            return sendJson(res, 200, result);
          }
          if (req.method === 'POST' && route === 'parse-receipt') {
            const cur = await readSecrets();
            const key = cur.geminiApiKey?.trim();
            if (!key) return sendJson(res, 400, { error: 'Aucune clé API Gemini configurée.' });
            const model = sanitizeModel(cur.geminiModel);
            const body = await readBody(req);
            const b64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
            const mime = typeof body.imageMime === 'string' && body.imageMime.trim() ? body.imageMime.trim() : 'image/jpeg';
            const prompt =
              "Analyse ce ticket de caisse ou capture de courses Drive français. Extrais uniquement les produits alimentaires (ignore sacs, remises, totaux, produits ménagers). Décode les abréviations en noms français clairs. Réponds uniquement avec un tableau JSON : [{\"rawLabel\": \"texte du ticket\", \"name\": \"nom clair\", \"amount\": 500, \"unit\": \"g | ml | piece\"}].";
            const items = await callGeminiJson(key, model, [
              { text: prompt },
              { inlineData: { mimeType: mime, data: b64 } },
            ]);
            return sendJson(res, 200, items);
          }

          return sendJson(res, 404, { error: 'Route IA inconnue' });
        } catch (err) {
          return sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });

      server.middlewares.use('/api/foods/off', async (req, res) => {
        try {
          const url = new URL(req.url ?? '/', 'http://sitos.local');
          const q = (url.searchParams.get('q') ?? '').trim();
          if (q.length < 2) return sendJson(res, 200, []);
          const offUrl = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&lc=fr&fields=code,product_name,product_name_fr,brands,nutriments`;
          const r = await fetch(offUrl, { headers: { 'User-Agent': 'Sitos/2.0 (macOS personal cooking app)' } });
          if (!r.ok) return sendJson(res, 502, { error: `Open Food Facts HTTP ${r.status}` });
          const data = (await r.json()) as { products?: Record<string, unknown>[] };
          const out = (data.products ?? [])
            .map((p) => {
              const name = String(p.product_name_fr || p.product_name || '').trim();
              const nut = (p.nutriments as Record<string, unknown> | undefined) ?? {};
              const num = (k: string) => Number(String(nut[k] ?? 0).replace(',', '.')) || 0;
              const kcal = num('energy-kcal_100g');
              if (!name || kcal <= 0) return null;
              return {
                code: String(p.code ?? ''),
                name,
                brand: typeof p.brands === 'string' ? p.brands.split(',')[0].trim() : null,
                kcal: Math.round(kcal * 10) / 10,
                protein: Math.round(num('proteins_100g') * 10) / 10,
                carbs: Math.round(num('carbohydrates_100g') * 10) / 10,
                sugars: Math.round(num('sugars_100g') * 10) / 10,
                fat: Math.round(num('fat_100g') * 10) / 10,
                satFat: Math.round(num('saturated-fat_100g') * 10) / 10,
                fiber: Math.round(num('fiber_100g') * 10) / 10,
                salt: Math.round(num('salt_100g') * 100) / 100,
              };
            })
            .filter(Boolean);
          return sendJson(res, 200, out);
        } catch (err) {
          return sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });

      server.middlewares.use('/api/sylloge/recipes', async (_req, res) => {
        const dbPath = path.join(os.homedir(), 'Library/Application Support/com.aurelientrouble.sylloge/sylloge.db');
        let tmpDir: string | undefined;
        try {
          await fs.access(dbPath);
          tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sitos-sylloge-'));
          const copyDb = path.join(tmpDir, 'sylloge.db');
          await fs.copyFile(dbPath, copyDb);
          for (const suf of ['-wal', '-shm']) {
            try {
              await fs.copyFile(`${dbPath}${suf}`, `${copyDb}${suf}`);
            } catch {
              // sidecar absent
            }
          }
          const sqliteMod = (await import(/* @vite-ignore */ 'node:sqlite')) as {
            DatabaseSync: new (p: string, o?: { readOnly?: boolean }) => {
              prepare: (sql: string) => { all: () => Record<string, unknown>[] };
              close: () => void;
            };
          };
          const db = new sqliteMod.DatabaseSync(copyDb, { readOnly: true });
          const rows = db
            .prepare(
              'SELECT id, title, creator, status, is_favorite, cover_url, personal_note, details, created_at FROM recipes ORDER BY created_at DESC',
            )
            .all()
            .map((r) => ({
              id: String(r.id ?? ''),
              title: String(r.title ?? ''),
              creator: typeof r.creator === 'string' ? r.creator : null,
              status: String(r.status ?? 'à découvrir'),
              isFavorite: Boolean(r.is_favorite),
              coverUrl: typeof r.cover_url === 'string' ? r.cover_url : null,
              personalNote: typeof r.personal_note === 'string' ? r.personal_note : null,
              details: typeof r.details === 'string' ? (JSON.parse(r.details) as Record<string, unknown>) : {},
              createdAt: String(r.created_at ?? ''),
            }));
          db.close();
          return sendJson(res, 200, rows);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isNotFound = /ENOENT/.test(msg);
          return sendJson(res, isNotFound ? 404 : 500, {
            error: isNotFound ? 'SYLLOGE_NOT_FOUND' : msg,
          });
        } finally {
          if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
        }
      });
    },
  };
}
