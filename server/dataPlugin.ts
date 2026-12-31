import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Plugin de développement navigateur (`npm run dev`) : lit et écrit les collections JSON
 * de `/data/` (ignoré par Git). L'application native Tauri utilise `src-tauri/src/data.rs`.
 * Avant chaque écriture, la version précédente part dans `data/.sauvegardes/` (60 copies).
 */
const FILES = ['foods', 'stock', 'recipes', 'plan', 'journal', 'shopping', 'settings'] as const;
const KEEP_BACKUPS = 60;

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

export function dataPlugin(dataDir: string): Plugin {
  async function readAll() {
    const out: Record<string, unknown> = {};
    for (const name of FILES) {
      try {
        const raw = await fs.readFile(path.join(dataDir, `${name}.json`), 'utf8');
        out[name] = JSON.parse(raw);
      } catch {
        // absent : l'app démarre sur le jeu de découverte v2 (src/state/storage.ts)
      }
    }
    return out;
  }

  const writeQueues = new Map<string, Promise<void>>();

  async function write(name: string, value: unknown) {
    const prev = writeQueues.get(name) ?? Promise.resolve();
    const job = prev.catch(() => {}).then(async () => {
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

  async function readBody(req: import('node:http').IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  return {
    name: 'sitos-data',
    configureServer(server) {
      server.middlewares.use('/api/data', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(body));
        };
        try {
          const url = new URL(req.url ?? '/', 'http://sitos.local');
          const name = url.pathname.replace(/^\/+/, '').replace(/\/+$/, '');

          if (req.method === 'GET' && name === '') return send(200, await readAll());
          if (req.method === 'PUT' && (FILES as readonly string[]).includes(name)) {
            await write(name, await readBody(req));
            return send(200, { ok: true });
          }

          return send(404, { error: 'Ressource inconnue' });
        } catch (err) {
          return send(500, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}
