import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { exercise, rows, seed } from './contract.js';
import { changeList, checkList, removed, rename, title } from './ui.js';
import { contents, download, engine, offline, snapshot } from './browser.js';

const dir = join('build', engine);
mkdirSync(dir, { recursive: true });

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
  assert.ok(!snapshot(first).includes(removed));
  const html = readFileSync(first, 'utf8');
  assert.ok(!html.includes(title) && !html.includes('Unsubmitted draft'));
  const next = 'Acheter une boussole 🧭';
  const keys = page => page.evaluate(async () =>
    Object.keys(await (await window.pocketapp.request('/api/task-map')).json()));
  let firstKeys;
  await offline(first, async page => {
    await checkList(page);
    firstKeys = await keys(page);
    await rename(page, title, next);
    await download(page, second);
  });
  assert.deepEqual(contents(first), expected);
  expected.at(-1).title = next;
  assert.deepEqual(contents(second), expected);
  await offline(second, async page => {
    assert.deepEqual(await keys(page), firstKeys);
    assert.equal(await page.getByRole('checkbox', { name: next }).isChecked(), true);
    assert.equal(await page.getByRole('checkbox', { name: removed }).count(), 0);
    assert.equal(await page.getByRole('checkbox').count(), expected.length);
  });
});
