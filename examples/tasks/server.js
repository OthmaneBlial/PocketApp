import express from 'express';
import { execFile } from 'node:child_process';
import { constants, copyFileSync, existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { routes } from './routes.js';

const seed = new URL('./seed.db', import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

async function exportCopy(db) {
  const dir = await mkdtemp(join(tmpdir(), 'pocketapp-'));
  const snapshot = join(dir, 'tasks.sqlite');
  const output = join(dir, 'pocketapp.html');
  try {
    db.prepare('VACUUM INTO ?').run(snapshot);
    await promisify(execFile)(cli, ['pack', 'examples/tasks', '--db', snapshot, '-o', output], { cwd: root });
    return await readFile(output);
  } finally {
    await rm(snapshot, { force: true });
    await rm(output, { force: true });
    await rmdir(dir);
  }
}

export function serve(filename, port) {
  if (!existsSync(filename)) copyFileSync(seed, filename, constants.COPYFILE_EXCL);
  const source = statSync(seed);
  const target = statSync(filename);
  if (source.dev === target.dev && source.ino === target.ino) {
    throw new Error('The seed database is read-only. Work on a copy.');
  }
  const db = new DatabaseSync(filename);
  const app = express();
  app.use((req, res, next) => {
    if (!['localhost', '127.0.0.1'].includes(req.hostname)) return res.sendStatus(403);
    next();
  });
  app.use(express.json());
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON; SELECT id, title, done FROM tasks LIMIT 0');
    routes(app, (sql, ...values) => db.prepare(sql).all(...values));
  } catch (error) {
    db.close();
    throw error;
  }
  app.post('/api/export', async (req, res) => {
    if (req.get('X-PocketApp') !== 'export') return res.sendStatus(403);
    const bytes = await exportCopy(db);
    res.set('Cache-Control', 'no-store').attachment('pocketapp.html').send(bytes);
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
  app.use((err, req, res, next) => {
    if (err.status === 400) return res.status(400).json({ error: 'Bad request' });
    next(err);
  });
  const server = app.listen(port, '127.0.0.1');
  server.on('close', () => db.close());
  return server;
}

if (import.meta.main) {
  const input = process.argv[2];
  if (process.argv.length > 3 || (input !== undefined && !existsSync(input))) {
    throw new Error('Usage: npm start -- [existing tasks database]');
  }
  const server = serve(input ?? new URL('./tasks.sqlite', import.meta.url), Number(process.env.PORT ?? 3000));
  server.on('listening', () => console.log(`PocketApp  http://127.0.0.1:${server.address().port}`));
}
