import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4192';
const output = process.env.O_REI_QA_OUTPUT;
const cases = [
  { position: 'ATA', label: 'Atacante', viewport: { width: 1365, height: 900 }, generational: true },
  { position: 'MEI', label: 'Meia', viewport: { width: 768, height: 900 }, generational: false },
  { position: 'GOL', label: 'Goleiro', viewport: { width: 390, height: 844 }, generational: false },
].filter(({ position }) => !process.env.O_REI_POSITION || process.env.O_REI_POSITION === position);

const server = process.env.O_REI_BROWSER_BUILD ? null : await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4192, strictPort: true } });
await server?.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];
try {
  if (output) await mkdir(output, { recursive: true });
  for (const { position, label, viewport, generational } of cases) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    await routeLocalBuild(context, origin);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const localFailures = [];
    page.on('requestfailed', request => { if (request.url().startsWith(origin)) localFailures.push(request.url() + ' ' + request.failure()?.errorText); });
    page.on('response', response => { if (response.url().startsWith(origin) && !response.ok() && response.status() !== 304) localFailures.push(response.status() + ' ' + response.url()); });
    const stage = () => page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')));
    const capture = async name => { if (output) await page.screenshot({ path: join(output, position + '-' + name + '.png'), fullPage: name === 'criacao' }); };
    const reloadCareer = async () => {
      await page.reload();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    };
    const openDebut = async () => {
      await page.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).click();
      try { await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 }); }
      catch (error) {
        await capture('estadio-indisponivel');
        throw new Error(error.message + ' ' + errors.join(' | ') + ' ' + localFailures.join(' | ') + ' ' + (await page.locator('body').innerText()).slice(0, 2500));
      }
    };
    const waitForCheckpoint = async (key, phase) => {
      await page.waitForFunction(({ key, phase }) =>
        JSON.parse(localStorage.getItem(key))?.phase === phase, { key, phase }, { timeout: 20000 });
      return page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    };

    await page.goto(origin);
    await page.getByRole('button', { name: /COMEÇAR CARREIRA/ }).click();
    const field = page.getByRole('group', { name: 'Posição no campo' });
    const list = page.locator('.create-position select');
    if (position === 'MEI') {
      await field.getByRole('button', { name: 'Goleiro', exact: true }).click();
      assert.equal(await list.inputValue(), 'GOL', 'the field updates the position list');
      await list.selectOption('MEI');
    } else {
      await field.getByRole('button', { name: label, exact: true }).click();
    }
    assert.equal(await field.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await list.inputValue(), position);
    assert.equal(await field.getByRole('button', { pressed: true }).count(), 1);
    const shirt = page.getByRole('spinbutton', { name: 'Camisa' });
    const uniform = page.getByLabel('Uniforme estilizado');
    const hair = page.getByLabel('Cor do cabelo');
    const name = page.getByLabel('Nome do atleta');
    const athlete = 'Atleta Teste ' + position;
    await shirt.fill('37');
    await page.getByLabel('Pé dominante').selectOption('Esquerdo');
    await page.getByRole('spinbutton', { name: 'Altura' }).fill('184');
    await uniform.selectOption('azul');
    await hair.selectOption('ruivo');
    if (generational) await page.getByRole('checkbox', { name: /CRAQUE GERACIONAL/ }).check();
    const enterTrial = page.getByRole('button', { name: /ENTRAR NA PENEIRA/ });
    if (position === 'MEI') {
      await name.fill('1');
      await enterTrial.click();
      await page.getByRole('alert').waitFor();
      assert.equal(await shirt.inputValue(), '37', 'correcting a name does not reset the shirt');
      assert.equal(await uniform.inputValue(), 'azul', 'correcting a name does not reset the uniform');
      assert.equal(await list.inputValue(), 'MEI', 'correcting a name does not reset the position');
    }
    await name.fill(athlete);
    if (viewport.width < 500) {
      assert.equal(await page.locator('.onboarding-create .form-wrap').evaluate(form =>
        Array.from(form.children).every(child => child.getBoundingClientRect().width >= 0.9 * form.clientWidth)), true,
        'the mobile form preserves a wide column for its sections');
    }
    await capture('criacao');
    await enterTrial.click();
    await page.getByText(/Todos chegam ao profissional/).first().waitFor();
    await capture('tutorial-peneira');
    await page.getByRole('button', { name: 'COMEÇAR PENEIRA' }).click();
    for (let task = 0; task < 3; task++) {
      const action = page.locator('.trial-play-action');
      await action.waitFor();
      await page.waitForFunction(() => {
        const button = document.querySelector('.trial-play-action');
        return button && !button.disabled;
      }, null, { timeout: 22000 });
      if (task === 1 && viewport.width < 500) await action.tap();
      else if (task === 1) await action.press('Space');
      else await action.click();
      if (task === 0) {
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career'))?.career.onboarding.trial.taskIndex === 1);
        const { career } = await stage();
        await reloadCareer();
        assert.equal(await page.locator('.trial-progress li.done').count(), 1, 'reload keeps first exercise');
        assert.deepEqual((await stage()).career.player.avatar, career.player.avatar);
        assert.equal((await stage()).career.player.shirtNumber, 37);
        assert.equal((await stage()).career.player.position, position);
      }
    }
    const review = page.getByRole('button', { name: 'CONTINUAR PARA A BASE' });
    await review.waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career'))?.career.onboarding.trial.phase === 'review');
    const beforePromotion = (await stage()).career;
    const { pass, shot, control } = beforePromotion.onboarding.trial.attempts[0];
    const weighted = Math.round(0.3 * pass + 0.45 * shot + 0.25 * control);
    assert.equal(Number(await page.locator('.trial-score-hero strong').innerText()), weighted);
    await capture('nota');
    await review.click();
    await page.getByRole('heading', { name: 'Primeiro contrato' }).waitFor();
    await page.getByText('Salário mensal', { exact: true }).waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career'))?.career.onboarding.stage === 'debut');
    const beforeDebut = await stage();
    const { career } = beforeDebut;
    assert.deepEqual(career.contract, beforePromotion.contract, 'the first contract is the stored contract');
    assert.equal(career.mode, generational ? 'generational' : 'normal');
    assert.equal(career.player.position, position);
    assert.equal(career.player.preferredFoot, 'Esquerdo');
    assert.equal(career.player.heightCm, 184);
    assert.equal(career.player.shirtNumber, 37);
    assert.equal(career.player.avatar.uniform, 'azul');
    assert.equal(career.player.avatar.hairColor, 'ruivo');
    assert.equal(career.player.games, 0);
    assert.equal(career.player.titles.length, 0, 'youth trophies are separate');
    assert.equal(career.onboarding.youth.score, weighted);
    assert.equal(beforeDebut.flow.upgradeReady, false, 'the first card waits for the debut');
    await capture('primeiro-contrato');

    if (output) await writeFile(join(output, 'debut-fixture.json'), JSON.stringify(beforeDebut));
    const checkpointKey = 'o-rei:special3d:' + career.onboarding.debutMomentId;
    const resumedPhase = position === 'GOL' ? 'keeperDistribution' : 'pass';
    await openDebut();
    const hud = page.locator('.special3d-hud');
    const athleteHUD = hud.locator('.special3d-athlete');
    assert.match(await athleteHUD.innerText(), new RegExp(athlete));
    assert.match(await athleteHUD.innerText(), /37/);
    assert.match(await athleteHUD.innerText(), new RegExp(position === 'MEI' ? 'Meia|Meio-campista|MEI' : label + '|' + position, 'i'));
    await page.getByText(position === 'GOL' ? /Passe ao companheiro e defenda o cruzamento/ : /Passe ao companheiro e finalize/).waitFor();
    const tunnel = page.locator('.special3d-intro--debut');
    assert.match(await tunnel.evaluate(element => getComputedStyle(element).backgroundImage), /debut-tunnel\.webp/);
    const tunnelImage = await page.evaluate(async () => {
      const image = new Image();
      image.src = '/home/debut-tunnel.webp';
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    });
    assert.deepEqual(tunnelImage, [1200, 675]);
    await capture('objetivo-estreia');
    await page.getByRole('button', { name: 'Entrar em campo' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
    const savedCheckpoint = await waitForCheckpoint(checkpointKey, resumedPhase);
    assert.equal(savedCheckpoint.context.avatar.number, 37);
    assert.equal(savedCheckpoint.context.avatar.name, athlete);
    assert.equal(savedCheckpoint.context.avatar.appearance.hairColor, 'ruivo');
    assert.equal(savedCheckpoint.context.avatar.appearance.uniform, 'azul');
    assert.equal(savedCheckpoint.context.role, position === 'GOL' ? 'keeper' : 'outfield');
    assert.equal(savedCheckpoint.context.assistedRetry, true);
    await reloadCareer();
    await openDebut();
    assert.equal(await page.getByRole('button', { name: 'Entrar em campo' }).count(), 0, 'debut resumes at the saved action');
    const reloadedCheckpoint = await waitForCheckpoint(checkpointKey, resumedPhase);
    assert.deepEqual(reloadedCheckpoint.context, savedCheckpoint.context);
    assert.equal(reloadedCheckpoint.attemptsUsed, savedCheckpoint.attemptsUsed);
    const resume = page.getByRole('button', { name: 'Retomar', exact: true });
    await resume.click();

    await capture('lance-retomado');
    const passAction = page.getByRole('button', { name: position === 'GOL' ? 'Repor' : 'Passar', exact: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      await passAction.waitFor();
      await page.getByRole('slider', { name: 'Direção' }).press('End');
      await page.getByRole('slider', { name: 'Força' }).press('Home');
      await passAction.click();
      if (attempt === 0) {
        await page.waitForFunction(() => document.querySelector('.special3d-attempts b')?.textContent === '1/2');
        await page.getByText('Ajuda e câmera', { exact: true }).click();
        await page.getByText(/Segunda tentativa assistida/).waitFor();
      }
    }
    const replay = page.getByRole('button', { name: 'Pular replay', exact: true });
    const returnToCareer = page.getByRole('button', { name: 'Voltar à carreira', exact: true });
    await replay.or(returnToCareer).waitFor({ timeout: 20000 });
    await page.waitForFunction(key => Boolean(JSON.parse(localStorage.getItem(key))?.result), checkpointKey);
    const beforeSkip = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), checkpointKey);
    let skipped = await replay.isVisible();
    if (skipped) {
      try { await replay.click({ timeout: 1000 }); }
      catch (error) {
        // A replay can finish naturally while Playwright is about to click.
        if (error.name !== 'TimeoutError' || !await returnToCareer.isVisible()) throw error;
        skipped = false;
      }
    }
    await returnToCareer.waitFor();
    const finishedCheckpoint = await waitForCheckpoint(checkpointKey, 'result');
    assert.deepEqual(finishedCheckpoint.result, beforeSkip.result);
    assert.equal(finishedCheckpoint.attemptsUsed, 2);
    assert.deepEqual(finishedCheckpoint.result.scoreDelta, { home: 0, away: 0 });
    assert.equal(finishedCheckpoint.result.scorerId, undefined);
    assert.equal(await page.getByRole('button', { name: 'Reiniciar prova' }).count(), 0);
    await capture('resultado-estreia');
    await reloadCareer();
    await openDebut();
    await returnToCareer.click({ timeout: 12000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career'))?.career.onboarding.stage === 'complete'
      || Boolean(document.querySelector('main > section[role="alert"]'))).catch(async error => {
      throw new Error(error.message + '\n' + (await page.locator('body').innerText()).slice(0, 1700));
    });
    const afterDebut = await stage();
    assert.equal(afterDebut.career.onboarding.stage, 'complete', (await page.locator('body').innerText()).slice(0, 1700));
    assert.equal(afterDebut.career.onboarding.sportsMomentsUsed, 1);
    assert.deepEqual(afterDebut.career.onboarding.debut, finishedCheckpoint.result);
    assert.equal(afterDebut.career.player.goals, 0, 'failed debut awards no goals');
    assert.equal(afterDebut.career.player.fame, beforeDebut.career.player.fame, 'failed debut awards no fame');
    assert.equal(afterDebut.flow.upgradeReady, true);
    await page.locator('.dashboard-shell .training-card').first().waitFor();
    await capture('hub-primeira-carta');
    await reloadCareer();
    await page.locator('.dashboard-shell .training-card').first().waitFor();
    assert.deepEqual((await stage()).career.onboarding.debut, afterDebut.career.onboarding.debut);
    assert.equal(await page.locator('.trial-shell').count(), 0, 'professional save resumes without replaying the trial');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal overflow');
    assert.deepEqual(errors, []);

    report.push({ position, viewport, generational, weighted, trial: { pass, shot, control },
      shirtNumber: 37, checkpointPhase: resumedPhase, role: savedCheckpoint.context.role,
      skippedReplay: skipped, debut: finishedCheckpoint.result, professionalGoals: 0, firstCardOffered: true });
    console.log(position + ' ' + viewport.width + 'px: criação, peneira, contrato, estreia sem gol, checkpoint e primeira carta verificados');
    await context.close();
  }
  if (output) await writeFile(join(output, 'onboarding-report.json'), JSON.stringify(report, null, 2));
} finally { await browser.close(); await server?.close(); }
