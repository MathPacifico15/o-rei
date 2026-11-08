import { chromium } from '../../work/o-rei-qa/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 for (const mobile of [false,true]) {
  const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:900}});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4186/');await page.getByRole('button',{name:'COMEÇAR CARREIRA',exact:false}).click();await page.getByRole('button',{name:'ASSINAR PRIMEIRO CONTRATO',exact:false}).click();await page.locator('.training-card').first().click();await page.getByRole('button',{name:'TREINAR MINIJOGOS',exact:true}).click();await page.locator('.training-game').filter({hasText:'Copos embaralhados'}).click();await page.getByRole('button',{name:'COMEÇAR',exact:true}).click();
  const cups=page.locator('.arena-cups button');const ball=cups.filter({has:page.locator('.arena-cup-ball.ball-loading')});const target=await ball.getAttribute('aria-label');assert.ok(target,'bola visível no começo');
  const styles=await cups.first().evaluate(el=>({transition:getComputedStyle(el).transitionProperty,transform:getComputedStyle(el).transform}));assert.ok(styles.transition.split(',').map(s=>s.trim()).includes('left'),'animação da posição habilitada');assert.notEqual(styles.transform,'none','copos centralizados mesmo desativados');
  const positions=new Set();for(let i=0;i<13;i++){positions.add(await cups.first().evaluate(el=>el.style.left));await page.waitForTimeout(350)}assert.ok(positions.size>1,'copos efetivamente mudam de posição');
  await page.getByRole('button',{name:target,exact:true}).waitFor({state:'visible'});await page.waitForFunction(()=>[...document.querySelectorAll('.arena-cups button')].every(b=>!b.disabled),null,{timeout:10000});
  if(mobile)await page.getByRole('button',{name:target,exact:true}).tap();else await page.getByRole('button',{name:target,exact:true}).click();
  await page.getByText('TREINO CONCLUÍDO',{exact:true}).waitFor();assert.deepEqual(errors,[]);console.log(`${mobile?'mobile':'desktop'}: copos se movem, aceitam escolha correta e concluem`);await context.close();
 }
}finally{await browser.close()}
