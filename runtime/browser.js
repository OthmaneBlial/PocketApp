function encode(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function openFile(routes) {
  // Keep the unrendered document so edits and form fields never become HTML.
  const template = document.documentElement.cloneNode(true);
  const snapshot = template.querySelector('#pocketapp-db');
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(snapshot.textContent)
    : Uint8Array.from(atob(snapshot.textContent), char => char.charCodeAt(0));
  const SQL = await initSqlJs();
  const db = new SQL.Database(bytes);
  if (db.exec('PRAGMA quick_check')[0].values[0][0] !== 'ok') {
    throw new Error('Invalid SQLite snapshot');
  }
  db.run('PRAGMA secure_delete = ON');

  function exportCopy() {
    snapshot.textContent = encode(db.export());
    // sql.js reopens the database on export and resets connection pragmas.
    db.run('PRAGMA secure_delete = ON');
    const blob = new Blob(['<!doctype html>\n', template.outerHTML], { type: 'text/html;charset=utf-8' });
    const link = document.createElement('a');
    link.download = 'pocketapp.html';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  return { request: createRequest(routes, db), exportCopy };
}

async function start(routesUrl, clientUrl) {
  try {
    const { routes } = await import(routesUrl);
    window.pocketapp = await openFile(routes);
    await import(clientUrl);
  } catch (error) {
    console.warn('PocketApp', error);
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = document.body.dataset.openError || 'PocketApp could not open this file.';
    document.body.replaceChildren(message);
  }
}
