import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { serve } from '../examples/tasks/server.js';
import { rows, seed } from './contract.js';

const cli = resolve(process.platform === 'win32' ? 'pocketapp.exe' : 'pocketapp');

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
  t.after(() => {
    for (const path of [file, copy, result]) rmSync(path, { force: true });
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
  assert.throws(() => serve(seed, 0), /read-only/);
  assert.equal(rows(seed).length, 6);
});
