import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'node:querystring';
import test from 'node:test';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { routes } from '../examples/tasks/routes.js';
import { createRequest } from '../runtime/router.js';
import { exercise, rows, seed } from './contract.js';

test('local routes receive Express-style query strings separately from path parameters', async () => {
  const request = createRequest(app => {
    app.get('/find/:id', (req, res) => {
      assert.equal(Object.getPrototypeOf(req.query), null);
      res.json({ id: req.params.id, query: req.query });
    });
  });
  for (const search of ['', 'tag=a&tag=b&tag=c&id=caf%C3%A9+au+lait&blank&x=?&%3F=%23',
    '__proto__=x&constructor=y&n%5B%5D=1', 'a=1&'.repeat(1000) + 'too=many']) {
    const response = await request('/find/12%3F3?' + search + '#ignored');
    assert.deepEqual(await response.json(), { id: '12?3', query: { ...parse(search) } });
  }
  assert.deepEqual((await (await request('/find/42#tab?sort=1')).json()).query, {});
});

test('opening a pre-key Tasks database upgrades it without changing its rows', async t => {
  const SQL = await initSqlJs();
  const db = new SQL.Database(readFileSync(seed));
  t.after(() => db.close());
  db.run('DROP TRIGGER track_task; DROP TABLE task_keys');
  const request = createRequest(routes, db);
  assert.deepEqual(await (await request('/api/tasks')).json(), rows(seed));
  const original = await (await request('/api/task-map')).json();
  assert.equal(Object.keys(original).length, 6);
  assert.equal(original['1'.padStart(32, '0')].title, rows(seed)[0].title);
});

test('a SQLite error on the second change rolls back the first change too', async t => {
  const SQL = await initSqlJs();
  const db = new SQL.Database(readFileSync(seed));
  t.after(() => db.close());
  const request = createRequest(routes, db);
  const read = async () => (await request('/api/task-map')).json();
  const original = await read();
  const changes = Object.entries(original).slice(0, 2).map(([key, before]) => ({ key, before, after: null }));
  const apply = () => request('/api/merge', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes })
  });
  db.run(`CREATE TRIGGER blocked BEFORE DELETE ON tasks WHEN OLD.id = 2 BEGIN
    SELECT RAISE(ABORT, 'blocked deletion');
  END`);
  await assert.rejects(apply, /blocked deletion/);
  assert.deepEqual(await read(), original);
  db.run('DROP TRIGGER blocked');
  assert.equal((await apply()).status, 200);
});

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
