import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const output = process.env.O_REI_QA_OUTPUT ?? path.join(process.env.TEMP ?? '.', 'o-rei-special3d');
fs.mkdirSync(output, { recursive: true });
const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await dataServer.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const club = clubs.find(item => item.name === 'Chapecoense');
assert.ok(club);
const player = { id: 'browser-3d-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: club.id, attributes: baseAttributes(), form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
const career = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }], currentCompetition: competitions.find(item => item.id === club.leagueId).name, mode: 'normal', balance: 0, contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 }, leagueAssignments: Object.fromEntries(clubs.map(item => [item.id, item.leagueId])), leagueTables: {}, shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country, highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {}, competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false, seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
const save = JSON.stringify({ version: 8, career, flow });
decodeSave(save);
const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4193, strictPort: true } });
if (!process.env.O_REI_BROWSER_BUILD) await server.listen();
const browser = await chromium.launch({ channel: process.env.O_REI_CHROME_PATH ? undefined : 'chrome', executablePath: process.env.O_REI_CHROME_PATH || undefined, headless: true, args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const reports = [];
try {
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 500 });
    await context.addInitScript(value => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value); }, save);
    await routeLocalBuild(context, 'http://127.0.0.1:4193');
    const page = await context.newPage();
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    const started = performance.now();
    await page.goto('http://127.0.0.1:4193/');
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: 'Treinar', exact: true }).click();
    await page.getByRole('button', { name: /Passe e finalização/ }).click();
    await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
    await page.locator('.special3d-stage[data-animation-status="ready"]').waitFor({ timeout: 20000 });
    const canvasLoadedMs = Math.round(performance.now() - started);
    assert.equal(await page.getByText('Gráficos 3D indisponíveis').count(), 0, 'WebGL2 available');
    assert.ok(await page.locator('dialog.special3d-overlay').evaluate((dialog) => dialog.matches(':modal')));
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await page.getByRole('button', { name: 'Qualidade alta' }).click();
    await page.locator('.special3d-stage canvas').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Qualidade baixa' }).count(), 1, 'low quality keeps 3D canvas');
    await page.getByRole('button', { name: 'Qualidade baixa' }).click();
    await page.getByRole('button', { name: 'Retomar', exact: true }).click();
    await page.getByRole('button', { name: 'Entrar em campo' }).click();
    const stage = page.locator('.special3d-stage');
    assert.ok(await stage.evaluate((field) => document.activeElement === field), 'entering focuses the field');
    const pitch = await stage.boundingBox();
    const hud = await page.locator('.special3d-hud').boundingBox();
    assert.ok(hud.y + hud.height <= pitch.y + 1, 'score and pause stay outside the gesture surface');
    assert.ok(await page.getByRole('button', { name: 'Pausar', exact: true }).evaluate((button) => button.getBoundingClientRect().height >= 44));
    await page.getByText('Ajuda e câmera', { exact: true }).click();
    const originalYaw = Number(await stage.getAttribute('data-camera-yaw'));
    await page.getByRole('button', { name: 'Girar câmera para a direita' }).click();
    await page.waitForTimeout(150);
    assert.ok(Number(await stage.getAttribute('data-camera-yaw')) > originalYaw, 'camera rotates independently of a gesture');
    const buttonYaw = Number(await stage.getAttribute('data-camera-yaw'));
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + 25, box.y + 25);
    await page.mouse.down(); await page.mouse.move(box.x + 85, box.y + 25); await page.mouse.up();
    await page.waitForTimeout(150);
    assert.notEqual(Number(await stage.getAttribute('data-camera-yaw')), buttonYaw, 'dragging empty pitch rotates the camera');
    await page.locator('.special3d-stage[data-advance-x][data-advance-y]').waitFor();
    const advanceX = Number(await stage.getAttribute('data-advance-x'));
    const advanceY = Number(await stage.getAttribute('data-advance-y'));
    if (viewport.width < 500) await page.touchscreen.tap(box.x + advanceX, box.y + advanceY);
    else await page.mouse.click(box.x + advanceX, box.y + advanceY);
    const checkpointWithStep = () => Object.keys(localStorage).filter(key => key.startsWith('o-rei:special3d:')).map(key => JSON.parse(localStorage.getItem(key))).find(value => value.stepsTaken === 1);
    await page.waitForFunction(checkpointWithStep);
    const stepped = await page.evaluate(checkpointWithStep);
    assert.ok(stepped, 'controlled step is saved in the checkpoint');
    assert.ok(Math.abs(stepped.advanceDestination.x - 1.7) < .1, 'click directs the player toward the selected point');
    assert.ok(stepped.advanceMotion, 'advance is stored while it is in progress');
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await page.locator('.special3d-pause button').filter({ hasText: /^Retomar$/ }).and(page.locator('button:enabled')).waitFor();
    const pausedSnapshot = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('o-rei:special3d:')).map(key => JSON.parse(localStorage.getItem(key))).find(value => value.stepsTaken === 1));
    assert.ok(pausedSnapshot.advanceMotion, 'pause occurs during the advance');
    const pausedBall = pausedSnapshot.ball;
    await page.waitForTimeout(350);
    const stillPausedBall = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('o-rei:special3d:')).map(key => JSON.parse(localStorage.getItem(key))).find(value => value.stepsTaken === 1).ball);
    assert.deepEqual(stillPausedBall, pausedBall, 'pause saves the exact position and does not advance');
    await page.getByRole('button', { name: 'Retomar', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
    const savedMovement = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('o-rei:special3d:')).map(key => JSON.parse(localStorage.getItem(key))).find(value => value.stepsTaken === 1));
    await page.reload();
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: 'Treinar', exact: true }).click();
    await page.getByRole('button', { name: /Passe e finalização/ }).click();
    await page.locator('.special3d-stage canvas').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Entrar em campo' }).count(), 0, 'checkpoint resumed after reload');
    const resumedMovement = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('o-rei:special3d:')).map(key => JSON.parse(localStorage.getItem(key))).find(value => value.stepsTaken === 1));
    assert.deepEqual(resumedMovement.ball, savedMovement.ball, 'reload keeps the exact paused ball position');
    const attempts = await page.locator('.special3d-hud').innerText(); assert.ok(attempts.includes('0/2'));
    await page.getByRole('button', { name: 'Retomar', exact: true }).click();
    await page.locator('.special3d-stage[data-advance-moving="false"]').waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);
    const positionBeforePass = Number(await page.locator('.special3d-stage').getAttribute('data-player-z'));
    const cameraBeforePass = await page.locator('.special3d-stage').getAttribute('data-camera-position');
    const inputStarted = performance.now();
    await page.keyboard.press('Space');
    await page.getByText('A bola está em jogo.').waitFor({ timeout: 1000 });
    const inputFeedbackMs = Math.round(performance.now() - inputStarted);
    await page.locator('.special3d-stage[data-motion-phase="flightReturn"][data-receiver-clip="passe"]').waitFor({ timeout: 6000 });
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: 'Chutar', exact: true }).waitFor({ timeout: 7000 });
    const positionAfterPass = Number(await page.locator('.special3d-stage').getAttribute('data-player-z'));
    assert.ok(Math.abs(positionAfterPass - positionBeforePass) < .05, 'the player stays in place after passing');
    assert.equal(await page.locator('.special3d-stage').getAttribute('data-camera-position'), cameraBeforePass, 'ball motion does not move the camera');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.waitForTimeout(3200);
    assert.equal(await page.locator('.special3d-stage').getAttribute('data-camera-position'), cameraBeforePass, 'shot and replay do not move the camera');
    const label = await page.locator('.special3d-message').innerText();
    const fps = Number(await page.locator('.special3d-stage').getAttribute('data-fps') ?? 0);
    await page.screenshot({ path: path.join(output, `${viewport.width}-scene.png`) });
    const measurements = await page.evaluate(() => ({ resources: performance.getEntriesByType('resource').reduce((sum, item) => sum + (item.encodedBodySize || 0), 0), heap: performance.memory?.usedJSHeapSize ?? null }));
    const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('.special3d-result').count() > 0, true, 'moment resolves through play');
    if (label.includes('GOL')) assert.match(await page.locator('.special3d-overlay header').innerText(), /2 × 1/, 'the live scoreboard includes the goal');
    assert.ok(Number(await page.locator('.special3d-stage').getAttribute('data-replay-frames')) > 0, 'the replay contains recorded simulation frames');
    assert.equal(horizontalOverflow, false, 'no horizontal overflow');
    if (viewport.width < 500) {
      await page.getByRole('button', { name: 'Reiniciar prova' }).tap();
      await page.getByRole('button', { name: 'Entrar em campo' }).tap();
      await page.getByRole('button', { name: 'Passar', exact: true }).tap();
      await page.getByRole('button', { name: 'Chutar', exact: true }).waitFor({ timeout: 7000 });
      await page.getByRole('button', { name: 'Chutar', exact: true }).tap();
      await page.waitForTimeout(2700);
      if (await page.locator('.special3d-result').count() === 0) {
        await page.getByRole('button', { name: 'Passar', exact: true }).tap();
        await page.getByRole('button', { name: 'Chutar', exact: true }).waitFor({ timeout: 7000 });
        await page.getByRole('button', { name: 'Chutar', exact: true }).tap();
      }
      await page.locator('.special3d-result').waitFor({ timeout: 9000 });
    }
    reports.push({ viewport, canvasLoadedMs, fps, inputFeedbackMs, label, encodedResourceBytes: measurements.resources, usedJSHeapBytes: measurements.heap, resultVisible: true, horizontalOverflow, errors, device: 'Chrome desktop emulation; not a physical phone' });
    await page.getByRole('button', { name: 'Voltar ao treino' }).click();
    for (const family of [
      { name: 'Triangulação', action: 'Passar', finish: 'Chutar' },
      { name: 'Chute com bloqueio', action: 'Chutar' },
      { name: 'Cruzamento e cabeceio', action: 'Cabecear' },
    ]) {
      await page.getByRole('button', { name: 'Treinar', exact: true }).click();
      await page.getByRole('button', { name: family.name, exact: false }).click();
      await page.locator('.special3d-stage canvas').waitFor();
      await page.getByRole('button', { name: 'Entrar em campo' }).click();
      for (let attempt = 0; attempt < 2; attempt++) {
        await page.getByRole('button', { name: family.action, exact: true }).waitFor({ timeout: 8000 });
        if (family.name === 'Cruzamento e cabeceio') {
          assert.equal(await page.locator('.special3d-stage').getAttribute('data-athlete-clip'), 'cabecada');
          assert.ok(Number(await page.locator('.special3d-stage').getAttribute('data-athlete-height')) > .3, 'player jumps before heading');
        }
        await page.getByRole('button', { name: family.action, exact: true }).click();
        if (family.finish) {
          await page.getByRole('button', { name: family.finish, exact: true }).waitFor({ timeout: 8000 });
          await page.getByRole('button', { name: family.finish, exact: true }).click();
        }
        try { await page.locator('.special3d-result').waitFor({ timeout: 3500 }); break; } catch { /* second attempt uses the same scene */ }
      }
      await page.getByRole('button', { name: 'Voltar ao treino' }).waitFor({ timeout: 8000 });
      const familyResult = await page.locator('.special3d-result').innerText();
      await page.screenshot({ path: path.join(output, `${viewport.width}-${family.name.replaceAll(' ', '-').toLowerCase()}.png`) });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      reports.push({ viewport, family: family.name, result: familyResult.slice(0, 100), fps: Number(await page.locator('.special3d-stage').getAttribute('data-fps') ?? 0), device: 'Chrome desktop emulation; not a physical phone' });
      await page.getByRole('button', { name: 'Voltar ao treino' }).click();
    }
    await context.close();
  }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(reports, null, 2));
  console.log(reports);
} finally { await browser.close(); await server.close(); await dataServer.close(); }
