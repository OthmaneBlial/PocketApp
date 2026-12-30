import express from 'express';
import { constants, copyFileSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { routes } from './routes.js';

export function serve(filename, port) {
  if (!existsSync(filename)) {
    copyFileSync(new URL('./seed.db', import.meta.url), filename, constants.COPYFILE_EXCL);
  }
  const db = new DatabaseSync(filename);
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
  const server = serve(new URL('./tasks.sqlite', import.meta.url), Number(process.env.PORT ?? 3000));
  server.on('listening', () => console.log(`PocketApp  http://127.0.0.1:${server.address().port}`));
}
