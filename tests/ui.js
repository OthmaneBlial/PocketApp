import assert from 'node:assert/strict';

export const title = 'Café 🛶 </script><script>window.injected=true</script>';
export const removed = 'Préparer le pique-nique';

export function activate(control, key = 'Enter') {
  // Cover keyboard activation in WebKit and pointer input in Chromium and Firefox.
  return process.env.POCKETAPP_BROWSER === 'webkit' ? control.press(key) : control.click();
}

export async function rename(page, from, to) {
  await activate(page.getByRole('button', { name: 'Modifier « ' + from + ' »' }));
  await page.getByLabel('Titre de la tâche').fill(to);
  await activate(page.getByRole('button', { name: 'Enregistrer' }));
  await page.getByText(to, { exact: true }).waitFor();
}

export async function changeList(page) {
  const draft = 'Apporter le café';
  await page.getByLabel('Nouvelle tâche').fill(draft);
  await activate(page.getByRole('button', { name: 'Ajouter' }));
  await rename(page, draft, title);
  await activate(page.getByRole('checkbox', { name: title }), 'Space');
  await page.getByText('3 sur 7 terminées').waitFor();
  await activate(page.getByRole('button', { name: 'Supprimer « ' + removed + ' »' }));
  await activate(page.getByRole('button', { name: 'Supprimer', exact: true }));
  await page.getByText('3 sur 6 terminées').waitFor();
  await checkList(page);
}

export async function checkList(page, expected = title) {
  assert.equal(await page.getByRole('checkbox', { name: expected }).isChecked(), true);
  assert.equal(await page.getByRole('checkbox', { name: removed }).count(), 0);
  assert.equal(await page.getByRole('checkbox').count(), 6);
  assert.equal(await page.evaluate(() => window.injected), undefined);
}
