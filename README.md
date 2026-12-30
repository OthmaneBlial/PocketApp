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

## Build the CLI

```sh
blood build --frozen --release
./pocketapp --help
```
