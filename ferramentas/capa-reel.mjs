// Capa do Reel (1080×1920; o miolo 1080×1440 é o que aparece no grid do perfil): o título, o copo montado
// de verdade (print do montador em 2×, sem o fundo, com as etiquetas das camadas) e o logo.
//
//   npm run capa                       usa a receita "ninho" (Nuvem de Ninho)
//   npm run capa -- ideia=tropical     outra receita da casa (os ids dos combos do loja.ts)
//
// Precisa do npm run build (ou SITE_URL apontando pro npm run dev). Sai em videos/capa-reel.png.
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, ARGS_CHROME, abrirSite, servir } from './servidor.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1)]; }));
const IDEIA = args.ideia || 'ninho';
const TMP = path.join(RAIZ, 'videos', '.capa');
const SAIDA = path.join(RAIZ, 'videos', 'capa-reel.png');
const espera = (ms) => new Promise((pronto) => setTimeout(pronto, ms));

if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH.'); process.exit(1); }
await rm(TMP, { recursive: true, force: true });
await mkdir(TMP, { recursive: true });

const site = await abrirSite();
const arte = await servir();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
try {
  // 1. o copo: carrega a receita no montador e fotografa só a coluna do copo, sem o céu atrás
  console.log(`Montando a receita "${IDEIA}" no site…`);
  let page = await navegador.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(`${site.base}/?debug`, { waitUntil: 'networkidle0', timeout: 90000 });
  await espera(1500);
  await page.evaluate(() => {
    const el = document.querySelector('.estudio');
    window.__ceuroxo.lenis.scrollTo(el.getBoundingClientRect().top + window.scrollY - 30, { immediate: true, force: true });
  });
  await espera(1200);
  const achou = await page.evaluate((id) => { const b = document.querySelector(`[data-ideia="${id}"]`); b?.click(); return !!b; }, IDEIA);
  if (!achou) throw new Error(`Não achei a receita "${IDEIA}" (veja os ids em LOJA.combos)`);
  await espera(8000);                                  // as camadas caem uma atrás da outra
  await page.addStyleTag({ content: `
    html, body, .monte { background: transparent !important; }
    body::after, .estudio__ceu, .copo__vazio { display: none !important; }
    .estudio { background: none !important; box-shadow: none !important; }
  ` });
  await espera(300);
  await (await page.$('.copo')).screenshot({ path: path.join(TMP, 'copo.png'), omitBackground: true });
  await page.close();

  // 2. a capa
  console.log('Desenhando a capa…');
  page = await navegador.newPage();
  await page.setViewport({ width: 1080, height: 1920 });
  await page.goto(`${arte.base}/arte/reel.html?parte=capa&copo=/videos/.capa/copo.png`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => window.__pronto === true, { timeout: 30000 });
  await page.screenshot({ path: SAIDA });
  await page.close();
} finally {
  await navegador.close();
  site.close();
  arte.close();
}
await rm(TMP, { recursive: true, force: true });
console.log(`✓ ${path.relative(RAIZ, SAIDA)}`);
