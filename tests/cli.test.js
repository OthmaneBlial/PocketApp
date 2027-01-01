import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { serve } from '../examples/tasks/server.js';
import { rows, seed } from './contract.js';

const cli = resolve(process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

test('check measures the actual build without writing an output', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'pocketapp check '));
  t.after(() => rmdirSync(cwd));
  const app = resolve('examples/tasks');
  const check = (...args) => spawnSync(cli, ['check', app, ...args], { cwd, encoding: 'utf8' });
  const demo = readFileSync('demo.html', 'utf8');
  const snapshot = demo.replace('PocketApp seed build', 'PocketApp snapshot');
  for (const [args, html] of [[[], demo], [['--db', resolve('demo.html')], snapshot]]) {
    const result = check(...args);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), app + ': ready to pack (' + Buffer.byteLength(html) + ' bytes)');
  }
  assert.equal(check('--db', 'missing.db').status, 1);
  assert.equal(check('--db').status, 2);
  assert.equal(check('-o', 'unexpected.html').status, 2);
  assert.deepEqual(readdirSync(cwd), []);
});

test('inspect reads the same SQLite metadata from a database and its packed copy', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp inspect '));
  const file = join(dir, 'shared.sqlite');
  const copy = join(dir, 'shared.html');
  t.after(() => {
    for (const path of [file, copy]) rmSync(path, { force: true });
    rmdirSync(dir);
  });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA page_size = 65536; PRAGMA user_version = 42; PRAGMA application_id = 123456; CREATE TABLE notes(title)');
  db.close();
  execFileSync(cli, ['pack', 'examples/tasks', '--db', file, '-o', copy]);
  const html = readFileSync(copy, 'utf8');
  writeFileSync(copy, '<script>throw new Error()</script>' + html);
  for (const path of [file, copy]) {
    const report = execFileSync(cli, ['inspect', path], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(report), {
      bytes: statSync(file).size, pageSize: 65536, pageCount: 2, userVersion: 42, applicationId: 123456
    });
  }
  writeFileSync(copy, html + html);
  const invalid = spawnSync(cli, ['inspect', copy], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /expected one PocketApp database/);
  assert.equal(invalid.stdout, '');
});

test('a relocated binary creates and packs the example without other tools or source files', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'pocketapp standalone '));
  const binary = join(cwd, basename(cli));
  const output = join(cwd, 'demo.html');
  const app = join(cwd, 'my trip');
  const files = ['routes.js', 'server.js', 'seed.db', 'public/index.html', 'public/app.css', 'public/client.js'];
  const options = { cwd, env: { ...process.env, PATH: '' } };
  t.after(() => {
    rmSync(binary, { force: true });
    rmSync(output, { force: true });
    for (const file of files) rmSync(join(app, file), { force: true });
    rmdirSync(join(app, 'public'));
    rmdirSync(app);
    rmdirSync(cwd);
  });
  copyFileSync(cli, binary);
  execFileSync(binary, ['init', 'my trip'], options);
  for (const file of files) {
    assert.deepEqual(readFileSync(join(app, file)), readFileSync(join('examples/tasks', file)));
  }
  execFileSync(binary, ['pack', app, '-o', 'demo.html'], options);
  assert.deepEqual(readFileSync(output), readFileSync('demo.html'));

  const routes = join(app, 'routes.js');
  writeFileSync(routes, 'local edits');
  assert.equal(spawnSync(binary, ['init', app], options).status, 1);
  assert.equal(readFileSync(routes, 'utf8'), 'local edits');
  assert.equal(spawnSync(binary, ['init', '--db'], options).status, 2);
  assert.equal(spawnSync(binary, ['init', 'extra', '-o', 'demo.html'], options).status, 2);
});

test('only one concurrent snapshot can claim a new output name', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp snapshots '));
  const output = join(dir, 'shared.html');
  t.after(() => {
    rmSync(output, { force: true });
    rmdirSync(dir);
  });
  const run = promisify(execFile);
  const write = () => run(cli, ['pack', 'examples/tasks', '--db', 'demo.html', '-o', output]);
  const results = await Promise.allSettled(Array.from({ length: 8 }, write));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.reason?.code === 1).length, 7);
  const expected = readFileSync('demo.html', 'utf8').replace('PocketApp seed build', 'PocketApp snapshot');
  assert.ok(readFileSync(output, 'utf8') === expected);
});

test('the compressed browser engine expands to the pinned SQLite WebAssembly', () => {
  const html = readFileSync('demo.html', 'utf8');
  const [, wasm] = html.match(/<script id="pocketapp-wasm" type="application\/gzip">([^<]+)<\/script>/);
  assert.deepEqual(gunzipSync(Buffer.from(wasm, 'base64')),
    readFileSync('node_modules/sql.js/dist/sql-wasm-browser.wasm'));
});

test('unpack, continue in Express, then repack with the same SQLite bytes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp test '));
  const file = join(dir, 'first.sqlite');
  const copy = join(dir, 'updated.html');
  const result = join(dir, 'result.db');
  const updated = join(dir, 'new-code.html');
  const liveCopy = join(dir, 'live.html');
  const liveDb = join(dir, 'live.sqlite');
  const backup = join(dir, 'backup.sqlite');
  t.after(() => {
    for (const path of [copy, updated, liveCopy]) rmSync(path, { force: true });
    for (const db of [file, result, liveDb, backup]) {
      for (const suffix of ['', '-wal', '-shm']) rmSync(db + suffix, { force: true });
    }
    rmdirSync(dir);
  });

  execFileSync(cli, ['unpack', 'demo.html', '-o', file]);
  assert.deepEqual(readFileSync(file), readFileSync(seed));
  const reader = new DatabaseSync(file);
  reader.exec('PRAGMA journal_mode = WAL');
  const server = serve(file, 0);
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const response = await fetch(url + '/api/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Nouvelle étape' })
    });
    assert.equal(response.status, 201);
    const live = spawnSync(cli, ['pack', 'examples/tasks', '--db', file, '-o', copy], { encoding: 'utf8' });
    assert.equal(live.status, 1);
    assert.match(live.stderr, /WAL/);

    const options = { method: 'POST', headers: { 'X-PocketApp': 'export' } };
    const endpoint = url + '/api/export?format=sqlite';
    assert.equal((await fetch(endpoint, { method: 'POST' })).status, 403);
    assert.equal((await fetch(endpoint + '&format=html', options)).status, 400);
    const database = await fetch(endpoint, options);
    assert.equal(database.status, 200);
    assert.equal(database.headers.get('Cache-Control'), 'no-store');
    assert.equal(database.headers.get('Content-Type'), 'application/vnd.sqlite3');
    assert.match(database.headers.get('Content-Disposition'), /pocketapp\.sqlite/);
    writeFileSync(backup, new Uint8Array(await database.arrayBuffer()));
    assert.equal(rows(backup).at(-1).title, 'Nouvelle étape');

    const exported = await fetch(url + '/api/export', options);
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('Cache-Control'), 'no-store');
    writeFileSync(liveCopy, await exported.text());
    execFileSync(cli, ['unpack', liveCopy, '-o', liveDb]);
    assert.deepEqual(rows(liveDb), rows(backup));
  } finally {
    server.close();
    await once(server, 'close');
    reader.close();
  }
  execFileSync(cli, ['pack', 'examples/tasks', '--db', file, '-o', copy]);
  execFileSync(cli, ['unpack', copy, '-o', result]);
  assert.deepEqual(readFileSync(result), readFileSync(file));
  assert.equal(rows(result).at(-1).title, 'Nouvelle étape');
  const trusted = readFileSync(copy, 'utf8');
  writeFileSync(copy, trusted.replace('<head>', '<head><script>window.untrusted = true</script>'));
  execFileSync(cli, ['pack', 'examples/tasks', '--db', copy, '-o', updated]);
  assert.equal(readFileSync(updated, 'utf8'), trusted);
  assert.ok(readFileSync(copy, 'utf8').includes('window.untrusted'));
  const refused = spawnSync(cli, ['pack', 'examples/tasks', '-o', updated], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refusing to replace/);
  assert.equal(readFileSync(updated, 'utf8'), trusted);
  if (process.platform !== 'win32') {
    for (const path of [file, updated]) assert.equal(statSync(path).mode & 0o077, 0);
  }
  assert.throws(() => serve(seed, 0), /read-only/);
  assert.equal(rows(seed).length, 6);
});
