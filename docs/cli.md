# PocketApp CLI

[Build](../README.md#pack-the-example) · [Add a route](porting.md) · [Checklist](checklist.md)

Run these examples from the repository root. Replace the example paths with your own when using the standalone binary elsewhere.

```text
pocketapp init NEW_DIR
pocketapp check APP [--db SNAPSHOT]
pocketapp pack APP [--db SNAPSHOT] -o OUTPUT.html
pocketapp inspect SNAPSHOT
pocketapp unpack COPY.html -o NEW.sqlite
```

`APP` is a directory with the [five application inputs](../README.md#what-goes-into-the-file). A `SNAPSHOT` can be a closed SQLite database or a PocketApp `.html` file. Omit `--db` to use the app’s `seed.db`.

## Create and check an app

```sh
./pocketapp init weekend
./pocketapp check weekend
./pocketapp pack weekend -o weekend.html
```

- **init** creates a new directory in an existing parent. You get the Tasks sources, the six-task seed and an optional Express server. An existing path is refused, even if it is an empty directory.
- **check** assembles the HTML in memory and prints the exact byte count. Open the built file to exercise the JavaScript and SQL.
- **pack** writes a single HTML document. Only a seed build can replace another seed build. Both `--db` and `unpack` require unused output names. If two processes try to write a snapshot to the same path, only one can succeed.

## Inspect a returned file

Save a copy from the app and put it next to the executable as `pocketapp.html`. Use `inspect` to read metadata without executing scripts or writing a file.

```sh
./pocketapp inspect pocketapp.html
./pocketapp inspect examples/tasks/seed.db
```

The second command prints one JSON object. Here is the seed result formatted for readability.

```json
{
  "bytes": 5120,
  "pageSize": 1024,
  "pageCount": 5,
  "userVersion": 0,
  "applicationId": 0
}
```

This checks the [SQLite header and page layout](https://www.sqlite.org/fileformat2.html). Use SQLite’s `PRAGMA integrity_check` for a full integrity check. Treat databases from others as untrusted data.

## Put current code around existing data

```sh
./pocketapp check examples/tasks --db pocketapp.html
./pocketapp pack examples/tasks --db pocketapp.html -o updated.html
```

The [extractor](../src/snapshot.blood) reads the single database block, checks its base64 encoding and validates the SQLite header and page layout. Only the database bytes come from the returned file. The application code comes from `examples/tasks`. Make sure the schema still works with your code.

## Continue on Express

Extract a trusted Tasks copy to a new `.sqlite` or `.db` path. The server will write your edits to that database.

```sh
./pocketapp unpack pocketapp.html -o returned.sqlite
npm start -- returned.sqlite
```

Open [the checklist](http://127.0.0.1:3000/) or [the API](http://127.0.0.1:3000/api/tasks). Stop the server before packing the file directly.

```sh
./pocketapp pack examples/tasks --db returned.sqlite -o continued.html
```

Running `npm start` with no arguments builds the CLI and starts [the server](../examples/tasks/server.js) on loopback. On first use it copies the seed to `examples/tasks/tasks.sqlite`. Later sessions use that working database. Set `PORT` to change the port.

### Export without stopping the server

Click **Exporter ma copie** or request a snapshot over HTTP. The server uses SQLite’s [VACUUM INTO](https://www.sqlite.org/lang_vacuum.html#vacuuminto), including committed changes in the write-ahead log. The HTML export calls the same CLI. Later server edits and offline edits stay independent.

```sh
curl -f -X POST -H 'X-PocketApp: export' \
  http://127.0.0.1:3000/api/export -o trip.html
curl -f -X POST -H 'X-PocketApp: export' \
  'http://127.0.0.1:3000/api/export?format=sqlite' -o trip.sqlite
```

Choose unused paths for these downloads. The `curl -o` option can overwrite files. For an app outside the repository, point `POCKETAPP_CLI` at the binary before starting the server. [See the setup example](porting.md#use-your-own-schema).

## Limits and builds

- Use regular application files up to 16 MiB each. Use a standalone database without an accompanying journal, WAL or shared-memory file. The CLI accepts HTML input up to 128 MiB. Packing a database, including one extracted from HTML, has a 16 MiB limit.
- The [Blood build](../src/runtime.blood) embeds the browser runtime, SQLite engine and starter in a native executable. Put it on your `PATH` to run `pocketapp` from any directory. The binary runs without Node.js or a Blood toolchain. Rebuild it after changing those bundled files.
- For runtime development, `blood build --frozen --release` produces a CLI that reads its assets from the checkout. Run this version from the repository root.
- Use `pocketapp --help` for syntax. Exit status `0` means success, `1` signals an input or filesystem error, and `2` signals invalid arguments.
