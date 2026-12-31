import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { rows } from './contract.js';
import { activate } from './ui.js';

export const engine = process.env.POCKETAPP_BROWSER ?? 'chromium';
const browser = { chromium, firefox, webkit, chrome: chromium }[engine];

export function snapshot(html) {
  const match = readFileSync(html, 'utf8').match(/<script id="pocketapp-db" type="application\/octet-stream">([^<]+)<\/script>/);
  assert.ok(match, 'Missing embedded SQLite database');
  return Buffer.from(match[1], 'base64');
}

export function contents(html) {
  const bytes = snapshot(html);
  const dir = mkdtempSync(join(tmpdir(), 'pocketapp-'));
  const db = join(dir, 'snapshot.sqlite');
  writeFileSync(db, bytes);
  try {
    return rows(db);
  } finally {
    unlinkSync(db);
    rmdirSync(dir);
  }
}

export async function offline(file, use) {
  const url = pathToFileURL(file).href;
  const context = await browser.launchPersistentContext('', {
    channel: engine === 'chrome' ? 'chrome' : undefined,
    offline: true,
    acceptDownloads: true
  });
  const errors = [];
  try {
    const page = context.pages()[0];
    page.setDefaultTimeout(10000);
    context.on('request', request => {
      const href = request.url();
      if (href !== url && !/^(data:|blob:)/.test(href)) errors.push(href);
    });
    page.on('websocket', socket => errors.push(socket.url()));
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(url);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await page.locator('#export:visible, [role=alert]:visible').first().waitFor();
    await use(page);
    assert.deepEqual(errors, [], 'Unexpected requests or browser errors');
    console.log(engine, file, 'offline, no external requests or page errors');
  } finally {
    await context.close();
  }
}

export async function download(page, file, format = 'html') {
  const sqlite = format === 'sqlite';
  if (sqlite) await activate(page.getByRole('button', { name: 'Options de la liste' }));
  const [copy] = await Promise.all([
    page.waitForEvent('download'),
    activate(page.getByRole('button', { name: sqlite ? /Télécharger la base SQLite/ : 'Exporter ma copie' }))
  ]);
  assert.equal(copy.suggestedFilename(), 'pocketapp.' + format);
  await copy.saveAs(file);
}
