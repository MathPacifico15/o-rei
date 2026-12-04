import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { routeLocalBuild } from './browser-local-build.mjs';

const origin = 'http://127.0.0.1:4183';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  await routeLocalBuild(context, origin);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const time = new Date('2026-10-26T12:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
  await page.goto(origin + '/?laboratorio');
  const catalog = page.locator('.training-game');
  assert.equal(await catalog.count(), 13);
  const names = await catalog.locator('b').allTextContents();
  for (const [index, name] of names.entries()) {
    const arena = page.locator('.arena');
    await catalog.nth(index).tap();
    await arena.getByRole('button', { name: /^Começar$/i }).tap();
    await arena.getByRole('button', { name: /^Pausar$/i }).tap();
    const timer = arena.locator('.arena-toolbar b').first();
    const before = await timer.innerText();
    await page.clock.runFor(4000);
    assert.equal(await timer.innerText(), before, 'pause: ' + name);
    await arena.getByRole('button', { name: /^Retomar$/i }).tap();
    await arena.getByText('Retomando em 3s', { exact: true }).waitFor();
    await page.clock.runFor(3000);
    await arena.locator('.arena-play').waitFor();
    const confirm = arena.getByRole('button', { name: /^Confirmar resultado$/i });
    if (/Código/.test(name)) {
      for (let round = 0; round < 3; round++) {
        await arena.getByRole('button', { name: /^Revelar código$/i }).tap();
        const code = (await arena.locator('.arena-code').innerText()).replace(/\D/g, '');
        for (let step = 0; step < 30 && !(await arena.getByRole('button', { name: 'Número 1' }).isEnabled()); step++)
          await page.clock.runFor(200);
        for (const digit of code) await page.keyboard.press(digit);
      }
    }
    for (let step = 0; step < 120 && !(await confirm.isVisible()); step++) await page.clock.runFor(1000);
    await confirm.waitFor();
    if (/Código/.test(name)) assert.match(await arena.locator('.arena-result').innerText(), /VOCÊ VENCEU/i);
    await confirm.tap();
    await arena.waitFor({ state: 'detached' });
    console.log('Arena exercitada:', name);
  }
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei:minigame-log')));
  assert.equal(log.length, 13);
  assert.ok(log.every((record) => typeof record.won === 'boolean' && !('score' in record)));
  assert.equal(await page.evaluate(() => localStorage.getItem('o-rei-career')), null);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('13 arenas: controles, pausa, retomada, resultado e isolamento verificados.');
} finally {
  await browser.close();
}
