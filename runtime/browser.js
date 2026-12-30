function encode(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function decode(text) {
  return Uint8Array.fromBase64
    ? Uint8Array.fromBase64(text)
    : Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

async function openFile(routes) {
  // Keep the unrendered document so edits and form fields never become HTML.
  const template = document.documentElement.cloneNode(true);
  const snapshot = template.querySelector('#pocketapp-db');
  const wasm = decode(template.querySelector('#pocketapp-wasm').textContent);
  const stream = new Blob([wasm]).stream().pipeThrough(new DecompressionStream('gzip'));
  const wasmBinary = new Uint8Array(await new Response(stream).arrayBuffer());
  const SQL = await initSqlJs({ wasmBinary });
  const db = new SQL.Database(decode(snapshot.textContent));
  if (db.exec('PRAGMA quick_check')[0].values[0][0] !== 'ok') {
    throw new Error('Invalid SQLite snapshot');
  }
  db.run('PRAGMA secure_delete = ON');

  function exportCopy() {
    snapshot.textContent = encode(db.export());
    // sql.js reopens the database on export and resets connection pragmas.
    db.run('PRAGMA secure_delete = ON');
    return new Blob(['<!doctype html>\n', template.outerHTML], { type: 'text/html;charset=utf-8' });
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
