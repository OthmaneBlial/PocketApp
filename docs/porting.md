# Add a route once and run it in both modes

This walkthrough puts the next unfinished task in the browser tab title. You write the query once, then try it on Express and in a downloaded file.

## Start with a separate copy

[Build the CLI](../README.md#pack-the-example) first. From the repository root, create a working copy of the Tasks example.

```sh
./pocketapp init examples/trip
./pocketapp check examples/trip
```

`init` needs a new directory inside an existing parent. It writes the five packer inputs and `server.js` from the build. It never copies your live database. Rebuild the CLI to pick up changes to the starter.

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

The [inventory test](../tests/portable.test.js) replaces the checklist with a different SQLite schema and a two-parameter route. It opens both the server export and the browser export offline.

## Run a starter outside the repository

The standalone CLI can pack an app anywhere. To run the optional server, install Express in the new app so Node can find it. From the repository root, choose an unused directory next to the checkout.

```sh
./pocketapp init ../lake-trip
```

Once `init` succeeds, set up the server and point it to your CLI.

```sh
npm --prefix ../lake-trip install express@5.3.0
npm --prefix ../lake-trip pkg set type=module
POCKETAPP_CLI="$PWD/pocketapp" node ../lake-trip/server.js
```

Open [the checklist](http://127.0.0.1:3000/) and click **Exporter ma copie**. The server packs the directory containing `server.js`. By default it looks for the CLI two directories above that file. A relative `POCKETAPP_CLI` path resolves from the directory where you start Node.
