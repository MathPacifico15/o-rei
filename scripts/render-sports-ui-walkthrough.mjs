import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const screenshots = resolve(process.argv[2] ?? 'tmp/sports-ui');
const output = resolve(process.argv[3] ?? 'output/pdf/O_REI_Walkthrough.pdf');
const pages = [
  ['creation', 'Criação do atleta', 'A ficha reúne identidade, posição, clube e perfil técnico antes da peneira.'],
  ['calendar-empty', 'Carreira sem agenda iniciada', 'O painel explica a ausência de partidas e mantém a próxima ação visível.'],
  ['calendar-full', 'Calendário em andamento', 'As partidas e competições mostram o mês corrente, o próximo compromisso e os resultados já registrados.'],
  ['life', 'Vida privada e família', 'A chegada de Lina e a lembrança “Futebol no parque” foram registradas com as regras de família do jogo. A captura anterior destaca o cartão de família.'],
  ['offers', 'Propostas e contrato', 'O mercado mostra termos, datas de apresentação, participação esperada e garantia negociável.'],
  ['shop', 'Loja e saldo', 'O catálogo usa as imagens do jogo e indica preço, efeito e validade dos itens.'],
  ['world', 'Copa do Mundo', 'O calendário exibe a convocação, a competição internacional e o andamento da edição.'],
  ['field', 'Lance em campo 3D', 'O mesmo checkpoint abre a jogada nas duas versões. O placar, o minuto e os controles ocupam áreas separadas do gramado.'],
  ['result', 'Resultado do lance', 'A física do jogo produz o desfecho e o resultado vem do checkpoint real da partida.'],
  ['legacy', 'Legado da carreira', 'As estatísticas, as memórias e a imagem pública refletem o histórico gravado.'],
];
const markup = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const image = async (path) => `data:image/png;base64,${(await readFile(path)).toString('base64')}`;
const checks = JSON.parse(await readFile(resolve(screenshots, 'after/checks.json'), 'utf8'));
const cases = new Set(checks.map((item) => item.key));
assert.ok(pages.every(([key]) => cases.has(key)), 'all comparison pages were exercised');

const comparisons = await Promise.all(pages.map(async ([key, title, note], index) => {
  const views = await Promise.all(['before', 'after'].map(async (version) => {
    const name = version === 'before' ? 'Antes' : 'Depois';
    const desktop = await image(resolve(screenshots, version, `${key}-1280.png`));
    const mobile = await image(resolve(screenshots, version, `${key}-390.png`));
    return `<section class="comparison ${version}"><h2>${name}</h2><div class="views">
      <figure><div class="frame desktop"><img src="${desktop}" alt="${markup(title)} em desktop, ${name.toLowerCase()}"></div><figcaption>Desktop · 1280 px</figcaption></figure>
      <figure><div class="frame mobile"><img src="${mobile}" alt="${markup(title)} em celular, ${name.toLowerCase()}"></div><figcaption>Celular · 390 px</figcaption></figure>
    </div></section>`;
  }));
  return `<article>
    <header><span>O REI</span><span>PROMPT 09 · GUIA VISUAL</span></header>
    <h1>${markup(title)}</h1>
    <p>${markup(note)}</p>
    <div class="comparisons">${views.join('')}</div>
    <footer><span>Capturas do jogo com saves de teste reproduzíveis.</span><span>${String(index + 1).padStart(2, '0')} / ${pages.length}</span></footer>
  </article>`;
}));

const report = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>O REI · guia visual do redesign</title>
<style>
  @page { size: 16in 9in; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #172136; background: #f0f3f7; font-family: Arial, sans-serif; }
  article { width: 1536px; height: 864px; padding: 46px 53px 33px; display: flex; flex-direction: column; page-break-after: always; }
  article:last-child { page-break-after: auto; }
  header, footer { display: flex; justify-content: space-between; align-items: center; color: #495972; font-size: 16px; }
  header { border-bottom: 1px solid #bcc6d5; padding-bottom: 13px; letter-spacing: .10em; font-weight: 700; }
  header span:first-child { color: #765616; font-size: 19px; letter-spacing: .17em; }
  h1 { margin: 23px 0 0; font-size: 50px; line-height: 1.15; letter-spacing: -.035em; }
  p { margin: 10px 0 24px; font-size: 18px; color: #40516a; }
  .comparisons { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; flex: 1; }
  .comparison { min-width: 0; border-top: 3px solid #6b7a90; }
  .comparison.after { border-color: #0d768d; }
  h2 { margin: 12px 0 13px; font-size: 21px; }
  .views { display: grid; grid-template-columns: minmax(0, 2.4fr) minmax(0, 1fr); gap: 11px; }
  figure { margin: 0; min-width: 0; }
  .frame { border: 1px solid #b7c3d2; background: #dfe6ef; border-radius: 8px; overflow: hidden; display: grid; place-items: start center; }
  .frame.desktop { aspect-ratio: 1280 / 850; }
  .frame.mobile { aspect-ratio: 390 / 844; }
  img { display: block; width: 100%; max-height: 100%; object-fit: contain; object-position: top; }
  figcaption { color: #495972; margin-top: 8px; font-size: 15px; }
  footer { border-top: 1px solid #bcc6d5; padding-top: 10px; }
</style></head><body>${comparisons.join('')}</body></html>`;

await mkdir(dirname(output), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1536, height: 864 } });
  await page.setContent(report, { waitUntil: 'load' });
  assert.equal(await page.locator('article').count(), pages.length);
  assert.ok(await page.locator('img').evaluateAll((images) => images.every((item) => item.complete && item.naturalWidth > 0)));
  await page.pdf({ path: output, printBackground: true, preferCSSPageSize: true });
  console.log(output);
} finally {
  await browser.close();
}
