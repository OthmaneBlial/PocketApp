import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { serve } from '../examples/tasks/server.js';
import { exercise, rows, seed } from './contract.js';
import { changeList, checkList, title } from './ui.js';

async function start(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp-'));
  const filename = join(dir, 'tasks.sqlite');
  let server;
  t.after(async () => {
    server.close();
    await once(server, 'close');
    unlinkSync(filename);
    rmdirSync(dir);
  });
  async function listen() {
    if (server) {
      server.close();
      await once(server, 'close');
    }
    server = serve(filename, 0);
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
  }
  return { filename, url: await listen(), restart: listen };
}

test('Express responses agree with the database after every request and restart', async t => {
  const app = await start(t);
  const send = async (path, options) => {
    const res = await fetch(app.url + path, options);
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const expected = await exercise(send, () => rows(app.filename));
  app.url = await app.restart();
  assert.deepEqual(await send('/api/tasks'), { status: 200, body: expected });
  assert.equal(rows(seed).length, 6);
});

test('the Express UI persists changes across a reload on a small screen', async t => {
  const app = await start(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  page.setDefaultTimeout(5000);
  await page.goto(app.url);
  await page.getByText('Serveur Express').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Exporter ma copie' }).count(), 0);
  await changeList(page);
  assert.deepEqual(rows(app.filename).at(-1), { id: 7, title, done: true });
  await page.reload();
  await checkList(page);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
});
