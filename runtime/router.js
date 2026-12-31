function segments(path) {
  return path.split('?', 1)[0].replace(/\/$/, '').split('/');
}

function match(pattern, path) {
  if (pattern.length !== path.length) return;
  const params = Object.create(null);
  for (const [i, part] of pattern.entries()) {
    if (part.startsWith(':')) {
      if (!path[i]) return;
      params[part.slice(1)] = decodeURIComponent(path[i]);
    } else if (part.toLowerCase() !== path[i].toLowerCase()) return;
  }
  return params;
}

function readQuery(url) {
  const query = Object.create(null);
  const start = url.indexOf('?');
  if (start === -1) return query;
  // Match Express's simple parser, including its limit on query pairs.
  const search = url.slice(start).split('&', 1000).join('&');
  for (const [name, value] of new URLSearchParams(search)) {
    const previous = query[name];
    if (previous === undefined) query[name] = value;
    else if (Array.isArray(previous)) previous.push(value);
    else query[name] = [previous, value];
  }
  return query;
}

function readBody({ body, headers }) {
  const type = new Headers(headers).get('Content-Type')?.split(';')[0].trim();
  if (!body || type?.toLowerCase() !== 'application/json') return;
  const value = JSON.parse(body);
  if (!value || typeof value !== 'object') throw new SyntaxError('Expected JSON object or array');
  return value;
}

export function createRequest(routes, db) {
  const app = {};
  const table = [];
  for (const method of ['get', 'post', 'patch', 'delete']) {
    app[method] = (path, handler) => table.push({ method, pattern: segments(path), handler });
  }
  routes(app, (sql, ...values) => {
    const statement = db.prepare(sql);
    try {
      statement.bind(values);
      const rows = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally {
      statement.free();
    }
  });

  return async function request(url, options = {}) {
    url = url.split('#', 1)[0];
    const path = segments(url);
    const method = (options.method ?? 'GET').toLowerCase();
    for (const route of table) {
      if (route.method !== method) continue;
      let params, body;
      try {
        params = match(route.pattern, path);
        if (!params) continue;
        body = readBody(options);
      } catch {
        return Response.json({ error: 'Bad request' }, { status: 400 });
      }
      let status = 200;
      let response;
      await route.handler({ params, body, query: readQuery(url) }, {
        status(code) { status = code; return this; },
        json(data) { response = Response.json(data, { status }); return this; },
        end() { response = new Response(null, { status }); return this; }
      });
      if (!response) throw new Error('Handler did not call res.json() or res.end()');
      return response;
    }
    return Response.json({ error: 'Route not found' }, { status: 404 });
  };
}
