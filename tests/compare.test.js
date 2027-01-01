import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { contents, download, engine, offline } from './browser.js';
import { rows, seed } from './contract.js';
import { activate, rename } from './ui.js';

const dir = join('build', engine, 'comparison');
const incoming = join(dir, 'amis.html');
const mine = join(dir, 'moi.html');
const merged = join(dir, 'ensemble.html');
const initial = rows(seed);

async function chooseFile(page, file) {
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    activate(page.getByRole('button', { name: 'Comparer une copie' }))
  ]);
  await picker.setFiles(file);
  const review = page.getByRole('dialog', { name: 'Comparer les copies' });
  await review.waitFor();
  return review;
}

async function editIndependently(file, extra, name, remove) {
  await offline('demo.html', async page => {
    await page.getByLabel('Nouvelle tâche').fill(extra);
    await activate(page.getByRole('button', { name: 'Ajouter' }));
    await rename(page, initial[0].title, name);
    if (file === incoming) await activate(page.getByRole('checkbox', { name }), 'Space');
    await activate(page.getByRole('button', { name: 'Supprimer « ' + remove + ' »' }));
    await activate(page.getByRole('button', { name: 'Supprimer', exact: true }));
    await download(page, file);
  });
  assert.deepEqual(contents(file).at(-1), { id: 7, title: extra, done: false });
}

test('the README backup adds a compass alongside the reader’s binoculars', async () => {
  const compass = { id: 7, title: 'Bring a compass', done: false };
  const backup = 'docs/compass.db';
  const output = join(dir, 'weekend.html');
  assert.deepEqual(rows(backup).at(-1), compass);
  await offline('demo.html', async page => {
    await page.getByLabel('Nouvelle tâche').fill('Pack binoculars');
    await activate(page.getByRole('button', { name: 'Ajouter' }));
    await activate(page.getByRole('checkbox', { name: 'Pack binoculars' }), 'Space');
    await page.getByText('3 sur 7 terminées').waitFor();
    const review = await chooseFile(page, backup);
    assert.equal(await review.getByRole('checkbox').count(), 3);
    assert.ok(await review.getByRole('checkbox', { name: /Bring a compass/ }).isChecked());
    await activate(review.getByRole('button', { name: 'Appliquer (1)' }));
    await page.getByText('3 sur 8 terminées').waitFor();
    await download(page, output);
  });
  assert.deepEqual(contents(output), [
    ...initial, { id: 7, title: 'Pack binoculars', done: true }, { ...compass, id: 8 }
  ]);
});

test('reconcile independent copies, choose fields, preserve both task 7s and avoid duplicates', async () => {
  const ownTitle = 'Tracer notre itinéraire';
  const theirTitle = 'Repérer les sentiers';
  const extra = 'Prévoir une trousse de secours';
  await editIndependently(incoming, extra, theirTitle, initial[1].title);
  await editIndependently(mine, 'Prendre des jumelles', ownTitle, initial[2].title);
  const before = contents(mine);
  await offline(mine, async page => {
    const review = await chooseFile(page, incoming);
    assert.equal(await review.getByRole('checkbox').count(), 5);
    assert.equal(await review.getByRole('checkbox', { checked: true }).count(), 1);
    assert.ok(await review.getByRole('checkbox', { name: /Ajouter/ }).isChecked());
    await activate(review.getByRole('button', { name: 'Annuler' }));
    assert.equal(await page.getByRole('checkbox', { name: extra }).count(), 0);

    await page.locator('main').drop({ files: incoming });
    await review.waitFor();
    assert.ok(await page.locator('#drop').isHidden());
    await activate(review.getByRole('checkbox', { name: /Marquer comme terminée/ }), 'Space');
    await activate(review.getByRole('checkbox', { name: /Supprimer/ }), 'Space');
    await activate(review.getByRole('button', { name: 'Appliquer (3)' }));
    await review.waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('checkbox', { name: ownTitle }).isChecked());
    await download(page, merged);
  });

  assert.deepEqual(contents(mine), before);
  const expected = before.filter(task => task.id !== 2);
  expected[0].done = true;
  expected.push({ id: 8, title: extra, done: false });
  assert.deepEqual(contents(merged), expected);
  await offline(merged, async page => {
    await page.setViewportSize({ width: 320, height: 568 });
    const review = await chooseFile(page, incoming);
    assert.equal(await review.getByRole('checkbox').count(), 2);
    assert.ok(await review.getByRole('button', { name: /Appliquer/ }).isDisabled());
    assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth));
    await activate(review.getByRole('checkbox', { name: /Renommer/ }), 'Space');
    await activate(review.getByRole('checkbox', { name: /Restaurer/ }), 'Space');
    await activate(review.getByRole('button', { name: 'Appliquer (2)' }));
    await review.waitFor({ state: 'hidden' });
    await chooseFile(page, incoming);
    await review.getByText(/Aucun changement/).waitFor();
    await activate(review.getByRole('button', { name: 'Fermer' }));
    const result = join(dir, 'retour.html');
    await download(page, result);
    expected[0].title = theirTitle;
    expected.splice(1, 0, initial[2]);
    assert.deepEqual(contents(result), expected);
  });
});

test('review a standalone SQLite download without replacing the open checklist', async () => {
  const backup = join(dir, 'amis.sqlite');
  const result = join(dir, 'from-backup.html');
  const title = 'Trouver un sentier ombragé';
  await offline('demo.html', async page => {
    await rename(page, initial[0].title, title);
    await download(page, backup, 'sqlite');
  });
  await offline('demo.html', async page => {
    const local = 'Préparer un goûter';
    await rename(page, initial[1].title, local);
    const review = await chooseFile(page, backup);
    assert.equal(await review.getByRole('checkbox').count(), 2);
    assert.equal(await review.getByRole('checkbox', { checked: true }).count(), 0);
    await activate(review.getByRole('checkbox', { name: new RegExp(title) }), 'Space');
    await activate(review.getByRole('button', { name: 'Appliquer (1)' }));
    await review.waitFor({ state: 'hidden' });
    await download(page, result);
    assert.deepEqual(contents(result), [{ ...initial[0], title }, { ...initial[1], title: local }, ...initial.slice(2)]);
  });
});

test('reject an incompatible file without editing the open list', async () => {
  await offline('demo.html', async page => {
    await page.locator('main').drop({ files: ['demo.html', 'demo.html'] });
    await page.getByText('Déposez une seule copie à la fois.').waitFor();
    const review = await chooseFile(page, {
      name: 'other.html', mimeType: 'text/html', buffer: Buffer.from('<script>window.injected=true</script>')
    });
    await review.getByText(/Copie incompatible/).waitFor();
    assert.equal(await review.getByRole('checkbox').count(), 0);
    await activate(review.getByRole('button', { name: 'Fermer' }));
    assert.equal(await page.evaluate(() => window.injected), undefined);
    await chooseFile(page, { name: 'missing.db', mimeType: 'application/octet-stream', buffer: Buffer.alloc(512) });
    await review.getByText(/Copie incompatible/).waitFor();
    await activate(review.getByRole('button', { name: 'Fermer' }));
    const file = join(dir, 'intact.html');
    await download(page, file);
    assert.deepEqual(contents(file), initial);
  });
});
