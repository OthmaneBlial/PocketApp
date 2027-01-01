# [![PocketApp · One file. Fully offline. Download the 42-second video.](docs/banner.png)](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4)

[**Try it**](#try-it-in-a-minute) · [Walkthrough](docs/walkthrough.md) · [Build](#pack-the-example) · [API](docs/api.md)

**PocketApp** packs a [compatible Express app](#supported-express-subset) and its SQLite database into one HTML file. The recipient can open it in a browser, edit the data offline and send back a new copy.

## Try it in a minute

1. On [demo.html](demo.html), choose **Download raw file**. Open the saved file in your browser with the network disconnected.
2. Type `Pack binoculars` in **Nouvelle tâche**, click **Ajouter** and check it off. You should see **3 sur 7 terminées**.
3. Click **Exporter ma copie**. Open the downloaded `pocketapp.html` and look for the checked task. Reopen the original to see the six tasks you started with.

> **Export before you close or reload.** Offline changes live in the tab until you save a new copy. Each download is independent.

<p align="center">
  <a href="docs/walkthrough.md">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/tasks.png">
      <img width="468" src="docs/roundtrip.gif" alt="Follow the binoculars from Express to an offline tab, then review the change in the original file.">
    </picture>
  </a>
</p>

[Video · 0:42](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/pocketapp.mp4) · [Transcript](docs/walkthrough.md) · [Captions](docs/pocketapp.en.srt)

## Bring two offline copies together

Your friend also added task 7, **Bring a compass**. [Download their SQLite backup](https://raw.githubusercontent.com/OthmaneBlial/PocketApp/main/docs/compass.db) (5 KiB) and drag it onto the tab with your binoculars. You can also click **Comparer** and choose the file.

The review shows three changes. Leave only the compass selected and click **Appliquer (1)**. You now have **eight tasks**. The binoculars are still checked, and the compass is on the list too. Export again to keep both.

[Checklist guide](docs/checklist.md) · [A larger comparison](docs/compare.png)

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

Run `npm start` for the bundled example or use the command below for your starter. Open [the checklist](http://127.0.0.1:3000/) and click **Exporter ma copie**. You can stop Express when the download finishes.

```sh
POCKETAPP_CLI="$PWD/pocketapp" node weekend/server.js
```

[Continue with a returned database](docs/cli.md#continue-on-express) · [Back up a running server](docs/cli.md#export-without-stopping-the-server)

## What goes into the file

The [packer](src/pack.blood) takes [five named inputs](docs/api.md#what-goes-into-the-file) from your app. It adds a local router and a WebAssembly build of SQLite. The page runs from `file://` in a browser with JavaScript, WebAssembly and `DecompressionStream`.

**Share carefully.** Anyone with the file can read the application code and the entire unencrypted database. Only open trusted files. Keep secrets and private records out of exports.

## Supported Express subset

![Express and the offline router run the same routes.js. Express uses node:sqlite on disk. The browser uses sql.js in memory.](docs/routes.svg)

Use the same [routes and SQL](examples/tasks/routes.js) in both modes. The [local router](runtime/router.js) supports GET, POST, PATCH and DELETE with named parameters, simple query strings and JSON bodies. Keep Node-only code, authentication and middleware on the server.

[Browser API](docs/api.md#browser-api) · [Task endpoints](docs/api.md#tasks-api) · [How merging works](docs/api.md#how-two-people-can-both-add-task-7)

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
