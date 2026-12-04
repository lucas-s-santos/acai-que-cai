// Prints do site em cada cena (as poses do pote no hero + cada seção), no desktop e no celular.
// Serve pra conferir o layout depois de mexer e pra galeria do case no portfólio.
//
//   npm run prints                  desktop (1440×900) e celular (390×844) · precisa do npm run build
//   SITE_URL=http://localhost:3000 npm run prints    usa o servidor que já está aberto (npm run dev)
//   npm run prints -- celular       só um dos dois
//   npm run prints -- desktop 05    só as cenas cujo nome começa com "05"
//
// Saem em prints/<tela>/<cena>.png
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, abrirSite, ARGS_CHROME } from './servidor.mjs';

const TELAS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  celular: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

// hero: ponto p (0..1) da jornada do pote · sel: seção, com y = fração da altura dela já rolada
// clicar: seletores clicados em ordem antes do print (montar um açaí, abrir a sacola) · espera: ms
// tela: só nessa tela (o menu de tela cheia só existe no celular)
const CENAS = [
  ['01-abertura', { hero: 0 }],
  ['02-origem', { hero: 0.33 }],
  ['03-oficio', { hero: 0.57 }],
  ['04-tampa', { hero: 0.655 }],
  ['05-queda', { hero: 0.95 }],
  ['06-montador', { sel: '#monte', y: 0 }],
  ['07-copo-vazio', { sel: '.estudio', y: 0 }],
  // o exemplo de sempre: açaí, leite condensado, açaí, Ninho, açaí e morango por cima
  ['08-copo-montado', { sel: '.estudio', y: 0, clicar: ['[data-item="puro"]', '[data-aba="caldas"]', '[data-item="leite-condensado"]', '[data-aba="acai"]', '[data-item="puro"]', '[data-aba="cremes"]', '[data-item="leite-em-po"]', '[data-aba="acai"]', '[data-item="puro"]', '[data-aba="frutas"]', '[data-item="morango"]'], espera: 8000 }],
  ['09-tigela', { sel: '.estudio', y: 0, clicar: ['[data-montador-limpar]', '[data-tamanho="tigela"]', '[data-aba="acai"]', '[data-item="cupuacu"]', '[data-aba="frutas"]', '[data-item="kiwi"]', '[data-aba="acai"]', '[data-item="puro"]', '[data-aba="caldas"]', '[data-item="nutella"]', '[data-aba="crocantes"]', '[data-item="confete"]'], espera: 7000 }],
  ['15-ideia', { sel: '.estudio', y: 0, clicar: ['[data-ideia="tropical"]'], espera: 6000 }],
  ['16-menu', { hero: 0, clicar: ['.cabecalho__menu'], espera: 1200, tela: 'celular' }],
  ['10-queridinhos', { sel: '#queridinhos', y: 0.12 }],
  ['11-jeito', { sel: '#jeito', y: 0.05 }],
  ['12-onde', { sel: '#onde', y: 0 }],
  ['13-sacola', { sel: '#queridinhos', y: 0.3, clicar: ['[data-combo-pedir]', '.flutuante--pedido'], espera: 1400 }],
  ['14-rodape', { sel: '.rodape', y: 0.45 }],
];

const args = process.argv.slice(2);
const telas = Object.keys(TELAS).filter((t) => !args.some((a) => TELAS[a]) || args.includes(t));
const filtro = args.filter((a) => !TELAS[a]);
const cenas = CENAS.filter(([nome]) => !filtro.length || filtro.some((f) => nome.startsWith(f)));
if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH.'); process.exit(1); }

const espera = (ms) => new Promise((pronto) => setTimeout(pronto, ms));
const servidor = await abrirSite();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
try {
  for (const tela of telas) {
    const pasta = path.join(RAIZ, 'prints', tela);
    await mkdir(pasta, { recursive: true });
    const page = await navegador.newPage();
    page.on('pageerror', (e) => console.warn(`  [${tela}] erro na página:`, e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') console.warn(`  [${tela}] console:`, m.text()); });
    await page.setViewport(TELAS[tela]);
    await page.goto(`${servidor.base}/?debug`, { waitUntil: 'networkidle0', timeout: 90000 });
    await page.waitForFunction(() => document.documentElement.matches('.pote-ok, .sem-pote'), { timeout: 30000 }).catch(() => {});
    await espera(3800);                                   // entrada do título
    for (const [nome, cena] of cenas) {
      if (cena.tela && cena.tela !== tela) continue;
      await page.evaluate((c) => {
        document.querySelector('dialog[open]')?.close();       // a sacola da cena anterior
        const { lenis, estadoPote } = window.__ceuroxo;
        let y;
        if ('hero' in c) {
          const st = estadoPote.gatilhoHero;
          y = st.start + c.hero * (st.end - st.start);
        } else {
          const el = document.querySelector(c.sel);
          y = el.getBoundingClientRect().top + window.scrollY + c.y * el.offsetHeight;
        }
        lenis.scrollTo(Math.max(0, y), { immediate: true, force: true });
      }, cena);
      await espera(1600);                                 // scrub, contadores e textos assentarem
      for (const alvo of cena.clicar || []) {
        await page.evaluate((s) => document.querySelector(s)?.click(), alvo);
        await espera(350);
      }
      await espera(cena.espera || 1000);
      await page.screenshot({ path: path.join(pasta, `${nome}.png`) });
      console.log(`  ✓ prints/${tela}/${nome}.png`);
    }
    await page.close();
  }
} finally {
  await navegador.close();
  servidor.close();
}
