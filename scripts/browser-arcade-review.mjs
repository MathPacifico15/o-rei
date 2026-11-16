import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const games = ['Código da prancheta', 'Copos embaralhados', 'Marca vermelha', 'Labirinto', 'Jogo da Velha', 'Pareamento rápido', 'Quebra-cabeça', 'Mapa de pressão', 'Zona de ouro', 'Rastrear a bola', 'Duelo com o goleiro', 'A escolha da chuteira', 'Passe entre linhas'];
const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4196, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 700 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    const errors = [], missing = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.url().includes('/minigames/') && response.status() >= 400) missing.push(response.url()); });
    await page.goto('http://127.0.0.1:4196/?laboratorio=1');
    for (const name of games) {
      await page.locator('.training-game').filter({ hasText: name }).click();
      assert.equal(await page.locator('.arena').count(), 1, `${name}: tutorial`);
      await page.getByRole('button', { name: 'COMEÇAR', exact: true }).click();
      await page.getByRole('button', { name: 'PAUSAR', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'RETOMAR', exact: true }).count() > 0, true, `${name}: paused`);
      await page.getByRole('button', { name: 'RETOMAR', exact: true }).first().click();
      await page.locator('.arena-play').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, `${name}: horizontal overflow`);
      if (name === 'Copos embaralhados') assert.equal(await page.locator('.arcade-pitch-line').evaluate(line => getComputedStyle(line).display), 'none');
      if (name === 'Quebra-cabeça') assert.ok(['rgb(11, 21, 24)', 'rgb(6, 16, 15)'].includes(await page.locator('.arena-puzzle button').first().evaluate(button => getComputedStyle(button).backgroundColor)));
      if (name === 'Duelo com o goleiro') assert.ok((await page.locator('.arena-keeper').evaluate(keeper => getComputedStyle(keeper).backgroundImage)).includes('arcade-keeper-v2.png'));
      if (name === 'Rastrear a bola') assert.equal(await page.locator('.arena-track-players .arena-shirt-number').count(), 0);
      if (name === 'Mapa de pressão') {
        const colors = await page.locator('.arena-pressure button').evaluateAll(buttons => buttons.slice(0, 8).map(button => getComputedStyle(button).backgroundColor));
        assert.equal(new Set(colors).size, 8);
      }
      if (name === 'Passe entre linhas' && viewport.width < 500) {
        const bottom = await page.getByRole('button', { name: /SOLTAR PASSE/ }).evaluate(button => button.getBoundingClientRect().bottom);
        assert.ok(bottom <= viewport.height, `${name}: action below viewport at ${bottom}`);
      }
      await page.getByRole('button', { name: 'Voltar ×', exact: true }).click();
      console.log(`${viewport.width}px: ${name} tutorial, pause, arena and layout OK`);
    }
    assert.deepEqual(missing, [], 'Missing local minigame images');
    assert.deepEqual(errors, [], 'Browser exceptions');
    await context.close();
  }
} finally { await browser?.close(); await server.close(); }
