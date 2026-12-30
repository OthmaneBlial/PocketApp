import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { serve } from '../examples/tasks/server.js';
import { exercise, rows, seed } from './contract.js';

test('Express responses agree with the database after every request and restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp-'));
  const filename = join(dir, 'tasks.sqlite');
  let server = serve(filename, 0);
  t.after(() => {
    server.close();
    unlinkSync(filename);
    rmdirSync(dir);
  });
  await once(server, 'listening');
  const send = async (path, options) => {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path, options);
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const expected = await exercise(send, () => rows(filename));
  server.close();
  await once(server, 'close');
  server = serve(filename, 0);
  await once(server, 'listening');
  assert.deepEqual(await send('/api/tasks'), { status: 200, body: expected });
  assert.equal(rows(seed).length, 6);
});
