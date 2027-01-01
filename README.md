# [![PocketApp · One file. Fully offline. Download the 42-second video.](docs/banner.png)](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4)

[**Try it**](#try-it-in-a-minute) · [Walkthrough](docs/walkthrough.md) · [Build](#pack-the-example) · [API](#supported-express-subset)

**PocketApp** packs a small Express app and its SQLite database into one HTML file. The recipient can open it in a browser, edit the data offline and send back a new copy.

## Try it in a minute

1. On [demo.html](demo.html), choose **Download raw file**. Open the saved file in your browser with the network disconnected.
2. Type `Pack binoculars` in **Nouvelle tâche**, click **Ajouter** and check it off. You should see **3 sur 7 terminées**.
3. Click **Exporter ma copie**. Open the downloaded `pocketapp.html` and look for the checked task. Reopen the original to see the six tasks you started with.

> **Export before you close or reload.** Offline changes live in the tab until you save a new copy. Each download is independent.

## Bring two offline copies together

Drag another copy onto your open checklist or choose **Comparer**. Accept just the changes you want with **Appliquer**, then export again. You can also compare a SQLite backup.

<p align="center">
  <a href="docs/walkthrough.md">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/tasks.png">
      <img width="468" src="docs/roundtrip.gif" alt="Follow the binoculars from Express to an offline tab, then review the change in the original file.">
    </picture>
  </a>
</p>

[Checklist guide](docs/checklist.md) · [Review screen](docs/compare.png) · [Video transcript](docs/walkthrough.md) · [Captions](docs/pocketapp.en.srt)

## Pack the example

Install [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27) and Node.js 24.2+ with npm. From the repository root, build the CLI and create a fresh starter.

```sh
npm ci
npm run build
./pocketapp init weekend
./pocketapp check weekend
./pocketapp pack weekend -o weekend.html
```

Open `weekend.html` in your browser. The starter lives in `weekend/`. Edit a file there and run the last command again. The native [Blood CLI](src/main.blood) includes the starter and browser runtime, so you can also take the executable to another directory.

[Add a route in both modes](docs/porting.md) · [CLI reference](docs/cli.md)

## Get the database back

Use a downloaded copy as input. The [extractor](src/snapshot.blood) reads the SQLite bytes without running the received scripts. Choose new output names.

```sh
./pocketapp inspect pocketapp.html
./pocketapp unpack pocketapp.html -o returned.sqlite
./pocketapp pack weekend --db returned.sqlite -o updated.html
```

## Run the same app on Express

Run `npm start` for the bundled example and open [the checklist](http://127.0.0.1:3000/). Click **Exporter ma copie** to take it offline. You can stop the server when the download finishes. To edit a trusted returned database instead, [start Express with that file](docs/cli.md#continue-on-express).

## What goes into the file

PocketApp packs apps that follow [the example layout](examples/tasks). It reads these five application files by name.

| File | Role |
| --- | --- |
| [public/index.html](examples/tasks/public/index.html) | The page, including inline icons and illustration |
| [public/app.css](examples/tasks/public/app.css) | Styles inlined by the builder |
| [public/client.js](examples/tasks/public/client.js) | Browser UI using `window.pocketapp.request` in the file and `fetch` on the server |
| [routes.js](examples/tasks/routes.js) | A browser-compatible module exporting `routes(app, query)` |
| [seed.db](examples/tasks/seed.db) | Default SQLite 3 file, including schema and data. `--db` accepts a SQLite file or the database from a PocketApp `.html` file. |

The portable CLI embeds `runtime/router.js`, `runtime/browser.js`, `node_modules/sql.js/LICENSE`, and the `sql-wasm-browser.js` and `sql-wasm-browser.wasm` files from `node_modules/sql.js/dist/` at build time. Blood compresses WebAssembly with gzip. Opening the HTML requires JavaScript, WebAssembly and `DecompressionStream` so the browser can decompress the engine in memory. The default build skips the live server database, `server.js`, environment files, and all other application files.

To adapt another small app, keep the exact `<!doctype html>`, `<head>`, stylesheet link and module script from the example. Reserve the IDs `pocketapp-db` and `pocketapp-wasm` for the runtime. Keep the two JavaScript modules self-contained. The builder does not resolve imports or remote assets. Use regular files up to 16 MiB each and a closed SQLite snapshot without a pending journal or WAL. The whole database fits in browser memory for this example.

[Add a route to both modes](docs/porting.md) in a separate copy of the demo. The [inventory test](tests/portable.test.js) goes further and reuses the Express server with a different schema, two route parameters and its own interface. It checks which files travel and reopens both the server and browser exports offline.

**Share carefully.** The HTML contains executable code and the entire unencrypted SQLite file. Anyone with a copy can read both. Only open trusted files and use a database prepared for sharing.

## Supported Express subset

Register one handler per route with `app.get`, `app.post`, `app.patch` or `app.delete`. Paths contain literal segments and named parameters such as `:id`. Handlers read decoded strings from `req.params` and parsed JSON from `req.body`. They finish with `res.json(value)`, `res.status(code).json(value)` or `res.status(204).end()`.

`req.query` uses simple query strings. In `/api/items?tag=camp&tag=lake&q=caf%C3%A9+au+lait`, `tag` is `["camp", "lake"]` and `q` is `"café au lait"`. Keys with brackets stay literal. Both modes read up to 1,000 pairs.

The injected `query(sql, ...values)` runs one prepared statement with positional `?` bindings and returns an array of rows. The client calls `request(path, options)` with a relative API path and receives a standard `Response`. For writes, pass a JSON string as `body` and set `Content-Type` to `application/json`.

In the packed file, `window.pocketapp.exportCopy()` returns an HTML Blob. `window.pocketapp.exportDatabase()` returns a standalone SQLite Blob with the current edits. Both take a snapshot at the time of the call.

`await window.pocketapp.readCopy(file, path)` runs a GET handler from the open app against a separate, read-only SQLite connection. It accepts a SQLite backup or reads a single database block from HTML as text, compares the schema with the open app and runs a quick check. No code from the selected file runs. The limits are 32 MiB for the selected HTML and 16 MiB for a standalone or embedded database.

| Request | JSON body | Success |
| --- | --- | --- |
| `GET /api/tasks` | — | `200` with all tasks in ID order |
| `GET /api/tasks?done=false` | — | `200` with unfinished tasks in ID order. Use `done=true` for completed tasks. |
| `GET /api/tasks/:id` | — | `200` with one task |
| `POST /api/tasks` | `{"title":"Pack a map"}` | `201` with the created task |
| `PATCH /api/tasks/:id` | `{"title":"Pack two maps","done":true}` (either field or both) | `200` with the updated task |
| `DELETE /api/tasks/:id` | — | `204` with an empty body |
| `GET /api/task-map` | — | `200` with a map of stable task keys to `{title, done}` or `null` for a deletion |
| `POST /api/merge` | `{"changes":[{"key":"…","before":…,"after":…}]}` | `200` with the count applied, or `409` if a reviewed task changed |

Tasks have a positive integer `id`, a trimmed `title` of 1–160 UTF-16 code units and a boolean `done`. Invalid input returns `400`. Missing tasks and unmatched API routes return `404`. Middleware chains, cookies, authentication, streaming and Node-only code are outside this adapter.

The Tasks example records a separate key per task in SQLite. Two people can both create task `7` offline and their additions have different keys. Deleting a task keeps its key and discards the title. On first opening an older database, the app recognizes the six shared seed IDs and assigns independent keys to later additions.

Each merge entry has a 32-character lowercase hex key. Use the reviewed `{title, done}` as `before`, omit it for a new key, or use `null` to restore a deleted task. Set `after` to the desired task or `null` to delete it. The entire batch runs in one transaction. Duplicate keys, invalid entries and stale reviews leave the data unchanged.

## Verify the round trip

[![Verify](https://github.com/OthmaneBlial/PocketApp/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/OthmaneBlial/PocketApp/actions/workflows/verify.yml)

After `npm ci`, run

```sh
blood check --frozen
blood lint --frozen
blood test --frozen --release
npx playwright install chromium
npm test
```

The [shared scenarios](tests/contract.js) compare status codes, JSON and database state on Express, the local adapter and the packed page. Tests read SQLite snapshots with the native driver and run `PRAGMA integrity_check`. The [browser tests](tests/offline.test.js) open `file://` in fresh offline profiles, check for external requests and reopen two generations of downloads. They also block browser storage, export two versions from one tab and verify that reloading the original restores its own data.

[CI](.github/workflows/verify.yml) also rebuilds `demo.html` byte for byte and passes the actual downloads between three machines. Chromium on Linux exports a modified copy. Firefox on Windows edits that file and exports it again. WebKit on macOS opens the Windows download, makes a third edit, exports and reopens it. All three also [test reconciling independent copies](tests/compare.test.js).
