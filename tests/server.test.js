import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { serve } from '../examples/tasks/server.js';
import { exercise, rows, seed } from './contract.js';
import { changeList, checkList, rename, title } from './ui.js';
import { contents, download, offline } from './browser.js';

async function start(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp-'));
  const filename = join(dir, 'tasks.sqlite');
  let server;
  async function stop() {
    if (!server?.listening) return;
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
  }
  t.after(async () => {
    await stop();
    unlinkSync(filename);
    rmdirSync(dir);
  });
  async function listen() {
    await stop();
    server = serve(filename, 0);
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
  }
  return { filename, url: await listen(), restart: listen, stop };
}

test('a browser preconnection cannot hold the test server open during shutdown', async t => {
  const app = await start(t);
  const { port, hostname } = new URL(app.url);
  const socket = connect(Number(port), hostname);
  await once(socket, 'connect');
  socket.setTimeout(3000, () => socket.destroy(new Error('Timed out waiting for server shutdown')));
  await Promise.all([once(socket, 'close'), app.stop()]);
});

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

test('a failed refresh after a confirmed write does not invite a second submission', async t => {
  const app = await start(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(app.url);
  await page.getByRole('checkbox').first().waitFor();
  const draft = page.getByLabel('Nouvelle tâche');
  await draft.fill('Emporter la carte');
  await page.route('**/api/tasks', route =>
    route.request().method() === 'GET' ? route.abort() : route.continue());
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const warning = page.getByRole('alert');
  await warning.waitFor();
  assert.equal(rows(app.filename).at(-1).title, 'Emporter la carte');
  assert.match(await warning.innerText(), /enregistrée sur le serveur/);
  assert.equal(await draft.inputValue(), '');
  await page.unroute('**/api/tasks');
  await page.reload();
  await page.getByRole('checkbox', { name: 'Emporter la carte' }).waitFor();
  assert.equal(await page.getByRole('checkbox').count(), 7);

  await page.route('**/api/tasks', async route => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await draft.fill('Réserver un kayak');
  await draft.press('Enter');
  await warning.waitFor();
  assert.match(await warning.innerText(), /non confirmé/);
  assert.equal(await draft.inputValue(), 'Réserver un kayak');
  assert.equal(rows(app.filename).at(-1).title, 'Réserver un kayak');
});

test('retrying a batch after a lost response does not duplicate its tasks on Express', async t => {
  const app = await start(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(app.url);
  await page.getByRole('button', { name: 'Options de la liste' }).click();
  await page.getByRole('button', { name: /Ajouter plusieurs tâches/ }).click();
  await page.getByLabel('Tâches à ajouter').fill('Carte\n- [x] Sac');
  await page.route('**/api/merge', async route => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  const submit = page.getByRole('button', { name: 'Ajouter (2)' });
  await submit.click();
  await page.getByText(/Enregistrement non confirmé/).waitFor();
  const retry = page.waitForResponse('**/api/merge');
  await submit.click();
  assert.equal((await retry).status(), 409);
  assert.deepEqual(rows(app.filename), [...rows(seed),
    { id: 7, title: 'Carte', done: false }, { id: 8, title: 'Sac', done: true }]);
});

test('export from mobile Express, stop the server, edit offline and export again', async t => {
  const app = await start(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  page.setDefaultTimeout(5000);
  await page.goto(app.url);
  await page.getByText('Serveur Express').waitFor({ state: 'attached' });
  assert.equal((await fetch(app.url + '/api/export', { method: 'POST' })).status, 403);
  await changeList(page);
  assert.deepEqual(rows(app.filename).at(-1), { id: 7, title, done: true });
  await page.reload();
  await checkList(page);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  const sent = 'build/server/pocketapp.html';
  const returned = 'build/server/returned.html';
  const expected = rows(app.filename);
  const backup = 'build/server/pocketapp.sqlite';
  await download(page, backup, 'sqlite');
  assert.deepEqual(rows(backup), expected);
  await download(page, sent);
  await app.stop();
  assert.deepEqual(contents(sent), expected);
  await offline(sent, async copy => {
    await checkList(copy);
    const initial = await copy.evaluate(async html => {
      const response = await window.pocketapp.readCopy(new File([html], 'demo.html'), '/api/tasks');
      return response.json();
    }, readFileSync('demo.html', 'utf8'));
    assert.deepEqual(initial, rows(seed));
    await rename(copy, title, 'Nouveau parcours');
    await download(copy, returned);
  });
  assert.deepEqual(rows(app.filename), expected);
  expected.at(-1).title = 'Nouveau parcours';
  assert.deepEqual(contents(returned), expected);
});
