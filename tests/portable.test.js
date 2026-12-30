import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { download, offline } from './browser.js';

const cli = resolve(process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

test('pack a different Express app with two route parameters and only the five public inputs', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'PocketApp café '));
  const html = join(dir, 'counter.html');
  const copy = join(dir, 'copy.html');
  const seed = join(dir, 'seed.db');
  const asset = '<script type="module" src="./client.js"></script>';
  const secret = 'EXCLUDED_SENTINEL_1b38';
  const files = {
    'package.json': '{"type":"module"}',
    '.env': secret,
    'server.js': secret,
    'private.sqlite': secret,
    'public/unused.js': secret,
    'public/index.html': `<!doctype html><html><head><meta charset="utf-8">
      <link rel="stylesheet" href="./app.css"></head><body>
      <output></output><button id="export" hidden>Exporter ma copie</button>${asset}</body></html>`,
    'public/app.css': `/* ${asset} */ output { color: rgb(21, 33, 55) }`,
    'public/client.js': `const { request = fetch, exportCopy } = window.pocketapp ?? {};
      const response = await request('/shelves/caf%C3%A9/books/3');
      document.querySelector('output').textContent = (await response.json()).total;
      const link = document.createElement('a');
      document.querySelector('button').hidden = !exportCopy;
      document.querySelector('button').onclick = () => {
        link.href = URL.createObjectURL(exportCopy());
        link.download = 'pocketapp.html';
        link.click();
      };`,
    'routes.js': `export function routes(app, query) {
      app.get('/shelves/:shelf/books/:book', (req, res) => {
        const [row] = query('SELECT total FROM stock WHERE shelf = ? AND book = ?', req.params.shelf, req.params.book);
        res.json(row);
      });
      app.patch('/shelves/:shelf/books/:book', (req, res) => {
        const [row] = query('UPDATE stock SET total = total + ? WHERE shelf = ? AND book = ? RETURNING total',
          req.body.add, req.params.shelf, req.params.book);
        res.json(row);
      });
    }`
  };
  mkdirSync(join(dir, 'public'));
  t.after(() => {
    for (const name of Object.keys(files)) rmSync(join(dir, name), { force: true });
    for (const path of [html, copy, seed]) rmSync(path, { force: true });
    rmdirSync(join(dir, 'public'));
    rmdirSync(dir);
  });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  const db = new DatabaseSync(seed);
  db.exec("CREATE TABLE stock(shelf TEXT, book INTEGER, total INTEGER); INSERT INTO stock VALUES ('café',3,12)");
  db.close();
  execFileSync(cli, ['pack', dir, '-o', html]);
  const built = readFileSync(html, 'utf8');
  assert.equal(built.match(/id="pocketapp-db"/g)?.length, 1);
  assert.ok(!built.includes(secret) && !built.includes(Buffer.from(secret).toString('base64')));
  assert.ok(built.includes(files['public/app.css']));

  const live = new DatabaseSync(seed);
  const app = express();
  app.use(express.json());
  const { routes } = await import(pathToFileURL(join(dir, 'routes.js')));
  routes(app, (sql, ...args) => live.prepare(sql).all(...args));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const path = '/shelves/caf%C3%A9/books/3';
  const options = { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"add":4}' };
  let expected;
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, options);
    expected = { status: response.status, body: await response.json() };
    assert.deepEqual(expected, { status: 200, body: { total: 16 } });
  } finally {
    server.close();
    await once(server, 'close');
    live.close();
  }
  await offline(html, async page => {
    assert.equal(await page.locator('output').textContent(), '12');
    assert.equal(await page.locator('output').evaluate(el => getComputedStyle(el).color), 'rgb(21, 33, 55)');
    assert.deepEqual(await page.evaluate(async ([url, init]) => {
      const result = await window.pocketapp.request(url, init);
      return { status: result.status, body: await result.json() };
    }, [path, options]), expected);
    await download(page, copy);
  });
  await offline(copy, async page => assert.equal(await page.locator('output').textContent(), '16'));
  const refused = spawnSync(cli, ['pack', dir, '-o', copy], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refusing to replace/);
});
