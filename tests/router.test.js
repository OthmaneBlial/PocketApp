import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { routes } from '../examples/tasks/routes.js';
import { createRequest } from '../runtime/router.js';
import { exercise, rows, seed } from './contract.js';

test('local handlers agree with Express and every SQLite snapshot can be read natively', async t => {
  const SQL = await initSqlJs();
  const db = new SQL.Database(readFileSync(seed));
  const request = createRequest(routes, db);
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp-'));
  const filename = join(dir, 'snapshot.sqlite');
  t.after(() => {
    db.close();
    unlinkSync(filename);
    rmdirSync(dir);
  });
  await exercise(async (path, options) => {
    const res = await request(path, options);
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  }, () => {
    writeFileSync(filename, db.export());
    return rows(filename);
  });
});
