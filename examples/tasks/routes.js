function validTitle(title) {
  return typeof title === 'string' && title.trim().length > 0 &&
    title.trim().length <= 160 && !title.includes('\0') && title.isWellFormed();
}

function task(row) {
  return { ...row, done: Boolean(row.done) };
}

function transaction(query, work) {
  query('BEGIN IMMEDIATE');
  try {
    const result = work();
    query('COMMIT');
    return result;
  } catch (error) {
    query('ROLLBACK');
    throw error;
  }
}

function trackCopies(query) {
  if (query("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'task_keys'").length) return;
  transaction(query, () => {
    query(`CREATE TABLE task_keys (
      id INTEGER PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16))))
    ) STRICT`);
    // Older copies share just the six original IDs. New rows get independent keys.
    query(`INSERT INTO task_keys (id, uid)
      SELECT id, CASE WHEN id BETWEEN 1 AND 6 THEN printf('%032x', id)
        ELSE lower(hex(randomblob(16))) END FROM tasks`);
    query(`CREATE TRIGGER track_task AFTER INSERT ON tasks BEGIN
      INSERT INTO task_keys (id) VALUES (NEW.id) ON CONFLICT(id) DO NOTHING;
    END`);
  });
}

function keyedRows(query) {
  // A surviving key without a task records a deletion without keeping the title.
  return query(`SELECT uid, task_keys.id, title, done FROM task_keys
    LEFT JOIN tasks USING (id) ORDER BY task_keys.id`);
}

function state(row) {
  if (!row) return undefined;
  return row.title === null ? null : { title: row.title, done: Boolean(row.done) };
}

function validState(value) {
  return value === null || (validTitle(value?.title) && value.title === value.title.trim() &&
    typeof value.done === 'boolean');
}

function validChange(change) {
  return typeof change?.key === 'string' && /^[0-9a-f]{32}$/.test(change.key) &&
    (change.before === undefined || validState(change.before)) && validState(change.after) &&
    (change.after !== null || change.before != null);
}

function applyChanges(query, changes) {
  const rows = new Map(keyedRows(query).map(row => [row.uid, row]));
  for (const { key, before } of changes) {
    const current = state(rows.get(key));
    if (current === before) continue;
    if (!current || !before || current.title !== before.title || current.done !== before.done) return false;
  }
  for (const { key, after } of changes) {
    const id = rows.get(key)?.id;
    if (after === null) {
      query('DELETE FROM tasks WHERE id = ?', id);
    } else {
      const [saved] = query(`INSERT INTO tasks (id, title, done) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title = excluded.title, done = excluded.done RETURNING id`,
        id ?? null, after.title, Number(after.done));
      if (!id) query('UPDATE task_keys SET uid = ? WHERE id = ?', key, saved.id);
    }
  }
  return true;
}

export function routes(app, query) {
  query('SELECT id, title, done FROM tasks LIMIT 0');
  trackCopies(query);

  app.get('/api/task-map', (req, res) => {
    res.json(Object.fromEntries(keyedRows(query).map(row => [row.uid, state(row)])));
  });

  app.post('/api/merge', (req, res) => {
    const changes = req.body?.changes;
    if (!Array.isArray(changes) || !changes.length || !changes.every(validChange) ||
        new Set(changes.map(item => item.key)).size !== changes.length) {
      return res.status(400).json({ error: 'Invalid changes' });
    }
    if (!transaction(query, () => applyChanges(query, changes))) {
      return res.status(409).json({ error: 'Tasks changed since review' });
    }
    res.json({ applied: changes.length });
  });

  function byId(handler) {
    return (req, res) => {
      const { id } = req.params;
      if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        return res.status(400).json({ error: 'Invalid task ID' });
      }
      const [row] = query('SELECT * FROM tasks WHERE id = ?', Number(id));
      if (!row) return res.status(404).json({ error: 'Task not found' });
      handler(row, req.body, res);
    };
  }

  app.get('/api/tasks', (req, res) => {
    const { done } = req.query;
    if (done === undefined) return res.json(query('SELECT * FROM tasks ORDER BY id').map(task));
    if (done !== 'true' && done !== 'false') {
      return res.status(400).json({ error: 'Invalid completion filter' });
    }
    res.json(query('SELECT * FROM tasks WHERE done = ? ORDER BY id', Number(done === 'true')).map(task));
  });

  app.get('/api/tasks/:id', byId((row, body, res) => res.json(task(row))));

  app.post('/api/tasks', (req, res) => {
    if (!validTitle(req.body?.title)) {
      return res.status(400).json({ error: 'Invalid title' });
    }
    const [row] = query('INSERT INTO tasks (title) VALUES (?) RETURNING *', req.body.title.trim());
    res.status(201).json(task(row));
  });

  app.patch('/api/tasks/:id', byId((row, body, res) => {
    const { title, done } = body ?? {};
    if ((title === undefined && done === undefined) ||
        (title !== undefined && !validTitle(title)) ||
        (done !== undefined && typeof done !== 'boolean')) {
      return res.status(400).json({ error: 'Invalid update' });
    }
    const [updated] = query('UPDATE tasks SET title = ?, done = ? WHERE id = ? RETURNING *',
      title?.trim() ?? row.title, Number(done ?? row.done), row.id);
    res.json(task(updated));
  }));

  app.delete('/api/tasks/:id', byId((row, body, res) => {
    query('DELETE FROM tasks WHERE id = ?', row.id);
    res.status(204).end();
  }));
}
