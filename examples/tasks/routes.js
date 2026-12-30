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

export function routes(app, query) {
  trackCopies(query);

  app.get('/api/task-map', (req, res) => {
    // A surviving key without a task records a deletion without keeping the title.
    const rows = query(`SELECT uid, title, done FROM task_keys
      LEFT JOIN tasks USING (id) ORDER BY task_keys.id`);
    res.json(Object.fromEntries(rows.map(({ uid, title, done }) =>
      [uid, title === null ? null : { title, done: Boolean(done) }])));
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
    res.json(query('SELECT * FROM tasks ORDER BY id').map(task));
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
