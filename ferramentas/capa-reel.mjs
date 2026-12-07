// Capa do Reel no padrão dos outros projetos (Torra Serrana, Canhoto, Invitly): a mesma "frente" do
// vídeo, parada, com o hero do site na janela do navegador, a Nuvinha no começo do trilho, o logo e a
// pilha de tecnologias. 1080×1920; o miolo 1080×1440 é o que aparece no grid do perfil.
//
//   npm run capa                     precisa do npm run build (ou SITE_URL apontando pro npm run dev)
//   npm run capa -- url=meusite.com  o endereço que aparece na barra da janela
//
// Sai em videos/capa-reel.png.
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, ARGS_CHROME, abrirSite, servir } from './servidor.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1)]; }));
const URL_SITE = args.url || process.env.REEL_URL || 'acai-que-cai.vercel.app';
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
  // 1. o hero do site, do jeito que entra na janela do vídeo (1440×900, sem os botões flutuantes)
  console.log('Fotografando o hero do site…');
  let page = await navegador.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(`${site.base}/`, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction(() => document.documentElement.matches('.pote-ok, .sem-pote'), { timeout: 30000 }).catch(() => {});
  await espera(4500);                                   // a entrada do título e o pote assentarem
  await page.addStyleTag({ content: '.flutuantes { display: none !important; }' });
  await espera(200);
  await page.screenshot({ path: path.join(TMP, 'hero.png') });
  await page.close();

  // 2. a capa
  console.log('Desenhando a capa…');
  page = await navegador.newPage();
  await page.setViewport({ width: 1080, height: 1920 });
  await page.goto(`${arte.base}/arte/reel.html?parte=capa&quadro=/videos/.capa/hero.png&url=${encodeURIComponent(URL_SITE)}`, { waitUntil: 'networkidle0', timeout: 60000 });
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
