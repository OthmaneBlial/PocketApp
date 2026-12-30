const { request = fetch, exportCopy } = window.pocketapp ?? {};
const $ = selector => document.querySelector(selector);
const list = $('ul');
const notice = $('#notice');
const alert = $('[role=alert]');
const add = $('#add');
const draft = $('#title-input');
const dialog = $('dialog');
const title = $('#new-title');
const download = $('#export');
const hint = exportCopy
  ? 'Pour garder vos modifications, exportez votre copie avant de fermer.'
  : 'Les modifications sont enregistrées sur le serveur.';
$('#mode').textContent = exportCopy ? 'Fichier local' : 'Serveur Express';
notice.textContent = hint;

function warn(event) {
  event.preventDefault();
  event.returnValue = true;
}

function edit(task, remove) {
  $('#action').textContent = remove ? 'Supprimer la tâche ?' : 'Modifier la tâche';
  $('#confirm').textContent = remove ? 'Supprimer' : 'Enregistrer';
  $('dialog p').textContent = task.title;
  $('dialog p').hidden = !remove;
  title.hidden = title.disabled = remove;
  title.value = task.title;
  title.setCustomValidity('');
  $('#change').onsubmit = event => {
    event.preventDefault();
    dialog.close();
    if (remove) save('DELETE', task.id);
    else save('PATCH', task.id, { title: title.value });
  };
  dialog.showModal();
  if (remove) $('#cancel').focus();
  else title.select();
}

$('#cancel').onclick = () => dialog.close();
for (const input of [draft, title]) {
  input.oninput = () => input.setCustomValidity(input.value.trim() ? '' : 'Saisissez un titre.');
}

function row(task) {
  const item = $('#row').content.firstElementChild.cloneNode(true);
  item.querySelector('span').textContent = task.title;
  const checkbox = item.querySelector('input');
  checkbox.checked = task.done;
  checkbox.onchange = () => save('PATCH', task.id, { done: checkbox.checked }, checkbox);
  for (const button of item.querySelectorAll('button')) {
    button.setAttribute('aria-label', button.title + ' « ' + task.title + ' »');
    button.onclick = () => edit(task, button.classList.contains('remove'));
  }
  return item;
}

function render(tasks) {
  list.replaceChildren(...tasks.map(row));
  const count = tasks.filter(task => task.done).length;
  $('progress').max = tasks.length || 1;
  $('progress').value = count;
  $('#count').textContent = count + ' sur ' + tasks.length + (count > 1 ? ' terminées' : ' terminée');
  $('#empty').textContent = 'Liste vide. Ajoutez votre première tâche.';
  $('#empty').hidden = tasks.length > 0;
}

async function load() {
  const response = await request('/api/tasks');
  if (!response.ok) throw new Error('Lecture impossible');
  render(await response.json());
}

function busy(value) {
  list.inert = draft.readOnly = download.disabled = $('#add button').disabled = value;
}

async function save(method, id, body, checkbox) {
  alert.hidden = true;
  const index = checkbox && [...list.children].indexOf(checkbox.closest('li'));
  busy(true);
  try {
    const options = { method };
    if (body) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    const response = await request('/api/tasks' + (id ? '/' + id : ''), options);
    if (!response.ok) throw new Error('Écriture impossible');
    if (!id) add.reset();
    if (exportCopy) {
      notice.textContent = 'Modifications en mémoire. Exportez votre copie avant de fermer.';
      window.addEventListener('beforeunload', warn);
    } else notice.textContent = hint;
    await load();
  } catch {
    if (checkbox?.isConnected) checkbox.checked = !checkbox.checked;
    alert.textContent = 'Impossible de mettre la liste à jour. Réessayez.';
    alert.hidden = false;
  } finally {
    busy(false);
    if (checkbox) list.children[index]?.querySelector('input').focus();
    else draft.focus();
  }
}

add.onsubmit = event => {
  event.preventDefault();
  save('POST', null, { title: draft.value });
};

async function serverCopy() {
  const result = await fetch('/api/export', { method: 'POST', headers: { 'X-PocketApp': 'export' } });
  if (!result.ok) throw new Error('Export impossible');
  return result.blob();
}

download.onclick = async () => {
  busy(true);
  try {
    const blob = exportCopy ? exportCopy() : await serverCopy();
    const link = document.createElement('a');
    link.download = 'pocketapp.html';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    window.removeEventListener('beforeunload', warn);
    notice.textContent = 'Export lancé. Vérifiez vos téléchargements avant de fermer cet onglet.';
  } catch {
    notice.textContent = 'Échec de l’export. Gardez cet onglet ouvert et réessayez.';
  } finally {
    busy(false);
  }
};

try {
  await load();
  $('#add button').disabled = false;
  download.hidden = false;
} catch {
  $('#empty').textContent = 'Impossible d’ouvrir la liste. Vérifiez le fichier ou le serveur.';
}
