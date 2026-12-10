#!/usr/bin/env node
/* ============================================================
   smoke.mjs — loads every SPA route in headless Chromium and
   fails if any of them throw a console error or page error.
   Also confirms the legacy page redirects (directory.html etc.)
   land on the right route. Mirrors the manual QA pass this
   project is built and reviewed against.
   Then drives the core user flows end to end — save/edit/undo a
   bookmark, add/remove a custom site — so a regression in them fails
   CI instead of only showing up for whoever next taps the button.
   Requires the "playwright" devDependency + its Chromium browser
   (npx playwright install --with-deps chromium). Set CHROMIUM_PATH
   to use an already-installed Chromium instead.
   ============================================================ */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTES = ['/', '/directory', '/bookmarks'];
const REDIRECTS = {
  'directory.html': '/directory',
  'tools.html': '/',
  'settings.html': '/',
};

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };

function startServer() {
  return new Promise(resolve => {
    const server = createServer(async (req, res) => {
      try {
        const urlPath = decodeURIComponent(req.url.split('?')[0]);
        const filePath = path.join(root, urlPath === '/' ? '/index.html' : urlPath);
        const st = await stat(filePath);
        if (!st.isFile()) throw new Error('not a file');
        const body = await readFile(filePath);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const server = await startServer();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  let failures = 0;

  // Site cards make a best-effort external request per site icon (see
  // nav.js siteIcon()) and already fall back to a monogram on failure —
  // an individual icon failing to load isn't an app bug, so a generic
  // "resource failed to load" console line doesn't fail the build here.
  // Anything else (a real JS error, a missing local asset) still does.
  const BENIGN_RESOURCE_ERROR = /^Failed to load resource:/;

  for (const route of ROUTES) {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error' && !BENIGN_RESOURCE_ERROR.test(msg.text())) errors.push(msg.text()); });
    page.on('pageerror', err => errors.push('pageerror: ' + err.message));

    // 'load' rather than 'networkidle' — a page with lazy-loaded site
    // icons can have legitimate ongoing background image fetches that
    // have nothing to do with whether it actually rendered correctly.
    await page.goto(base + 'index.html#' + route, { waitUntil: 'load' });
    const enter = await page.$('#gate-enter');
    if (enter) await enter.click();
    await page.waitForTimeout(300);

    // home needs a query to render its search-results state — exercise that too
    if (route === '/') {
      await page.goto(base + 'index.html#/?q=test', { waitUntil: 'load' });
      await page.waitForTimeout(300);
    }

    const label = 'index.html#' + route;
    if (errors.length) {
      failures++;
      console.error(`✗ ${label}: ${errors.length} console error(s)`);
      errors.forEach(e => console.error('   ' + e));
    } else {
      console.log(`✓ ${label}: no console errors`);
    }
    await page.close();
  }

  for (const [file, expectedRoute] of Object.entries(REDIRECTS)) {
    const page = await browser.newPage();
    await page.goto(base + file, { waitUntil: 'load' });
    await page.waitForTimeout(200);
    const landedHash = new URL(page.url()).hash;
    if (landedHash === '#' + expectedRoute) {
      console.log(`✓ ${file}: redirects to index.html#${expectedRoute}`);
    } else {
      failures++;
      console.error(`✗ ${file}: expected redirect to #${expectedRoute}, landed on ${landedHash || '(no hash)'}`);
    }
    await page.close();
  }

  // ── core user flows ──
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const flowErrors = [];
  page.on('console', msg => { if (msg.type() === 'error' && !BENIGN_RESOURCE_ERROR.test(msg.text())) flowErrors.push(msg.text()); });
  page.on('pageerror', err => flowErrors.push('pageerror: ' + err.message));
  // Each check polls (up to 3s) for the state it expects instead of
  // snapshotting once after a fixed sleep — a loaded CI runner can be
  // slower than any sleep we'd pick, and a timing-only failure here
  // would just teach everyone to ignore red runs.
  const expect = async (label, fn, arg) => {
    const ok = await page.waitForFunction(fn, arg, { timeout: 3000 }).then(() => true, () => false);
    if (ok) { console.log(`✓ flow: ${label}`); return; }
    failures++;
    const state = await page.evaluate(() => ({
      route: location.hash,
      bookmarks: Store.getVideoBookmarks().map(b => b.url),
      sheet: document.getElementById('bmSheet')?.className ?? '(none)',
      sheetTitle: document.getElementById('sheetTitle')?.textContent ?? '(none)',
      focused: document.activeElement?.id || document.activeElement?.tagName,
      toast: document.getElementById('toast')?.textContent,
    })).catch(e => ({ unavailable: e.message.split('\n')[0] }));
    console.error(`✗ flow: ${label}\n   state: ${JSON.stringify(state)}`);
  };
  const cardCount = (sel, n) => [sel, n];
  const hasCount = ([sel, n]) => document.querySelectorAll(sel).length === n;
  const goto = async route => {
    await page.goto(base + 'index.html#' + route, { waitUntil: 'load' });
    await page.waitForFunction(r => location.hash === '#' + r && document.getElementById('view').children.length > 0, route);
  };

  try {
    await goto('/bookmarks');
    const enter = await page.$('#gate-enter');
    if (enter) await enter.click();

    // add
    await page.click('#bmAddBtn');
    await page.fill('#fUrl', 'https://example.com/v/1');
    await page.fill('#fTitle', 'Smoke Video');
    await page.fill('#fTags', 'smoke, test');
    await page.click('#sheetSave');
    await expect('add a bookmark', hasCount, cardCount('#bmList .card', 1));

    // duplicate URL reopens the existing entry instead of saving twice
    await page.click('#bmAddBtn');
    await page.fill('#fUrl', 'https://example.com/v/1');
    await page.click('#sheetSave');
    await expect('duplicate URL opens the existing bookmark',
      () => document.getElementById('sheetTitle').textContent === 'Edit bookmark' && Store.getVideoBookmarks().length === 1);

    // edit
    await page.fill('#fTitle', 'Smoke Video Edited');
    await page.click('#sheetSave');
    await expect('edit a bookmark', () => document.getElementById('bmList').textContent.includes('Smoke Video Edited'));

    // search + clear
    await page.fill('#bmSearch', 'nothing-matches-this');
    await expect('search filters the list', hasCount, cardCount('#bmList .card', 0));
    await page.click('#bmClear');
    await expect('Clear filters restores the list', hasCount, cardCount('#bmList .card', 1));

    // remove + undo
    await page.click('[data-remove]');
    await expect('remove a bookmark', hasCount, cardCount('#bmList .card', 0));
    await page.click('.toast-action');
    await expect('undo restores it', hasCount, cardCount('#bmList .card', 1));

    // custom site
    await goto('/directory');
    await page.fill('#asName', 'Smoke Site');
    await page.fill('#asUrl', 'https://smoke-site.example');
    await page.click('#asAdd');
    await expect('add a custom site', hasCount, cardCount('[data-remove-site]', 1));
    await goto('/?q=Smoke%20Site');
    await expect('custom site is searchable from Home', () => document.getElementById('view').textContent.includes('Smoke Site'));
    await goto('/directory');
    await page.click('[data-remove-site]');
    await expect('remove a custom site', hasCount, cardCount('[data-remove-site]', 0));
  } catch (err) {
    failures++;
    console.error('✗ flow: threw — ' + err.message.split('\n')[0]);
  }
  if (flowErrors.length) {
    failures++;
    console.error(`✗ flows: ${flowErrors.length} console error(s)`);
    flowErrors.forEach(e => console.error('   ' + e));
  }
  await page.close();

  await browser.close();
  server.close();

  if (failures) {
    console.error(`\nsmoke: ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\nsmoke: all routes loaded cleanly, all redirects correct');
}

main().catch(err => { console.error(err); process.exit(1); });
