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

function checkDatabase(db) {
  if (db.exec('PRAGMA quick_check(1)')[0].values[0][0] !== 'ok') {
    throw new Error('Invalid SQLite snapshot');
  }
}

function schema(db) {
  return JSON.stringify(db.exec('SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name'));
}

const settings = 'PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON';

async function openFile(routes) {
  // Keep the unrendered document so edits and form fields never become HTML.
  const template = document.documentElement.cloneNode(true);
  const snapshot = template.querySelector('#pocketapp-db');
  const wasm = decode(template.querySelector('#pocketapp-wasm').textContent);
  const stream = new Blob([wasm]).stream().pipeThrough(new DecompressionStream('gzip'));
  const wasmBinary = new Uint8Array(await new Response(stream).arrayBuffer());
  const SQL = await initSqlJs({ wasmBinary });
  const db = new SQL.Database(decode(snapshot.textContent));
  db.run(settings);
  checkDatabase(db);

  async function readSnapshot(file) {
    const limit = 16 * 1024 * 1024;
    if (/\.(sqlite3?|db)$/i.test(file.name) || file.type === 'application/vnd.sqlite3') {
      if (file.size > limit) throw new RangeError('Database too large');
      return new Uint8Array(await file.arrayBuffer());
    }
    if (file.size > 32 * 1024 * 1024) throw new RangeError('Copy too large');
    // Read only the inert database block. Never parse the other document as HTML.
    const tag = snapshot.cloneNode().outerHTML.split('>')[0] + '>';
    const parts = (await file.text()).split(tag, 3);
    const encoded = parts[1]?.split('<', 1)[0];
    if (parts.length !== 2 || !encoded || !parts[1].startsWith('<\/script>', encoded.length)) {
      throw new Error('Expected one database block');
    }
    const bytes = decode(encoded);
    if (bytes.length > limit) throw new RangeError('Database too large');
    if (encode(bytes) !== encoded) throw new Error('Invalid data');
    return bytes;
  }

  async function readCopy(file, path) {
    const bytes = await readSnapshot(file);
    if (bytes.length < 512 || new TextDecoder().decode(bytes.subarray(0, 16)) !== 'SQLite format 3\0') {
      throw new Error('Invalid SQLite header');
    }
    const other = new SQL.Database(bytes);
    try {
      other.run('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON');
      if (schema(other) !== schema(db)) throw new Error('Different schema');
      checkDatabase(other);
      return await createRequest(routes, other)(path);
    } finally {
      other.close();
    }
  }

  function databaseBytes() {
    const bytes = db.export();
    // sql.js reopens the database on export and resets connection pragmas.
    db.run(settings);
    return bytes;
  }

  function exportDatabase() {
    return new Blob([databaseBytes()], { type: 'application/vnd.sqlite3' });
  }

  function exportCopy() {
    snapshot.textContent = encode(databaseBytes());
    return new Blob(['<!doctype html>\n', template.outerHTML], { type: 'text/html;charset=utf-8' });
  }

  return { request: createRequest(routes, db), exportCopy, exportDatabase, readCopy };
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
