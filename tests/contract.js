import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

export function rows(filename) {
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    return db.prepare('SELECT * FROM tasks ORDER BY id').all()
      .map(({ id, title, done }) => ({ id, title, done: Boolean(done) }));
  } finally {
    db.close();
  }
}

export const seed = new URL('../examples/tasks/seed.db', import.meta.url);

export async function exercise(send, readRows) {
  const tasks = rows(seed);
  assert.equal(tasks.length, 6);
  const title = "L'eau 🏔 </script><script>window.injected=true</script>";
  const added = { id: 7, title, done: false };
  const missing = { error: 'Task not found' };

  async function taskMap() {
    const { status, body } = await send('/api/task-map');
    assert.equal(status, 200);
    assert.deepEqual(Object.values(body).filter(Boolean), tasks.map(({ title, done }) => ({ title, done })));
    return body;
  }

  async function check(method, path, status, expected, body) {
    const options = { method };
    if (body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const result = await send('/api/tasks' + path, options);
    assert.deepEqual(result, { status, body: expected }, method + ' ' + path);
    assert.deepEqual(await readRows(method, status), tasks, 'SQLite after ' + method + ' ' + path);
  }

  const initial = await taskMap();
  assert.equal(Object.keys(initial).length, 6);
  await check('GET', '', 200, tasks);
  await check('GET', '/%31', 200, tasks[0]);
  await check('GET', '/42', 404, missing);
  await check('GET', '/1/extra', 404, { error: 'Route not found' });
  await check('DELETE', '/1%20OR%201', 400, { error: 'Invalid task ID' });
  await check('POST', '', 400, { error: 'Bad request' }, '{');
  for (const value of ['   ', 123, 'a'.repeat(161), 'no\0null', '\ud800']) {
    await check('POST', '', 400, { error: 'Invalid title' }, { title: value });
  }
  tasks.push(added);
  await check('POST', '', 201, added, { title: '  ' + title + '  ' });
  const keys = Object.keys(await taskMap());
  assert.deepEqual(keys.slice(0, 6), Object.keys(initial));
  assert.match(keys[6], /^[0-9a-f]{32}$/);
  await check('GET', '/7', 200, added);
  for (const patch of [{}, { done: 1 }, { title: '  ', done: true }]) {
    await check('PATCH', '/7', 400, { error: 'Invalid update' }, patch);
  }
  await check('PATCH', '/42', 404, missing, { done: true });
  added.done = true;
  await check('PATCH', '/7', 200, added, { done: true });
  added.title = 'Réserver le refuge';
  await check('PATCH', '/7', 200, added, { title: added.title });
  Object.assign(added, { title: 'Départ à 7 h', done: false });
  await check('PATCH', '/7', 200, added, { title: added.title, done: false });
  tasks.splice(1, 1);
  await check('DELETE', '/2', 204, null);
  await check('DELETE', '/2', 404, missing);
  await check('GET', '', 200, tasks);
  const current = await taskMap();
  assert.deepEqual(Object.keys(current), keys);
  assert.equal(current[keys[1]], null);
  assert.deepEqual(current[keys[6]], { title: added.title, done: false });
  return tasks;
}
