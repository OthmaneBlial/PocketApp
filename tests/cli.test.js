import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { serve } from '../examples/tasks/server.js';
import { rows, seed } from './contract.js';

const cli = resolve(process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

test('a relocated binary builds the same file with no runtime assets or tools in its working directory', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'pocketapp standalone '));
  const binary = join(cwd, basename(cli));
  const output = join(cwd, 'demo.html');
  t.after(() => {
    rmSync(binary, { force: true });
    rmSync(output, { force: true });
    rmdirSync(cwd);
  });
  copyFileSync(cli, binary);
  execFileSync(binary, ['pack', resolve('examples/tasks'), '-o', 'demo.html'], {
    cwd, env: { ...process.env, PATH: '' }
  });
  assert.deepEqual(readFileSync(output), readFileSync('demo.html'));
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
  t.after(() => {
    for (const path of [file, copy, result, updated]) rmSync(path, { force: true });
    rmdirSync(dir);
  });

  execFileSync(cli, ['unpack', 'demo.html', '-o', file]);
  assert.deepEqual(readFileSync(file), readFileSync(seed));
  const server = serve(file, 0);
  try {
    await once(server, 'listening');
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Nouvelle étape' })
    });
    assert.equal(response.status, 201);
  } finally {
    server.close();
    await once(server, 'close');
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
