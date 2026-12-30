import assert from 'node:assert/strict';

export const title = 'Café 🛶 </script><script>window.injected=true</script>';
export const removed = 'Préparer le pique-nique';

export async function rename(page, from, to) {
  await page.getByRole('button', { name: 'Modifier « ' + from + ' »' }).click();
  await page.getByLabel('Titre de la tâche').fill(to);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(to, { exact: true }).waitFor();
}

export async function changeList(page) {
  const draft = 'Apporter le café';
  await page.getByLabel('Nouvelle tâche').fill(draft);
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await rename(page, draft, title);
  await page.getByRole('checkbox', { name: title }).check();
  await page.getByText('3 sur 7 terminées').waitFor();
  await page.getByRole('button', { name: 'Supprimer « ' + removed + ' »' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByText('3 sur 6 terminées').waitFor();
  await checkList(page);
}

export async function checkList(page) {
  assert.equal(await page.getByRole('checkbox', { name: title }).isChecked(), true);
  assert.equal(await page.getByRole('checkbox', { name: removed }).count(), 0);
  assert.equal(await page.getByRole('checkbox').count(), 6);
  assert.equal(await page.evaluate(() => window.injected), undefined);
}
