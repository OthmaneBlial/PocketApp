# [![PocketApp · One file. Fully offline. Download the 42-second video.](docs/banner.png)](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4)

[**Try it**](#try-it-in-a-minute) · [Walkthrough](docs/walkthrough.md) · [Build](#pack-the-example) · [API](#supported-express-subset)

**PocketApp** packs a small Express app and its SQLite database into one HTML file. The recipient can open it in a browser, edit the data offline and send back a new copy.

## Try it in a minute

1. Open [demo.html](demo.html) on GitHub and click **Download raw file** (the down arrow).
2. Disconnect from the network and double-click the file to open the travel checklist.
3. Enter a task and click **Ajouter**. Rename it with the pencil, check it off, or delete another task with the bin.
4. Click **Exporter ma copie** and check your downloads for `pocketapp.html`. Open that file on another computer. You can edit the list and export it again.

**Export before you close or reload.** Edits live in the tab until you download a copy. The original file stays unchanged. Each copy is independent.

Use **À faire** to work through the remaining tasks, **Terminées** to review finished ones and **Toutes** to see everything. The magnifying glass searches the current selection. Try `meteo` to find **Vérifier la météo**. Escape closes search. Progress and HTML exports always include the whole list.

Share only the visible tasks with **… → Télécharger la sélection**. The UTF-8 file `pocketapp.txt` uses Markdown checkboxes and omits the database, task IDs and drafts. For paper, choose **… → Imprimer la sélection**.

Paste multiple lines into **Nouvelle tâche** or choose **… → Ajouter plusieurs tâches**. Review up to 100 tasks before saving them in one transaction. Plain text, bullets and Markdown checkboxes work together. Blank lines are ignored, `- [x]` marks a task complete and an invalid line stops the whole batch. Your single-task draft stays in place.

<a href="https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/tasks.png">
    <img width="536" src="docs/roundtrip.gif" alt="Add Pack binoculars in Express, check it off offline and apply the change to the original. Download the narrated video.">
  </picture>
</a>

[Download the 42-second video](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4) · [English captions](docs/pocketapp.en.srt)

## Bring two offline copies together

Open the same file twice, add a different task in each tab and export one tab. Drag the downloaded HTML onto the other tab, or use **Comparer** (the two arrows on small screens). [Review the differences](docs/compare.png) and click **Appliquer**, then **Exporter ma copie**.

You can also compare a SQLite backup (`.sqlite`, `.sqlite3` or `.db`) from **… → Télécharger la base SQLite**. Use a standalone snapshot. A browser file picker cannot check for a live database’s pending journal or WAL.

Only new tasks start checked. You can take a new title and keep your own completion status, skip a deletion or restore a task. Tasks unique to the open file stay put. Canceling leaves the list untouched. Each merge runs locally and selecting the same file again won't duplicate a task.

## Pack the example

Install [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27) and Node.js 24.2+ with npm. From the repository root, run

```sh
npm ci
npm run build
./pocketapp check examples/tasks
./pocketapp pack examples/tasks -o demo.html
```

`check` assembles the document in memory and prints its exact byte size without writing a file. Add `--db returned.sqlite` or `--db pocketapp.html` to check a different snapshot. It validates the packer inputs. Open the built file in a browser to test the JavaScript and SQL.

[The CLI](src/main.blood) and [the document builder](src/pack.blood) are written in Blood. The build [embeds the browser runtime and SQLite](src/runtime.blood) in a single native executable. Move `pocketapp` onto your PATH and run `pocketapp pack path/to/app -o demo.html` from any directory. Once built, packing and unpacking require neither Node.js nor the Blood compiler.

The builder encodes the application modules and SQLite bytes and writes the HTML atomically. Only a **seed build** can replace another seed build. Use a new output name with `--db` and `unpack`. If two processes try to write snapshots to the same path, only one can succeed.

For development, `blood build --frozen --release` produces a CLI that reads the runtime files from the repository root on every pack.

## Get the database back

Choose **… → Télécharger la base SQLite** in either the offline checklist or the Express app. It downloads `pocketapp.sqlite` with the full list, including any tasks hidden by a filter. Use **Exporter ma copie** if you also want the interface for a browser.

Run `./pocketapp inspect pocketapp.html` to see the database size and SQLite header metadata without opening the page or extracting a file. It also accepts a closed SQLite file such as `examples/tasks/seed.db`. The output is one JSON object with `bytes`, `pageSize`, `pageCount`, `userVersion` and `applicationId`. Inspection checks the header and page layout only. Use SQLite’s `PRAGMA integrity_check` for a full database check.

To upgrade an old copy to your current code, use the HTML as the database input. Only its SQLite bytes travel into the new build. This command never runs the received scripts.

```sh
./pocketapp pack examples/tasks --db pocketapp.html -o updated.html
```

Extract the SQLite file from a downloaded copy without running any of the HTML or JavaScript.

```sh
./pocketapp unpack pocketapp.html -o returned.sqlite
```

[The extractor](src/snapshot.blood) reads a single database block, checks the base64 and [SQLite header and page layout](https://www.sqlite.org/fileformat2.html), and writes the original bytes. Use a new `.sqlite` or `.db` path. Input HTML is limited to 128 MiB. Treat returned databases as untrusted data.

To keep working on a trusted Tasks copy in Express, run `npm start -- returned.sqlite`. Changes go into that database. Stop the server, then pack the updated data with the current application code.

```sh
./pocketapp pack examples/tasks --db returned.sqlite -o updated.html
```

## Run the same app on Express

After `npm ci`, run `npm start` and open [the app](http://127.0.0.1:3000/) or [the JSON API](http://127.0.0.1:3000/api/tasks). This builds the Blood CLI and starts [Express](examples/tasks/server.js) on loopback. On first use it copies the six fictional tasks in `seed.db` to `examples/tasks/tasks.sqlite`. Later runs keep your edits there.

Click **Exporter ma copie** on the server to take the list offline. The server uses SQLite's [VACUUM INTO](https://www.sqlite.org/lang_vacuum.html#vacuuminto) to take a consistent snapshot, then calls the same Blood CLI to pack it. You can stop Express as soon as the download finishes. Later edits on the server and in the file are independent.

For a SQLite backup of the running server, send `POST /api/export?format=sqlite` with the header `X-PocketApp: export`. This downloads the same consistent snapshot as `pocketapp.sqlite`, including committed changes in the write-ahead log. Omitting `format` returns the full HTML app.

Both modes run [the same route handlers and SQL](examples/tasks/routes.js). Express receives HTTP requests and uses Node's built-in SQLite driver. In the file, the [local adapter](runtime/router.js) dispatches requests in memory and runs SQLite through [sql.js](https://github.com/sql-js/sql.js). The [export code](runtime/browser.js) inserts the current database into a clean copy of the page, so task text and unfinished form fields never become HTML markup.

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
