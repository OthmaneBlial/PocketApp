import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { exercise, rows, seed } from './contract.js';
import { changeList, checkList, removed, rename, title } from './ui.js';
import { contents, download, engine, offline, snapshot } from './browser.js';

const dir = join('build', engine);
mkdirSync(dir, { recursive: true });

test('read another copy as SQLite data and ignore all its HTML and scripts', async () => {
  const file = join(dir, 'unrelated.sqlite');
  writeFileSync(file, readFileSync(seed));
  const db = new DatabaseSync(file);
  db.exec('CREATE VIEW unrelated AS SELECT * FROM tasks');
  db.close();
  await offline('demo.html', async page => {
    const result = await page.evaluate(async unrelated => {
      const { request, readCopy, exportCopy } = window.pocketapp;
      const original = document.querySelector('#pocketapp-db');
      const foreign = original.cloneNode();
      foreign.textContent = unrelated;
      const input = text => readCopy(new File([text], 'other.html'), '/api/tasks');
      const copy = await exportCopy().text();
      await request('/api/tasks/2', { method: 'DELETE' });
      const other = await input('<script>window.injected=true</script><img src="https://invalid.test/">' + copy);
      const invalid = ['', copy + copy, foreign.outerHTML, original.outerHTML.slice(0, -3),
        original.outerHTML.replace(original.textContent, '!!!!')];
      const wrongSchema = new File([Uint8Array.from(atob(unrelated), ch => ch.charCodeAt(0))], 'other.db');
      const oversized = new File([new Uint8Array(16 * 1024 * 1024 + 1)], 'big.sqlite');
      return {
        incoming: await other.json(),
        localCount: (await (await request('/api/tasks')).json()).length,
        rejected: (await Promise.allSettled([...invalid.map(input), readCopy(wrongSchema, '/api/tasks'),
          readCopy(oversized, '/api/tasks')])).map(item => item.status),
        injected: Boolean(window.injected)
      };
    }, readFileSync(file).toString('base64'));
    assert.deepEqual(result, {
      incoming: rows(seed), localCount: 5, rejected: Array(7).fill('rejected'), injected: false
    });
  });
});

test('a standalone SQLite Blob captures the current data and stays independent of later edits', async () => {
  const file = join(dir, 'standalone.sqlite');
  await offline('demo.html', async page => {
    await rename(page, removed, 'Carte du lac');
    await page.getByRole('button', { name: /Terminées/ }).press('Enter');
    await download(page, file, 'sqlite');
    await page.getByText(/Export SQLite lancé/).waitFor();
    assert.ok(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))));
    await page.evaluate(async () => { await window.pocketapp.request('/api/tasks/2', { method: 'DELETE' }); });
    const expected = rows(seed);
    expected[1].title = 'Carte du lac';
    assert.deepEqual(rows(file), expected);
    const html = join(dir, 'after-backup.html');
    await download(page, html);
    assert.deepEqual(contents(html), expected.filter(task => task.id !== 2));
    assert.ok(!snapshot(html).includes('Carte du lac'));
  });
});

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

test('multi-line paste opens a review before the single-line field can truncate it', async () => {
  await offline('demo.html', async page => {
    const draft = page.getByLabel('Nouvelle tâche');
    await draft.fill('Mon brouillon');
    const paste = text => draft.evaluate((input, value) => {
      const data = new DataTransfer();
      data.setData('text/plain', value);
      // Firefox ignores clipboardData passed to the ClipboardEvent constructor.
      const event = new Event('paste', { cancelable: true });
      return input.dispatchEvent(Object.assign(event, { clipboardData: data }));
    }, text);
    assert.ok(await paste('Une seule tâche\n'));
    const value = 'A'.repeat(120) + '\n' + 'B'.repeat(120);
    assert.ok(!await paste(value));
    assert.equal(await page.getByLabel('Tâches à ajouter').inputValue(), value);
    await page.keyboard.press('Escape');
    assert.equal(await draft.inputValue(), 'Mon brouillon');
    assert.equal(await page.getByRole('checkbox').count(), 6);
  });
});

test('batch entry validates every line and preserves Markdown completion on export', async () => {
  const file = join(dir, 'batch.html');
  await offline('demo.html', async page => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole('button', { name: /Terminées/ }).press('Enter');
    await page.getByRole('button', { name: 'Options de la liste' }).press('Enter');
    await page.getByRole('button', { name: /Ajouter plusieurs tâches/ }).press('Enter');
    const batch = page.getByRole('dialog');
    const input = batch.getByLabel('Tâches à ajouter');
    const submit = batch.getByRole('button', { name: /Ajouter/ });
    await input.fill('Carte\n- [ ] ' + 'x'.repeat(161));
    assert.ok(await submit.isDisabled());
    assert.match(await batch.getByRole('alert').innerText(), /ligne 2/);
    await input.fill('Carte\n'.repeat(101));
    assert.ok(await submit.isDisabled());
    await input.fill('  Carte  \r\n\r\n- [X] Café 🛶\n• Lampe\n* [ ] ' + title);
    assert.equal(await submit.innerText(), 'Ajouter (4)');
    assert.ok(await batch.evaluate(el => el.scrollWidth <= el.clientWidth));
    await submit.press('Enter');
    await page.getByText('3 sur 10 terminées').waitFor();
    assert.equal(await page.getByRole('checkbox').count(), 10);
    assert.equal(await page.evaluate(() => window.injected), undefined);
    await download(page, file);
  });
  assert.deepEqual(contents(file), [...rows(seed),
    { id: 7, title: 'Carte', done: false }, { id: 8, title: 'Café 🛶', done: true },
    { id: 9, title: 'Lampe', done: false }, { id: 10, title, done: false }]);
});

test('a plain text download shares just the matching tasks and their checkmarks', async () => {
  const file = join(dir, 'selection.txt');
  await offline('demo.html', async page => {
    await rename(page, removed, 'Météo du lac 🛶');
    await page.getByLabel('Nouvelle tâche').fill('Ne pas partager');
    await page.getByRole('button', { name: 'Rechercher une tâche' }).press('Enter');
    await page.getByRole('searchbox').fill('meteo');
    await page.getByRole('button', { name: 'Options de la liste' }).press('Enter');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Télécharger la sélection/ }).press('Enter')
    ]);
    assert.equal(download.suggestedFilename(), 'pocketapp.txt');
    await download.saveAs(file);
    assert.equal(readFileSync(file, 'utf8'), '- [ ] Météo du lac 🛶\n- [x] Vérifier la météo\n');
    assert.ok(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))));
  });
});

test('print only the visible checklist and keep private drafts and editing controls off paper', async () => {
  await offline('demo.html', async page => {
    await page.evaluate(() => { window.print = () => { window.printed = !document.querySelector('dialog[open]'); }; });
    await page.getByLabel('Nouvelle tâche').fill('Brouillon privé');
    await page.getByRole('button', { name: /À faire/ }).press('Enter');
    await page.getByRole('button', { name: 'Options de la liste' }).press('Enter');
    await page.getByRole('button', { name: /Imprimer la sélection/ }).press('Enter');
    assert.equal(await page.evaluate(() => window.printed), true);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.getByRole('checkbox').count(), 4);
    assert.equal(await page.getByRole('button').count(), 0);
    assert.ok(await page.getByLabel('Nouvelle tâche').isHidden());
    assert.ok(await page.getByRole('heading', { name: 'Week-end au lac' }).isVisible());
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await page.getByLabel('Nouvelle tâche').inputValue(), 'Brouillon privé');
  });
});

test('search combines with status filters and clears on Escape without editing the data', async () => {
  await offline('demo.html', async page => {
    const find = page.getByRole('button', { name: 'Rechercher une tâche' });
    const search = page.getByRole('searchbox');
    await find.press('Enter');
    assert.ok(await search.evaluate(el => el === document.activeElement));
    await search.fill('  METEO ');
    assert.equal(await page.getByRole('checkbox').count(), 1);
    assert.ok(await page.getByRole('checkbox', { name: 'Vérifier la météo' }).isChecked());
    await page.getByRole('button', { name: /À faire/ }).press('Enter');
    await page.getByText('Aucun résultat dans cette sélection.').waitFor();
    await search.fill('piQue');
    assert.equal(await page.getByRole('checkbox').count(), 1);
    await search.press('Escape');
    assert.ok(await search.isHidden());
    assert.ok(await find.evaluate(el => el === document.activeElement));
    assert.equal(await page.getByRole('checkbox').count(), 4);
    assert.ok(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))));
  });
});

test('filtering keeps the full progress and exports even the hidden tasks', async () => {
  const file = join(dir, 'filtered.html');
  await offline('demo.html', async page => {
    await page.setViewportSize({ width: 320, height: 568 });
    const buttons = page.getByRole('group', { name: 'Filtrer les tâches' });
    const boxes = page.getByRole('checkbox');
    await buttons.getByRole('button', { name: /À faire/ }).press('Enter');
    assert.equal(await boxes.count(), 4);
    await boxes.first().press('Space');
    await page.getByText('3 sur 6 terminées').waitFor();
    assert.equal(await boxes.count(), 3);
    assert.ok(await boxes.first().evaluate(el => el === document.activeElement));
    await download(page, file);
    const expected = rows(seed);
    expected[0].done = true;
    assert.deepEqual(contents(file), expected);
    await buttons.getByRole('button', { name: /Terminées/ }).press('Enter');
    assert.equal(await boxes.count(), 3);
    for (let remaining = 2; remaining >= 0; remaining--) {
      await boxes.first().press('Space');
      await boxes.nth(remaining).waitFor({ state: 'detached' });
    }
    await page.getByText('Aucune tâche terminée.').waitFor();
    const draft = page.getByLabel('Nouvelle tâche');
    await draft.fill('Prendre une lampe');
    await draft.press('Enter');
    await page.getByRole('checkbox', { name: 'Prendre une lampe' }).waitFor();
    assert.equal(await boxes.count(), 7);
    assert.ok(await buttons.getByRole('button', { name: /Toutes/, pressed: true }).isVisible());
    assert.ok(await buttons.evaluate(el => el.scrollWidth <= el.clientWidth));
  });
});

test('keep keyboard focus in the list and reopen an empty checklist without reseeding', async () => {
  const empty = join(dir, 'empty.html');
  const reused = join(dir, 'reused.html');
  await offline('demo.html', async page => {
    const buttons = page.getByRole('button', { name: /^Supprimer «/ });
    const boxes = page.getByRole('checkbox');
    await buttons.last().press('Enter');
    await page.keyboard.press('Escape');
    assert.equal(await buttons.count(), 6);
    await rename(page, rows(seed).at(-1).title, 'Lire la météo');
    assert.ok(await page.locator('li:last-child .edit').evaluate(el => el === document.activeElement));
    for (let remaining = 5; remaining >= 0; remaining--) {
      await buttons.last().press('Enter');
      await page.getByRole('button', { name: 'Supprimer', exact: true }).press('Enter');
      await boxes.nth(remaining).waitFor({ state: 'detached' });
      assert.equal(await boxes.count(), remaining);
      const target = remaining ? boxes.last() : page.getByLabel('Nouvelle tâche');
      assert.ok(await target.evaluate(el => el === document.activeElement));
    }
    await download(page, empty);
  });
  assert.deepEqual(contents(empty), []);
  await offline(empty, async page => {
    await page.getByText('Aucune tâche').waitFor();
    await page.getByText(/Liste vide/).waitFor();
    const draft = page.getByLabel('Nouvelle tâche');
    await draft.fill('Repartir au lac');
    await draft.press('Enter');
    await page.getByRole('checkbox', { name: 'Repartir au lac' }).waitFor();
    await download(page, reused);
  });
  assert.deepEqual(contents(reused), [{ id: 7, title: 'Repartir au lac', done: false }]);
});

test('two exports in one tab stay independent with browser storage blocked', async () => {
  const first = join(dir, 'first.html');
  const second = join(dir, 'second.html');
  const original = rows(seed)[0].title;
  await offline('demo.html', async page => {
    await page.addInitScript(() => {
      for (const key of ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'storage']) {
        Object.defineProperty(key === 'storage' ? navigator : window, key, {
          get() {
            console.error('Unexpected storage access', key);
            throw new DOMException('Storage disabled', 'SecurityError');
          }
        });
      }
    });
    await page.reload();
    const warns = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    await rename(page, original, 'Carte du matin');
    assert.ok(await warns());
    await download(page, first);
    assert.ok(!await warns());
    await rename(page, 'Carte du matin', 'Carte du soir');
    assert.ok(await warns());
    await download(page, second);
    assert.ok(!await warns());
    await page.reload();
    await page.getByText(original, { exact: true }).waitFor();
  });
  assert.equal(contents(first)[0].title, 'Carte du matin');
  assert.equal(contents(second)[0].title, 'Carte du soir');
});

test('export, reopen on a fresh profile, edit, export again and reopen', async () => {
  const returned = process.env.POCKETAPP_RETURNED;
  const inbox = returned ?? process.env.POCKETAPP_INBOX;
  const first = inbox ?? join(dir, 'sent', 'pocketapp.html');
  const second = join(dir, 'returned', 'pocketapp.html');
  const compass = 'Acheter une boussole 🧭';
  const previous = returned ? compass : title;
  const next = returned ? 'Tester la boussole au bord du lac' : compass;
  const expected = rows(seed).filter(task => task.title !== removed);
  expected.push({ id: 7, title: previous, done: true });
  if (!inbox) {
    await offline('demo.html', async page => {
      await changeList(page);
      await page.getByLabel('Nouvelle tâche').fill('Unsubmitted draft');
      await download(page, first);
    });
  }
  assert.deepEqual(contents(first), expected);
  const original = snapshot(first);
  assert.ok(!original.includes(removed));
  const html = readFileSync(first, 'utf8');
  assert.ok(!html.includes(previous) && !html.includes('Unsubmitted draft'));
  const keys = page => page.evaluate(async () =>
    Object.keys(await (await window.pocketapp.request('/api/task-map')).json()));
  let firstKeys;
  await offline(first, async page => {
    await checkList(page, previous);
    firstKeys = await keys(page);
    await rename(page, previous, next);
    await download(page, second);
  });
  assert.deepEqual(contents(first), expected);
  expected.at(-1).title = next;
  assert.deepEqual(contents(second), expected);
  const updated = snapshot(second);
  assert.ok(!original.equals(updated));
  const app = html.replace(original.toString('base64'), '');
  const reexported = readFileSync(second, 'utf8').replace(updated.toString('base64'), '');
  assert.ok(app === reexported, 'Only the SQLite block should change across exports');
  await offline(second, async page => {
    assert.deepEqual(await keys(page), firstKeys);
    assert.equal(await page.getByRole('checkbox', { name: next }).isChecked(), true);
    assert.equal(await page.getByRole('checkbox', { name: removed }).count(), 0);
    assert.equal(await page.getByRole('checkbox').count(), expected.length);
  });
});
