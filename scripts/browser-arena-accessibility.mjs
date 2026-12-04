import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const build = resolve(process.argv[2] ?? 'dist-local');
const root = 'http://127.0.0.1:4198';
const browser = await chromium.launch({ channel: 'chrome' });

try {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== root) return route.abort();
    const path = resolve(build, url.pathname === '/' ? 'index.html' : '.' + decodeURIComponent(url.pathname));
    if (!path.startsWith(build + sep)) return route.fulfill({ status: 403 });
    try { await route.fulfill({ path }); }
    catch { await route.fulfill({ status: 404 }); }
  });
  await page.addInitScript(() => {
    Object.defineProperty(document, 'hidden', { get: () => window.testHidden === true });
  });
  await page.clock.install({ time: new Date('2026-11-30T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-11-30T12:00:01Z'));
  await page.goto(root + '/?laboratorio');
  await page.getByRole('button', { name: /Labirinto/i }).first().tap();
  await page.getByLabel('Modo assistido', { exact: true }).check();
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^Começar$/i }).press('Enter');
  const routeCue = page.getByRole('status').filter({ hasText: /^Rota:/ });
  const [start, next] = (await routeCue.innerText()).replace('Rota: ', '').split(', ').map(Number);
  for (const cell of await page.locator('.arena-maze button').all()) {
    const box = await cell.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
  }

  const play = page.locator('.arena-toolbar b');
  const timeBeforePause = await play.innerText();
  const visibility = hidden => page.evaluate(value => {
    window.testHidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  await page.getByRole('heading', { name: 'Jogo pausado' }).waitFor();
  await page.clock.runFor(4000);
  assert.equal(await play.innerText(), timeBeforePause);
  await visibility(false);
  await page.getByRole('button', { name: /^Retomar$/i }).tap();
  await page.getByText('Retomando em 3s').waitFor();
  await page.clock.runFor(1000);
  await page.getByText('Retomando em 2s').waitFor();
  await visibility(true);
  await page.clock.runFor(3000);
  await visibility(false);
  await page.getByRole('heading', { name: 'Jogo pausado' }).waitFor();
  assert.equal(await play.innerText(), timeBeforePause);
  await page.keyboard.press('Escape');
  await page.getByText('Retomando em 3s').waitFor();
  assert.equal(await page.locator('.arena-maze').count(), 0);
  await page.clock.runFor(3000);
  await page.locator('.arena-maze').waitFor();
  assert.equal(await play.innerText(), timeBeforePause);
  await page.clock.runFor(6000);
  const incorrectIndex = [1, 2, 3].find(position => position !== start && position !== next) - 1;
  const wrong = page.locator('.arena-maze button').nth(incorrectIndex);
  await wrong.tap();
  await page.clock.runFor(50);
  await page.getByRole('button', { name: 'CONFIRMAR RESULTADO' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'CONFIRMAR RESULTADO' }).evaluate(node => node === document.activeElement), true);
  assert.equal(await page.getByText('NÃO FOI DESTA VEZ', { exact: true }).isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('Arena access: 320 px touch, 44 px controls, keyboard, assisted cue/loss, hidden pause, countdown and result focus passed.');
} finally {
  await browser.close();
}
