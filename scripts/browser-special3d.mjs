import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const output = process.env.O_REI_QA_OUTPUT ?? path.join(process.env.TEMP ?? '.', 'o-rei-special3d');
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.O_REI_CHROME_PATH ? undefined : 'chrome', executablePath: process.env.O_REI_CHROME_PATH || undefined, headless: true, args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const reports = [];
try {
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 500 });
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    const started = performance.now();
    await page.goto('http://127.0.0.1:4183/');
    await page.getByRole('button', { name: /COMEÇAR CARREIRA/ }).click();
    await page.getByRole('button', { name: /ASSINAR PRIMEIRO CONTRATO/ }).click();
    await page.getByRole('button', { name: 'TREINAR MINIJOGOS' }).click();
    await page.getByRole('button', { name: /Um lance no estádio/ }).click();
    await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
    const canvasLoadedMs = Math.round(performance.now() - started);
    assert.equal(await page.getByText('Este aparelho não oferece WebGL2').count(), 0, 'WebGL2 available');
    await page.getByRole('button', { name: 'Qualidade alta' }).click();
    await page.locator('.special3d-stage canvas').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Qualidade baixa' }).count(), 1, 'low quality keeps 3D canvas');
    await page.getByRole('button', { name: 'Qualidade baixa' }).click();
    await page.getByRole('button', { name: 'ENTRAR EM CAMPO' }).click();
    await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
    await page.reload();
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: 'TREINAR MINIJOGOS' }).click();
    await page.getByRole('button', { name: /Um lance no estádio/ }).click();
    await page.locator('.special3d-stage canvas').waitFor();
    assert.equal(await page.getByRole('button', { name: 'ENTRAR EM CAMPO' }).count(), 0, 'checkpoint resumed after reload');
    const attempts = await page.locator('.special3d-hud').innerText(); assert.ok(attempts.includes('0/2'));
    await page.getByRole('button', { name: 'RETOMAR', exact: true }).click();
    const inputStarted = performance.now();
    await page.keyboard.press('Space');
    await page.getByText('A bola está em jogo.').waitFor({ timeout: 1000 });
    const inputFeedbackMs = Math.round(performance.now() - inputStarted);
    await page.waitForTimeout(2500);
    await page.getByText('CHUTE', { exact: true }).waitFor({ timeout: 7000 });
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.waitForTimeout(3200);
    const label = await page.locator('.special3d-message').innerText();
    const fps = Number((await page.locator('.special3d-hud').innerText()).match(/(\d+) FPS/)?.[1] ?? 0);
    await page.screenshot({ path: path.join(output, `${viewport.width}-scene.png`) });
    const resources = await page.evaluate(() => performance.getEntriesByType('resource').reduce((sum, item) => sum + (item.encodedBodySize || 0), 0));
    const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('.special3d-result').count() > 0, true, 'moment resolves through play');
    assert.equal(horizontalOverflow, false, 'no horizontal overflow');
    if (viewport.width < 500) {
      await page.getByRole('button', { name: 'REINICIAR PROVA' }).tap();
      await page.getByRole('button', { name: 'ENTRAR EM CAMPO' }).tap();
      await page.getByRole('button', { name: 'PASSAR', exact: true }).tap();
      await page.getByText('CHUTE', { exact: true }).waitFor({ timeout: 7000 });
      await page.getByRole('button', { name: 'CHUTAR', exact: true }).tap();
      await page.waitForTimeout(2700);
      if (await page.locator('.special3d-result').count() === 0) {
        await page.getByRole('button', { name: 'PASSAR', exact: true }).tap();
        await page.getByText('CHUTE', { exact: true }).waitFor({ timeout: 7000 });
        await page.getByRole('button', { name: 'CHUTAR', exact: true }).tap();
      }
      await page.locator('.special3d-result').waitFor({ timeout: 9000 });
    }
    reports.push({ viewport, canvasLoadedMs, fps, inputFeedbackMs, label, encodedResourceBytes: resources, resultVisible: true, horizontalOverflow, errors });
    await page.close();
  }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(reports, null, 2));
  console.log(reports);
} finally { await browser.close(); }
