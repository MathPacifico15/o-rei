import { chromium } from '../../work/o-rei-qa/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const cases = [
  ['Copos embaralhados', 'cups'],
  ['Labirinto', 'maze'],
  ['Jogo da Velha', 'ticTacToe'],
  ['Pareamento rápido', 'pairs'],
  ['Quebra-cabeça', 'puzzle'],
  ['Mapa de pressão', 'pressureMap'],
  ['Duelo com o goleiro', 'shot'],
  ['A escolha da chuteira', 'montyHall'],
  ['Passe entre linhas', 'throughPass'],
  ['Rastrear a bola', 'ballTrack'],
];
try {
  for (const [name, mode] of cases) {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
    const missing = [];
    page.on('response', response => { if (response.url().includes('/minigames/') && response.status() >= 400) missing.push(response.url()); });
    await page.goto('http://127.0.0.1:4186/?laboratorio=1');
    await page.locator('.training-game').filter({ hasText: name }).click();
    await page.getByRole('button', { name: 'COMEÇAR', exact: true }).click();
    await page.locator('.arena-play').waitFor();
    await page.waitForTimeout(550);
    await page.screenshot({ path: `../work/o-rei-qa/${mode}-arcade-mobile.png` });
    assert.deepEqual(missing, [], `${name}: missing asset`);
    if (mode === 'cups') assert.equal(await page.locator('.arcade-pitch-line').evaluate(line => getComputedStyle(line).display), 'none');
    if (mode === 'puzzle') assert.ok(['rgb(11, 21, 24)', 'rgb(6, 16, 15)'].includes(await page.locator('.arena-puzzle button').first().evaluate(button => getComputedStyle(button).backgroundColor)));
    if (mode === 'shot') {
      const art = await page.locator('.arena-keeper').evaluate(keeper => getComputedStyle(keeper).backgroundImage);
      assert.ok(art.includes('arcade-keeper-v2.png'));
    }
    if (mode === 'ballTrack') {
      assert.equal(await page.locator('.arena-track-players .arena-shirt-number').count(), 0, 'schematic players restored');
      const figure = await page.locator('.arena-track-players button').first().evaluate(button => getComputedStyle(button, '::after').content);
      assert.notEqual(figure, 'none', 'the original schematic figure should remain visible');
    }
    if (mode === 'pressureMap') {
      const colors = await page.locator('.arena-pressure button').evaluateAll(buttons => buttons.slice(0, 8).map(button => getComputedStyle(button).backgroundColor));
      assert.equal(new Set(colors).size, 8, 'rainbow cells must have eight distinct colors');
    }
    if (mode === 'throughPass') {
      const buttonBottom = await page.getByRole('button', { name: /SOLTAR PASSE/ }).evaluate(button => button.getBoundingClientRect().bottom);
      assert.ok(buttonBottom <= 700, `pass action below mobile viewport: ${buttonBottom}`);
    }
    console.log(`${name}: assets loaded, mobile screenshot captured`);
    await page.close();
  }
} finally { await browser.close(); }
