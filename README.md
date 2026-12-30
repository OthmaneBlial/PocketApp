# PocketApp

Send a full-stack app as a single HTML file. Open it offline, edit the data, and send it back.

PocketApp is a [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27)
CLI for portable Express and SQLite apps. Packaging is still in development.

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

## Build the CLI

```sh
blood build --frozen --release
./pocketapp --help
```
