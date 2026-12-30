# PocketApp

Send a full-stack app as a single HTML file. Open it offline, edit the data, and send it back.

1. Open [demo.html](demo.html) on GitHub and click **Download raw file**.
2. Disconnect from the network and double-click the downloaded HTML file.
3. Type a task and click **Ajouter**. Edit it with the pencil, then click
   **Exporter ma copie**. Open the downloaded `pocketapp.html` to keep editing.

The recipient only needs a modern browser. Changes stay in the tab until
you export. Each download is a complete new copy with its own SQLite database.

## Pack the example

From the repository root with [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27)
and Node.js 24.2+ installed, run

```sh
npm ci
blood build --frozen --release
./pocketapp pack examples/tasks -o demo.html
```

The [Blood packer](src/pack.blood) reads five files in the app directory.
It inlines `public/app.css` into `public/index.html`, embeds `routes.js` and
`public/client.js` as JavaScript modules, and includes the bytes of `seed.db`.
It also bundles the files in [runtime](runtime) and sql.js's inline WebAssembly
build and license from `node_modules`. The server and its working database
stay out of the HTML. Only pack trusted code and data you intend to share.

## Run the tasks app

Use Node.js 24.2+ and npm from the repository root.

```sh
npm ci
npx playwright install chromium
npm test
npm start
```

Open [the task list](http://127.0.0.1:3000/) or [its JSON API](http://127.0.0.1:3000/api/tasks).
Express runs the
[task handlers](examples/tasks/routes.js) against a local SQLite file.
On the first run the server copies six fictional tasks from `seed.db` into
`examples/tasks/tasks.sqlite`. Later runs keep your changes.

## Portable routes

The [local adapter](runtime/router.js) calls the same `routes(app, query)`
function as Express. It registers one handler per `app.get`, `app.post`,
`app.patch` or `app.delete` call. Paths use literal segments and named
parameters like `:id`. Handlers read `req.params` and `req.body` (JSON)
and answer with `res.status(code).json(value)`, `res.json(value)` or
`res.status(204).end()`. `query(sql, ...values)` runs one prepared SQLite
statement with positional parameters and returns an array of rows.

Middleware, Node-only APIs and a general-purpose Express server are outside
the browser adapter. `npm test` runs the same [request scenarios](tests/contract.js)
on Express and on the adapter with SQLite compiled to WebAssembly.
