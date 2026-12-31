import express from 'express';
import { execFile } from 'node:child_process';
import { constants, copyFileSync, existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { routes } from './routes.js';

const seed = join(import.meta.dirname, 'seed.db');
const root = join(import.meta.dirname, '../..');
const cli = process.env.POCKETAPP_CLI
  ? resolve(process.env.POCKETAPP_CLI)
  : join(root, process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

async function exportCopy(db, format) {
  const dir = await mkdtemp(join(tmpdir(), 'pocketapp-'));
  const snapshot = join(dir, 'snapshot.sqlite');
  const output = join(dir, 'pocketapp.html');
  try {
    db.prepare('VACUUM INTO ?').run(snapshot);
    if (format === 'sqlite') return await readFile(snapshot);
    await promisify(execFile)(cli, ['pack', import.meta.dirname, '--db', snapshot, '-o', output], { cwd: root });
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
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON');
    routes(app, (sql, ...values) => db.prepare(sql).all(...values));
  } catch (error) {
    db.close();
    throw error;
  }
  app.post('/api/export', async (req, res) => {
    if (req.get('X-PocketApp') !== 'export') return res.sendStatus(403);
    const format = req.query.format ?? 'html';
    if (format !== 'html' && format !== 'sqlite') return res.status(400).json({ error: 'Invalid export format' });
    const bytes = await exportCopy(db, format);
    res.set('Cache-Control', 'no-store').attachment('pocketapp.' + format);
    if (format === 'sqlite') res.type('application/vnd.sqlite3');
    res.send(bytes);
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use(express.static(join(import.meta.dirname, 'public')));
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
    throw new Error('Expected a single existing SQLite file or no arguments.');
  }
  const server = serve(input ?? join(import.meta.dirname, 'tasks.sqlite'), Number(process.env.PORT ?? 3000));
  server.on('listening', () => console.log(`PocketApp  http://127.0.0.1:${server.address().port}`));
}
