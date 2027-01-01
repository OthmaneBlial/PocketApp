# One set of routes, two ways to run it

[CLI](cli.md) · [Add a route](porting.md) · [Tasks API](#tasks-api) · [Browser API](#browser-api)

The [Tasks example](../examples/tasks) keeps its SQL and route handlers in [routes.js](../examples/tasks/routes.js). On the server, Express receives HTTP requests and Node’s built-in SQLite driver queries a file. Inside the exported HTML, the [local router](../runtime/router.js) matches the same paths in memory. [sql.js](https://github.com/sql-js/sql.js) runs SQLite through WebAssembly.

![One routes.js module connects Express to node:sqlite and the local router to sql.js.](routes.svg)

## What goes into the file

The [packer](../src/pack.blood) reads five named inputs. You can keep other files in the project directory.

| Input | Purpose |
| --- | --- |
| [public/index.html](../examples/tasks/public/index.html) | Page with inline icons and illustrations |
| [public/app.css](../examples/tasks/public/app.css) | Styles to embed in the page |
| [public/client.js](../examples/tasks/public/client.js) | Browser UI and requests |
| [routes.js](../examples/tasks/routes.js) | Module exporting `routes(app, query)` |
| [seed.db](../examples/tasks/seed.db) | SQLite schema and initial data, replaceable with `--db` |

Keep the example’s exact `<!doctype html>`, `<head>`, stylesheet link and module script. The packer looks for one occurrence of each insertion point. Reserve the IDs `pocketapp-db` and `pocketapp-wasm`. Both JavaScript modules must be self-contained. The builder does not resolve imports or remote assets.

The [portable build](../src/runtime.blood) embeds the router, browser runtime, sql.js license, `sql-wasm-browser.js` and the gzip-compressed `sql-wasm-browser.wasm` engine. The browser needs JavaScript, WebAssembly and `DecompressionStream`. The database must fit in memory. See [file limits](cli.md#limits-and-builds).

The default pack skips `server.js`, environment files and the live database. Anyone with the export can read the included code and unencrypted data. Keep credentials and trusted authorization checks on a server.

## Supported Express subset

Register a single handler for each route with `app.get`, `app.post`, `app.patch` or `app.delete`. Keep Node imports in the server. Middleware chains, cookies, authentication and streaming are outside the local adapter.

- Use literal path segments and named parameters such as `/api/tasks/:id`. Read decoded strings from `req.params`.
- Use `req.query` for simple query strings. In `?tag=camp&tag=lake&q=caf%C3%A9+au+lait`, `tag` is `["camp", "lake"]` and `q` is `"café au lait"`. Brackets in keys stay literal. Both modes read up to 1,000 pairs.
- Use `req.body` for parsed JSON. Send a serialized object or array and set `Content-Type` to `application/json`.
- Run one prepared SQL statement per `query(sql, ...values)` call. Bind values with positional `?` placeholders. The result is an array of rows.
- Finish with `res.json(value)`, `res.status(code).json(value)` or `res.status(204).end()`.

The [inventory test](../tests/portable.test.js) shows how a different schema and a two-parameter route work on the same server and in the exported file.

## Browser API

Use the same client code in either mode. This example returns the four unfinished tasks in a fresh [demo](../demo.html).

```js
const { request = fetch } = window.pocketapp ?? {};
const response = await request('/api/tasks?done=false');
if (!response.ok) throw new Error('Unable to load tasks');
const remaining = await response.json();
console.log(remaining);
```

In the packed file, [the browser runtime](../runtime/browser.js) provides four functions on `window.pocketapp`.

- **`request(path, options)`** returns a promise for a standard `Response`. Pass a relative API path and optional `method`, `headers` and `body`.
- **`exportCopy()`** returns an HTML `Blob` with the current database in a clean copy of the page. Unsubmitted form fields stay out of the export.
- **`exportDatabase()`** returns a standalone SQLite `Blob`. Both export functions take a snapshot at the time of the call.
- **`await readCopy(file, path)`** runs a GET handler from the open app against a separate read-only database. It returns a `Response` and leaves the current connection untouched.

`readCopy` accepts a SQLite backup or reads a single database block from HTML as text. It compares schemas and runs a SQLite quick check. No code from the selected file runs. The input limits are 32 MiB for HTML and 16 MiB for the standalone or embedded database.

## Tasks API

Each task has a positive integer `id`, a trimmed `title` of 1–160 UTF-16 code units and a boolean `done`. Invalid input returns `400`. Missing tasks and unmatched routes under `/api` return `404`.

| Request | Successful result |
| --- | --- |
| `GET /api/tasks` | `200` with all tasks in ID order |
| `GET /api/tasks?done=false` | `200` with open tasks. Use `true` for completed tasks. |
| `GET /api/tasks/:id` | `200` with one task |
| `POST /api/tasks` | `201` with the task created from `{"title":"Pack a map"}` |
| `PATCH /api/tasks/:id` | `200` with the task after changing `title`, `done` or both |
| `DELETE /api/tasks/:id` | `204` with an empty body |
| `GET /api/task-map` | `200` with task keys mapped to `{title, done}` or `null` for a deletion |
| `POST /api/merge` | `200` with the number applied, or `409` for a stale review |

The [HTTP export endpoint](cli.md#export-without-stopping-the-server) belongs to the Express server. Use the export functions above when working offline.

### How two people can both add task 7

The example stores a separate key per task. Independent additions can have the same numeric ID and still have different keys. Deletion retains the key and discards the title. When opening an older database, the app recognizes the six shared seed IDs and assigns independent keys to later additions.

To mark a task complete, get its key and current state from `/api/task-map` and send a `changes` array to `/api/merge`. This example uses the first entry in a fresh demo.

```json
{
  "changes": [{
    "key": "00000000000000000000000000000001",
    "before": { "title": "Télécharger la carte des sentiers", "done": false },
    "after": { "title": "Télécharger la carte des sentiers", "done": true }
  }]
}
```

Each key has 32 lowercase hexadecimal characters. Omit `before` for a new key, use `null` to restore a deletion or supply the reviewed state to edit a task. Set `after` to the desired state or `null` to delete an existing task. The whole batch runs in one transaction. Duplicate keys, invalid entries and stale reviews leave the data unchanged.
