import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const server = await createServer({configFile: 'vite.local.config.ts', server: {host: '127.0.0.1', port: 4197, strictPort: true, hmr: false}});
await server.listen();
let browser;
try {
  browser = await chromium.launch({channel: 'chrome', headless: true});
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4197/');
  await page.evaluate(async () => { await import('/minigame-feedback-harness.tsx'); });
  const result = page.locator('.arena-result');
  await result.waitFor();
  assert.match(await result.innerText(), /VOCÊ VENCEU!/);
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('[data-finished="yes"]').count(), 0, 'career result remains visible until confirmation');
  await page.locator('.arena-mode-code .arena-paused').getByRole('button', {name: 'RETOMAR'}).click();
  assert.equal(await page.getByText('VOCÊ PASSOU PARA A PRÓXIMA ETAPA!').count(), 1, 'intermediate stage is announced');
  await page.getByRole('button', {name: 'CONFIRMAR RESULTADO'}).click();
  assert.equal(await page.locator('[data-finished="yes"]').count(), 1);
  console.log('Minigame career: visible victory and explicit result confirmation passed.');
} finally {
  await browser?.close();
  await server.close();
}
