import express from 'express';
import { constants, copyFileSync, existsSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { routes } from './routes.js';

const seed = new URL('./seed.db', import.meta.url);

export function serve(filename, port) {
  if (!existsSync(filename)) copyFileSync(seed, filename, constants.COPYFILE_EXCL);
  const source = statSync(seed);
  const target = statSync(filename);
  if (source.dev === target.dev && source.ino === target.ino) {
    throw new Error('The seed database is read-only. Work on a copy.');
  }
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA trusted_schema = OFF; SELECT id, title, done FROM tasks LIMIT 0');
  } catch (error) {
    db.close();
    throw error;
  }
  const app = express();
  app.use(express.json());
  routes(app, (sql, ...values) => db.prepare(sql).all(...values));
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
