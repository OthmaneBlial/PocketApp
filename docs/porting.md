# Add a route once and run it in both modes

This walkthrough puts the next unfinished task in the browser tab title. You write the query once, then try it on Express and in a downloaded file.

## Start with a separate copy

[Build the CLI](../README.md#pack-the-example) first. From the repository root, use a fresh directory so the sample and any live database stay untouched.

```sh
mkdir examples/trip &&
mkdir examples/trip/public &&
cp examples/tasks/seed.db examples/tasks/routes.js examples/tasks/server.js examples/trip/ &&
cp examples/tasks/public/index.html examples/tasks/public/app.css examples/tasks/public/client.js examples/trip/public/
```

## Write the handler

In `examples/trip/routes.js`, add this handler inside `routes(app, query)`, after `trackCopies(query)`.

```js
app.get('/api/next', (req, res) => {
  const [next] = query('SELECT title FROM tasks WHERE done = ? ORDER BY id LIMIT 1', 0);
  if (!next) return res.status(204).end();
  res.json(next);
});
```

Keep Node imports in `server.js`. Express passes in a query function backed by Node’s SQLite driver. The file supplies the same interface backed by SQLite compiled to WebAssembly.

## Call it from the page

In `examples/trip/public/client.js`, put these lines just after `render(await response.json());` inside `load()`.

```js
const next = await request('/api/next');
if (next.ok) {
  document.title = next.status === 204 ? 'Tout est prêt' : (await next.json()).title;
}
```

The example already chooses the transport with `const { request = fetch } = window.pocketapp ?? {}`. A relative API path reaches Express over HTTP or the local handler in memory.

## Check the handoff

```sh
./pocketapp pack examples/trip -o trip.html
node examples/trip/server.js
```

1. Open [the server](http://127.0.0.1:3000/) and [the new route](http://127.0.0.1:3000/api/next). The first task is **Télécharger la carte des sentiers**.
2. Check that task on the server. The tab title changes to **Préparer le pique-nique**. Click **Exporter ma copie** and stop the server.
3. Disconnect and open the download. The second title should still be there. Check the remaining tasks and the tab should say **Tout est prêt**. Export and reopen to verify.
4. Open `trip.html`. It still starts with the first task because the CLI packed `seed.db` before your server edits.

## Use your own schema

Replace the seed, handlers and UI together. Keep the [five input files](../README.md#what-goes-into-the-file) and use only the [supported Express features](../README.md#supported-express-subset). An app that needs a private API key or a trusted authorization check must keep that operation on a server. Recipients can inspect the code and data in an offline file.

The example server locates the CLI two directories above itself and packs the directory containing `server.js`. For an app elsewhere, set `POCKETAPP_CLI` to the executable path when starting the server. Relative paths resolve from your working directory. For example, from the PocketApp repository root run `POCKETAPP_CLI="$PWD/pocketapp" node /path/to/trip/server.js`.

The [inventory test](../tests/portable.test.js) replaces the checklist with a different SQLite schema and a two-parameter route. It opens both the server export and the browser export offline.
