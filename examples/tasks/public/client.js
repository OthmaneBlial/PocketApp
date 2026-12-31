const { request = fetch, exportCopy, exportDatabase, readCopy } = window.pocketapp ?? {};
const $ = selector => document.querySelector(selector);
const list = $('ul');
const filters = $('#filters');
const find = $('#find');
const search = $('#search');
let tasks = [];
let filter = 'all';
const notice = $('#notice');
const alert = $('.tasks [role=alert]');
const add = $('#add');
const draft = $('#title-input');
const dialog = $('#edit');
const title = $('#new-title');
const download = $('#export');
const optionsDialog = $('#options');
const batch = $('#batch');
const lines = $('#lines');
const submitList = $('#submit-list');
const compare = $('#compare');
const review = $('#review');
const differences = $('#differences');
const apply = $('#apply');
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
  $('#edit p').textContent = task.title;
  $('#edit p').hidden = !remove;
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
  item.id = 'task-' + task.id;
  item.querySelector('span').textContent = task.title;
  const checkbox = item.querySelector('input');
  checkbox.checked = task.done;
  checkbox.onchange = () => save('PATCH', task.id, { done: checkbox.checked });
  for (const button of item.querySelectorAll('button')) {
    button.setAttribute('aria-label', button.title + ' « ' + task.title + ' »');
    button.onclick = () => edit(task, button.classList.contains('remove'));
  }
  return item;
}

function searchable(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function visibleTasks() {
  const term = searchable(search.value.trim());
  return tasks.filter(task =>
    (filter === 'all' || task.done === (filter === 'done')) &&
    (!term || searchable(task.title).includes(term)));
}

function showTasks() {
  const visible = visibleTasks();
  list.replaceChildren(...visible.map(row));
  $('#print').disabled = $('#text').disabled = !visible.length;
  for (const button of filters.children) button.setAttribute('aria-pressed', button.value === filter);
  const empty = $('#empty');
  empty.hidden = visible.length > 0;
  if (!tasks.length) empty.textContent = 'Liste vide. Ajoutez votre première tâche.';
  else if (search.value.trim()) empty.textContent = 'Aucun résultat dans cette sélection.';
  else empty.textContent = filter === 'done' ? 'Aucune tâche terminée.' : 'Tout est prêt !';
}

function toggleSearch() {
  search.hidden = !search.hidden;
  find.setAttribute('aria-expanded', !search.hidden);
  if (search.hidden) {
    search.value = '';
    showTasks();
    find.focus();
  } else search.focus();
}

find.onclick = toggleSearch;
search.oninput = showTasks;
search.onkeydown = event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    toggleSearch();
  }
};

for (const button of filters.children) {
  button.onclick = () => {
    filter = button.value;
    showTasks();
  };
}

function render(items) {
  tasks = items;
  const count = tasks.filter(task => task.done).length;
  $('progress').max = tasks.length || 1;
  $('progress').value = count;
  $('#count').textContent = tasks.length
    ? count + ' sur ' + tasks.length + (count > 1 ? ' terminées' : ' terminée')
    : 'Aucune tâche';
  $('#filters [value=all] span').textContent = tasks.length;
  $('#filters [value=open] span').textContent = tasks.length - count;
  $('#filters [value=done] span').textContent = count;
  $('#tools').hidden = false;
  showTasks();
}

async function load() {
  const response = await request('/api/tasks');
  if (!response.ok) throw new Error('Lecture impossible');
  render(await response.json());
}

function busy(value) {
  list.inert = $('#tools').inert = draft.readOnly = download.disabled = $('#add button').disabled = value;
  compare.disabled = value;
}

async function write(path, method, body) {
  const options = { method };
  if (body) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const response = await request(path, options);
  if (!response.ok) throw new Error('Écriture impossible');
  if (exportCopy) {
    notice.textContent = 'Modifications en mémoire. Exportez votre copie avant de fermer.';
    window.addEventListener('beforeunload', warn);
  } else notice.textContent = hint;
  try {
    await load();
  } catch {
    alert.textContent = exportCopy
      ? 'Modification enregistrée en mémoire. Exportez la copie et ouvrez-la pour actualiser la liste.'
      : 'Modification enregistrée sur le serveur. Rechargez la page pour actualiser la liste.';
    alert.hidden = false;
  }
}

async function save(method, id, body) {
  alert.hidden = true;
  const item = id && $('#task-' + id);
  const index = item && [...list.children].indexOf(item);
  busy(true);
  try {
    await write('/api/tasks' + (id ? '/' + id : ''), method, body);
    if (!id) {
      add.reset();
      if (filter === 'done' || search.value) {
        if (filter === 'done') filter = 'all';
        search.value = '';
        showTasks();
      }
    }
  } catch {
    if (body?.done !== undefined) item.querySelector('input').checked = !body.done;
    alert.textContent = exportCopy
      ? 'Impossible de mettre la liste à jour. Réessayez.'
      : 'Enregistrement non confirmé. Rechargez la page pour vérifier la liste.';
    alert.hidden = false;
  } finally {
    busy(false);
    const target = item && ($('#task-' + id) ?? list.children[index] ?? list.lastElementChild);
    (target?.querySelector(body?.title ? '.edit' : 'input') ?? draft).focus();
  }
}

add.onsubmit = event => {
  event.preventDefault();
  save('POST', null, { title: draft.value });
};

const listProblem = $('#batch-error');
let changesToAdd;

function prepareList() {
  changesToAdd = [];
  let message = '';
  for (const [index, raw] of lines.value.split('\n').entries()) {
    if (!raw.trim()) continue;
    const text = raw.trim().replace(/^[-*•](?:\s+|$)/, '');
    const box = text.match(/^\[([ xX])\](?:\s+|$)/);
    const title = box ? text.slice(box[0].length) : text;
    if (!title || title.length > 160 || title.includes('\0') || !title.isWellFormed()) {
      message = 'Le titre de la ligne ' + (index + 1) + ' doit contenir de 1 à 160 caractères.';
      break;
    }
    if (changesToAdd.length === 100) {
      message = 'Ajoutez 100 tâches au maximum à la fois.';
      break;
    }
    changesToAdd.push({ after: { title, done: box?.[1].toLowerCase() === 'x' } });
  }
  listProblem.textContent = message;
  listProblem.hidden = !message;
  lines.setAttribute('aria-invalid', !!message);
  submitList.disabled = !!message || !changesToAdd.length;
  submitList.textContent = submitList.disabled ? 'Ajouter' : 'Ajouter (' + changesToAdd.length + ')';
}

$('#add-list').onsubmit = async event => {
  event.preventDefault();
  if (submitList.disabled) return;
  lines.readOnly = submitList.disabled = $('#cancel-list').disabled = true;
  alert.hidden = true;
  try {
    // Reuse the same keys if the server saved the list but the response was lost.
    for (const change of changesToAdd) change.key ??= crypto.randomUUID().replaceAll('-', '');
    await write('/api/merge', 'POST', { changes: changesToAdd });
    filter = 'all';
    search.value = '';
    showTasks();
    batch.close();
  } catch {
    listProblem.textContent = exportCopy
      ? 'Impossible d’ajouter ces tâches. Vérifiez la liste.'
      : 'Enregistrement non confirmé. Vérifiez la liste sur le serveur avant de réessayer.';
    listProblem.hidden = false;
  } finally {
    lines.readOnly = submitList.disabled = $('#cancel-list').disabled = false;
  }
};

lines.oninput = prepareList;
batch.oncancel = event => { if (lines.readOnly) event.preventDefault(); };
$('#cancel-list').onclick = () => batch.close();
function openList(text) {
  lines.value = text;
  prepareList();
  batch.showModal();
}

$('#add-many').onclick = () => {
  optionsDialog.close();
  openList('');
};
draft.onpaste = event => {
  const text = event.clipboardData?.getData('text/plain') ?? '';
  if ($('#add button').disabled || !/[\r\n]/.test(text.trim())) return;
  event.preventDefault();
  openList(text);
};

function choices(local, incoming) {
  for (const [key, after] of Object.entries(incoming)) {
    const before = local[key];
    function offer(action, text, field = '') {
      const label = $('#choice').content.firstElementChild.cloneNode(true);
      const box = label.querySelector('input');
      box.name = key;
      box.value = field;
      box.checked = before === undefined;
      label.classList.toggle('deletion', !after);
      label.querySelector('strong').textContent = action;
      label.querySelector('span span').textContent = text;
      if (field === 'title') {
        label.querySelector('del').hidden = false;
        label.querySelector('del').textContent = before.title;
      }
      differences.append(label);
    }

    if (!after) {
      if (before) offer('Supprimer', before.title);
    } else if (!before) {
      const action = before === null ? 'Restaurer' : 'Ajouter';
      offer(action + (after.done ? ' · Terminée' : ' · À faire'), after.title);
    } else {
      if (before.title !== after.title) offer('Renommer', after.title, 'title');
      if (before.done !== after.done) offer(after.done ? 'Marquer comme terminée' : 'Remettre à faire', before.title, 'done');
    }
  }
}

function selection(local, incoming) {
  const selected = new Map();
  for (const { name: key, value: field } of differences.querySelectorAll(':checked')) {
    const before = local[key];
    const after = field ? selected.get(key)?.after ?? { ...before } : incoming[key];
    if (field) after[field] = incoming[key][field];
    selected.set(key, { key, before, after });
  }
  return [...selected.values()];
}

function updateCount() {
  const count = differences.querySelectorAll(':checked').length;
  apply.textContent = 'Appliquer (' + count + ')';
  apply.disabled = count === 0;
}

async function compareFile(file) {
  busy(true);
  alert.hidden = true;
  differences.replaceChildren();
  const problem = $('#review [role=alert]');
  problem.hidden = true;
  try {
    const path = '/api/task-map';
    const local = await (await request(path)).json();
    const other = await readCopy(file, path);
    if (!other.ok) throw new Error('Copie incompatible');
    const incoming = await other.json();
    choices(local, incoming);
    $('#explanation').textContent = differences.childElementCount
      ? 'Cochez les changements à reprendre de « ' + file.name + ' ». Les autres tâches resteront intactes.'
      : 'Aucun changement à reprendre de « ' + file.name + ' ».';
    $('#merge').onsubmit = async event => {
      event.preventDefault();
      apply.disabled = true;
      try {
        await write('/api/merge', 'POST', { changes: selection(local, incoming) });
        review.close();
      } catch {
        problem.textContent = 'Impossible d’appliquer ces changements. Fermez et comparez à nouveau.';
        problem.hidden = false;
      }
    };
  } catch (error) {
    differences.replaceChildren();
    $('#explanation').textContent = error instanceof RangeError
      ? 'La limite est de 32 Mo pour le fichier HTML et de 16 Mo pour la base SQLite.'
      : 'Copie incompatible. Choisissez une copie HTML ou une base SQLite exportée par cette version de la liste.';
  }
  busy(false);
  apply.hidden = !differences.childElementCount;
  $('#dismiss').textContent = apply.hidden ? 'Fermer' : 'Annuler';
  updateCount();
  review.showModal();
}

differences.onchange = updateCount;
$('#dismiss').onclick = () => review.close();
review.onclose = () => {
  differences.replaceChildren();
  $('#merge').onsubmit = null;
};
compare.onclick = () => $('#copy').click();
$('#copy').onchange = event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (file) compareFile(file);
};

if (readCopy) {
  const drop = $('#drop');
  const ready = () => !compare.hidden && !compare.disabled && !$('dialog[open]');
  window.ondragover = event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    drop.hidden = !ready();
    event.dataTransfer.dropEffect = drop.hidden ? 'none' : 'copy';
  };
  window.ondragleave = event => {
    if (!event.relatedTarget) drop.hidden = true;
  };
  window.ondrop = event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    drop.hidden = true;
    if (!ready()) return;
    const files = event.dataTransfer.files;
    if (files.length === 1) compareFile(files[0]);
    else {
      alert.textContent = 'Déposez une seule copie à la fois.';
      alert.hidden = false;
    }
  };
}

async function serverCopy(format) {
  const result = await fetch('/api/export?format=' + format, { method: 'POST', headers: { 'X-PocketApp': 'export' } });
  if (!result.ok) throw new Error('Export impossible');
  return result.blob();
}

async function downloadFile(format, localExport) {
  busy(true);
  try {
    const blob = localExport ? localExport() : await serverCopy(format);
    const link = document.createElement('a');
    link.download = 'pocketapp.' + format;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    if (format === 'html') {
      window.removeEventListener('beforeunload', warn);
      notice.textContent = 'Export lancé. Vérifiez vos téléchargements avant de fermer cet onglet.';
    } else {
      const kind = format === 'sqlite' ? 'SQLite' : 'texte';
      notice.textContent = 'Export ' + kind + ' lancé. Pour rouvrir la liste dans un navigateur, exportez aussi la copie HTML.';
    }
  } catch {
    notice.textContent = 'Échec de l’export. Gardez cet onglet ouvert et réessayez.';
  } finally {
    busy(false);
  }
}

download.onclick = () => downloadFile('html', exportCopy);
$('#more').onclick = () => optionsDialog.showModal();
$('#close-options').onclick = () => optionsDialog.close();
$('#print').onclick = () => {
  optionsDialog.close();
  window.print();
};
$('#text').onclick = () => {
  optionsDialog.close();
  const lines = visibleTasks().map(({ title, done }) =>
    (done ? '- [x] ' : '- [ ] ') + title.replace(/[\r\n]+/g, ' ') + '\n');
  downloadFile('txt', () => new Blob(lines, { type: 'text/plain;charset=utf-8' }));
};
$('#backup').onclick = () => {
  optionsDialog.close();
  downloadFile('sqlite', exportDatabase);
};

try {
  await load();
  $('#add button').disabled = false;
  compare.hidden = !readCopy;
  download.hidden = false;
} catch {
  $('#empty').textContent = 'Impossible d’ouvrir la liste. Vérifiez le fichier ou le serveur.';
}
