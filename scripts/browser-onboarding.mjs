import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4192, strictPort: true } });
if (!process.env.O_REI_BROWSER_BUILD) await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
try {
  for (const [position, viewport] of [['ATA', { width: 1365, height: 900 }], ['MEI', { width: 768, height: 900 }], ['GOL', { width: 390, height: 844 }]].filter(([position]) => !process.env.O_REI_POSITION || process.env.O_REI_POSITION === position)) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    await routeLocalBuild(context, 'http://127.0.0.1:4192');
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:4192/');
    await page.getByRole('button', { name: /COMEÇAR CARREIRA/ }).click();
    await page.getByRole('button', { name: position === 'ATA' ? /Atacante/ : position === 'MEI' ? /Meia/ : /Goleiro/ }).click();
    await page.getByRole('spinbutton', { name: 'Camisa' }).fill('37');
    await page.getByLabel('Uniforme estilizado').selectOption('azul');
    await page.getByRole('button', { name: /ENTRAR NA PENEIRA/ }).click();
    assert.equal(await page.getByText(/Todos chegam ao profissional/).count() > 0, true);
    await page.getByRole('button', { name: 'COMEÇAR PENEIRA' }).click();
    for (let task = 0; task < 3; task++) {
      const action = page.locator('.trial-play-action');
      await action.waitFor();
      await page.waitForFunction(() => { const button = document.querySelector('.trial-play-action'); return button && !button.disabled; }, null, { timeout: 16000 });
      await action.click();
      if (task === 0) {
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.onboarding.trial.taskIndex === 1);
        const before = JSON.parse(await page.evaluate(() => localStorage.getItem('o-rei-career')));
        assert.equal(before.career.onboarding.trial.taskIndex, 1, 'first trial action is saved');
        await page.reload();
        await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
        assert.equal(await page.locator('.trial-progress li.done').count(), 1, 'reload keeps first task');
      }
    }
    assert.equal(await page.getByText('NOTA GERAL / 100').count(), 1);
    await page.getByRole('button', { name: 'CONTINUAR PARA A BASE' }).click();
    assert.equal(await page.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).count(), 1);
    const beforeDebut = JSON.parse(await page.evaluate(() => localStorage.getItem('o-rei-career')));
    assert.equal(beforeDebut.career.player.avatar.uniform, 'azul', 'uniform persists through onboarding');
    assert.equal(beforeDebut.career.player.shirtNumber, 37, 'chosen shirt number persists');
    assert.equal(beforeDebut.career.player.games, 0);
    assert.equal(beforeDebut.career.player.titles.length, 0, 'youth titles are separate');
    assert.equal(beforeDebut.flow.upgradeReady, false, 'first card waits for debut');
    await page.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).click();
    await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Entrar em campo' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
    await page.reload();
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).click();
    await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
    assert.equal(await page.getByRole('button', { name: 'Entrar em campo' }).count(), 0, 'debut resumes at saved action');
    const resume = page.locator('.special3d-intro button').filter({ hasText: 'Retomar' });
    if (await resume.count()) await resume.click();
    for (let attempt = 0; attempt < 2; attempt++) {
      const pass = page.getByRole('button', { name: position === 'GOL' ? 'Repor' : 'Passar', exact: true });
      if (await pass.count()) await pass.click();
      await page.waitForTimeout(2300);
      const second = page.getByRole('button', { name: position === 'GOL' ? 'Mergulhar' : 'Chutar', exact: true });
      if (await second.count()) await second.click();
      await page.waitForTimeout(3000);
      if (await page.locator('.special3d-result').count()) break;
    }
    const replay = page.getByRole('button', { name: 'Pular replay', exact: true });
    const returnToCareer = page.getByRole('button', { name: 'Voltar à carreira', exact: true });
    await replay.or(returnToCareer).waitFor({ timeout: 12000 });
    if (await replay.isVisible()) await replay.click();
    await returnToCareer.waitFor();
    await page.waitForFunction(() => Object.keys(localStorage).filter((key) => key.startsWith('o-rei:special3d:debut:'))
      .some((key) => JSON.parse(localStorage.getItem(key)).phase === 'result'));
    assert.equal(await page.getByRole('button', { name: 'Reiniciar prova' }).count(), 0, 'career debut cannot restart after result');
    await page.reload();
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).click();
    await returnToCareer.click({ timeout: 12000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.onboarding.stage === 'complete'
      || Boolean(document.querySelector('main > section[role="alert"]'))).catch(async (error) => {
      throw new Error(`${error.message}\n${(await page.locator('body').innerText()).slice(0, 1700)}`);
    });
    const afterDebut = JSON.parse(await page.evaluate(() => localStorage.getItem('o-rei-career')));
    assert.equal(afterDebut.career.onboarding.stage, 'complete', (await page.locator('body').innerText()).slice(0, 1700));
    assert.equal(afterDebut.career.onboarding.sportsMomentsUsed, 1);
    assert.equal(afterDebut.flow.upgradeReady, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal overflow');
    assert.deepEqual(errors, []);
    console.log(`${position} ${viewport.width}px: peneira, reload, estreia 3D e carta verificados`);
    await context.close();
  }
} finally { await browser.close(); await server.close(); }
