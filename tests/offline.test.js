import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { exercise, rows, seed } from './contract.js';
import { activate, changeList, checkList, removed, rename, title } from './ui.js';

const engine = process.env.POCKETAPP_BROWSER ?? 'chromium';
const browser = { chromium, firefox, webkit, chrome: chromium }[engine];
const dir = join('build', engine);
mkdirSync(dir, { recursive: true });

function snapshot(html) {
  const match = readFileSync(html, 'utf8').match(/<script id="pocketapp-db" type="application\/octet-stream">([^<]+)<\/script>/);
  assert.ok(match, 'Missing embedded SQLite database');
  return Buffer.from(match[1], 'base64');
}

function contents(html) {
  const db = join(dir, 'snapshot.sqlite');
  writeFileSync(db, snapshot(html));
  return rows(db);
}

async function offline(file, use) {
  const url = pathToFileURL(file).href;
  const context = await browser.launchPersistentContext('', {
    channel: engine === 'chrome' ? 'chrome' : undefined,
    offline: true,
    acceptDownloads: true
  });
  const errors = [];
  try {
    const page = context.pages()[0];
    page.setDefaultTimeout(10000);
    context.on('request', request => {
      const href = request.url();
      if (href !== url && !/^(data:|blob:)/.test(href)) errors.push(href);
    });
    page.on('websocket', socket => errors.push(socket.url()));
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(url);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await page.locator('#export:visible, [role=alert]:visible').first().waitFor();
    await use(page);
    assert.deepEqual(errors, [], 'Unexpected requests or browser errors');
    console.log(engine, file, 'offline, no external requests or page errors');
  } finally {
    await context.close();
  }
}

test('a damaged SQLite page stops startup before edits or export', async () => {
  const file = join(dir, 'damaged.html');
  const db = snapshot('demo.html');
  const original = db.toString('base64');
  db[100] = 0; // Invalid b-tree page type immediately after the SQLite header.
  writeFileSync(file, readFileSync('demo.html', 'utf8').replace(original, db.toString('base64')));
  await offline(file, async page => {
    assert.match(await page.getByRole('alert').innerText(), /Impossible d’ouvrir/);
    assert.equal(await page.getByRole('button').count(), 0);
  });
});

async function download(page, file) {
  const [copy] = await Promise.all([
    page.waitForEvent('download'),
    activate(page.getByRole('button', { name: 'Exporter ma copie' }))
  ]);
  assert.equal(copy.suggestedFilename(), 'pocketapp.html');
  await copy.saveAs(file);
}

test('the offline API matches Express and each write survives export to native SQLite', async () => {
  const file = join(dir, 'api.html');
  assert.deepEqual(snapshot('demo.html'), readFileSync(seed));
  await offline('demo.html', async page => {
    const send = (path, options) => page.evaluate(async ([url, init]) => {
      const res = await window.pocketapp.request(url, init);
      return { status: res.status, body: res.status === 204 ? null : await res.json() };
    }, [path, options]);
    await exercise(send, async (method, status) => {
      if (method === 'GET' || status >= 400) return (await send('/api/tasks')).body;
      await download(page, file);
      return contents(file);
    });
  });
});

test('export, reopen on a fresh profile, edit, export again and reopen', async () => {
  const first = process.env.POCKETAPP_INBOX ?? join(dir, 'sent', 'pocketapp.html');
  const second = join(dir, 'returned', 'pocketapp.html');
  const expected = rows(seed).filter(task => task.title !== removed);
  expected.push({ id: 7, title, done: true });
  if (!process.env.POCKETAPP_INBOX) {
    await offline('demo.html', async page => {
      await changeList(page);
      await page.getByLabel('Nouvelle tâche').fill('Unsubmitted draft');
      await download(page, first);
    });
  }
  assert.deepEqual(contents(first), expected);
  const html = readFileSync(first, 'utf8');
  assert.ok(!html.includes(title) && !html.includes('Unsubmitted draft'));
  const next = 'Acheter une boussole 🧭';
  await offline(first, async page => {
    await checkList(page);
    await rename(page, title, next);
    await download(page, second);
  });
  assert.deepEqual(contents(first), expected);
  expected.at(-1).title = next;
  assert.deepEqual(contents(second), expected);
  await offline(second, async page => {
    assert.equal(await page.getByRole('checkbox', { name: next }).isChecked(), true);
    assert.equal(await page.getByRole('checkbox', { name: removed }).count(), 0);
    assert.equal(await page.getByRole('checkbox').count(), expected.length);
  });
});
