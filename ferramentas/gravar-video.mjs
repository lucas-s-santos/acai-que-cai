// Grava o vídeo do site (Reels / portfólio) quadro a quadro, num relógio VIRTUAL: o script controla o
// tempo da página (requestAnimationFrame, timers, performance.now e as animações de CSS) e avança
// 1/60 s por vez, tirando um print a cada 2 passos. Resultado: 30 fps cravados e lisos, sem quadro
// perdido, mesmo que cada print demore bem mais que 33 ms. Depois o ffmpeg junta tudo em MP4.
//
//   npm run video                       Reel 1080×1920: hero + montando um açaí no montador (~45 s)
//   npm run video -- hero               só o hero (~25 s)
//   npm run video -- inteiro            a página inteira
//   npm run video -- desktop            1920×1080 (portfólio); combina com hero/inteiro
//   npm run video -- vitrine            1440×900, ligeiro (~33 s): a tela que entra na janela do Reel
//                                       do portfólio (npm run reel monta o resto)
//
// Sai em videos/. Precisa do ffmpeg no PATH (ou FFMPEG_PATH) e do npm run build (ou SITE_URL apontando pro npm run dev).
import { mkdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, abrirSite, ARGS_CHROME } from './servidor.mjs';

const args = process.argv.slice(2);
const vitrine = args.includes('vitrine');
const desktop = args.includes('desktop') || vitrine;
const modo = vitrine ? 'vitrine' : args.includes('inteiro') ? 'inteiro' : args.includes('hero') ? 'hero' : 'reels';
const FPS = 30;
const PASSO = 1000 / 60;                 // ms virtuais por passo (o pote acha que roda a 60 fps)
// celular: 432×768 CSS × 2.5 = 1080×1920 · desktop: 1920×1080 × 1 · vitrine: 1440×900 (16:10, a janela do Reel)
const TELA = vitrine
  ? { width: 1440, height: 900, deviceScaleFactor: 1 }
  : desktop
    ? { width: 1920, height: 1080, deviceScaleFactor: 1 }
    : { width: 432, height: 768, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true };
const nome = `ceu-roxo-${desktop ? 'desktop' : 'celular'}-${modo}`;
const pastaQuadros = path.join(RAIZ, 'videos', `.quadros-${nome}`);
const saida = path.join(RAIZ, 'videos', `${nome}.mp4`);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

// Relógio virtual, instalado antes de qualquer script da página. Até __virtualizar() tudo roda em
// tempo real (carregar o three, compilar shader, baixar fonte); depois, só anda com __avancar(ms).
function relogioVirtual() {
  const real = {
    now: performance.now.bind(performance), date: Date.now,
    raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window),
    st: window.setTimeout.bind(window), ct: window.clearTimeout.bind(window),
    si: window.setInterval.bind(window), ci: window.clearInterval.bind(window),
  };
  let virtual = false, agora = 0, base = 0, seq = 1e7;
  const fila = new Map();
  const timers = new Map();
  window.__poteDprMax = 2.5;
  performance.now = () => (virtual ? agora : real.now());
  Date.now = () => (virtual ? base + agora : real.date());
  window.requestAnimationFrame = (cb) => { if (!virtual) return real.raf(cb); const id = ++seq; fila.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { if (!fila.delete(id)) real.caf(id); };
  window.setTimeout = (cb, ms, ...a) => { if (!virtual) return real.st(cb, ms, ...a); const id = ++seq; timers.set(id, { t: agora + (+ms || 0), cb, a }); return id; };
  window.clearTimeout = (id) => { if (!timers.delete(id)) real.ct(id); };
  window.setInterval = (cb, ms, ...a) => { if (!virtual) return real.si(cb, ms, ...a); const id = ++seq; timers.set(id, { t: agora + Math.max(1, +ms || 0), cb, a, rep: Math.max(1, +ms || 0) }); return id; };
  window.clearInterval = (id) => { if (!timers.delete(id)) real.ci(id); };
  window.__virtualizar = () => { agora = real.now(); base = real.date() - agora; virtual = true; };
  window.__avancar = (dt) => {
    const alvo = agora + dt;
    for (let guarda = 0; guarda < 5000; guarda++) {           // timers vencidos, na ordem
      let id = null, t = null;
      for (const [k, v] of timers) if (v.t <= alvo && (!t || v.t < t.t)) { id = k; t = v; }
      if (!t) break;
      agora = Math.max(agora, t.t);
      if (t.rep) t.t += t.rep; else timers.delete(id);
      try { if (typeof t.cb === 'function') t.cb(...t.a); } catch (e) { console.error(e); }
    }
    agora = alvo;
    // animações e transições de CSS (estrelas, nuvens, cabeçalho): pausadas e empurradas no mesmo passo
    for (const an of document.getAnimations()) {
      if (!an.__virtual) { an.__virtual = true; an.pause(); }
      an.currentTime = (an.currentTime || 0) + dt;
    }
    const cbs = [...fila.values()];
    fila.clear();
    for (const cb of cbs) { try { cb(agora); } catch (e) { console.error(e); } }
  };
}

const ffmpeg = (argumentos) => new Promise((pronto, falhou) => {
  const p = spawn(FFMPEG, argumentos, { stdio: ['ignore', 'ignore', 'pipe'] });
  let erro = '';
  p.stderr.on('data', (d) => { erro += d; });
  p.on('error', falhou);
  p.on('close', (c) => (c === 0 ? pronto() : falhou(new Error(erro.slice(-1500)))));
});

if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH.'); process.exit(1); }
await rm(pastaQuadros, { recursive: true, force: true });
await mkdir(pastaQuadros, { recursive: true });

const servidor = await abrirSite();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
try {
  const page = await navegador.newPage();
  page.on('pageerror', (e) => console.warn('  erro na página:', e.message));
  await page.setViewport(TELA);
  await page.evaluateOnNewDocument(relogioVirtual);
  const url = `${servidor.base}/?video${modo === 'inteiro' ? '' : `=${modo}`}&limpo&gravador`;
  console.log(`Gravando ${nome} (${TELA.width * TELA.deviceScaleFactor}×${TELA.height * TELA.deviceScaleFactor})…`);
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.__videoPronto === true, { timeout: 60000 });
  await new Promise((pronto) => setTimeout(pronto, 600));   // primeiros quadros do pote em tempo real
  await page.evaluate(() => { window.__virtualizar(); window.__gravar(); });

  const LIMITE = (modo === 'inteiro' ? 240 : 90) * FPS;     // trava de segurança (s × fps)
  let quadro = 0, fim = 0;
  const t0 = Date.now();
  while (quadro < LIMITE) {
    await page.evaluate((dt) => { window.__avancar(dt); window.__avancar(dt); }, PASSO);
    const arquivo = path.join(pastaQuadros, `${String(quadro).padStart(5, '0')}.jpg`);
    await page.screenshot({ path: arquivo, type: 'jpeg', quality: 92 });
    quadro++;
    if (quadro % FPS === 0) process.stdout.write(`\r  ${quadro / FPS} s de vídeo (${((Date.now() - t0) / 1000).toFixed(0)} s reais)`);
    if (!fim && await page.evaluate(() => window.__videoFim === true)) fim = quadro;
    if (fim && quadro - fim > FPS * 0.5) break;
  }
  console.log(`\n  ${quadro} quadros. Montando o MP4…`);
  await ffmpeg(['-y', '-framerate', String(FPS), '-i', path.join(pastaQuadros, '%05d.jpg'),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', saida]);
  await rm(pastaQuadros, { recursive: true, force: true });
  console.log(`  ✓ ${path.relative(RAIZ, saida)}`);
} finally {
  await navegador.close();
  servidor.close();
}
