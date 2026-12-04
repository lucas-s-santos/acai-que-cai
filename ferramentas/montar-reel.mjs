// Monta o Reel do portfólio no formato de sempre do Lucas (1080×1920, 30 fps):
//   [selfie com o comentário do cliente em cima] → [o site rodando numa janela de navegador, no céu da
//   marca, com o nome, o progresso, o logo e a pilha de tecnologias] → [E aí, gostaram?]
//
//   npm run reel                                  sem selfie (começa direto no site)
//   npm run reel -- selfie=C:/caminho/clip.mov    com a selfie (usa até 7 s; selfie=clip.mov:5.5 escolhe quanto)
//   npm run reel -- url=meudominio.com.br         o endereço que aparece na barra da janela
//
// Precisa da gravação do site antes: npm run video -- vitrine (videos/ceu-roxo-desktop-vitrine.mp4).
// O layout das peças mora em arte/reel.html. Sai em videos/ceu-roxo-reel.mp4 (sem música: põe no Instagram)
// e o comentário sozinho em videos/comentario.png, pra quem preferir montar a abertura no CapCut.
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, ARGS_CHROME, servir } from './servidor.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1)]; }));
const URL_SITE = args.url || process.env.REEL_URL || 'acai-que-cai.vercel.app';
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';
const FPS = 30;
const PASTA = path.join(RAIZ, 'videos');
const TMP = path.join(PASTA, '.reel');
const SITE = path.join(PASTA, 'ceu-roxo-desktop-vitrine.mp4');
const SAIDA = path.join(PASTA, 'ceu-roxo-reel.mp4');
const FIM_S = 4.2;
// geometria da arte/reel.html (px do quadro 1080×1920)
const CONTEUDO = { x: 42, y: 566, w: 996, h: 622, raio: 16 };
const TRILHO = { x: 170, y: 1242, w: 740 };

const ffmpeg = (argumentos) => new Promise((pronto, falhou) => {
  const p = spawn(FFMPEG, ['-y', '-loglevel', 'error', ...argumentos], { stdio: ['ignore', 'ignore', 'pipe'] });
  let erro = '';
  p.stderr.on('data', (d) => { erro += d; });
  p.on('error', falhou);
  p.on('close', (c) => (c === 0 ? pronto() : falhou(new Error(erro.slice(-2000)))));
});
const duracao = (arquivo) => parseFloat(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arquivo]).toString());
const temAudio = (arquivo) => execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', arquivo]).toString().trim() !== '';

if (!existsSync(SITE)) { console.error('Falta a gravação do site: rode "npm run video -- vitrine" antes.'); process.exit(1); }
if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH.'); process.exit(1); }
let selfie = null, selfieS = 7;
if (args.selfie) {
  const m = String(args.selfie).match(/^(.*?)(?::(\d+(?:\.\d+)?))?$/);
  selfie = path.resolve(m[1]);
  if (m[2]) selfieS = parseFloat(m[2]);
  if (!existsSync(selfie)) { console.error('Não achei a selfie:', selfie); process.exit(1); }
  selfieS = Math.min(selfieS, duracao(selfie));
}

await rm(TMP, { recursive: true, force: true });
await mkdir(path.join(TMP, 'fim'), { recursive: true });

// ---------- 1. as peças (Chrome) ----------
console.log('Desenhando as peças…');
const servidor = await servir();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
try {
  const abrir = async (parte) => {
    const page = await navegador.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await page.goto(`${servidor.base}/arte/reel.html?parte=${parte}&url=${encodeURIComponent(URL_SITE)}`, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForFunction(() => window.__pronto === true, { timeout: 30000 });
    return page;
  };
  let page = await abrir('frente');
  await page.screenshot({ path: path.join(TMP, 'frente.png') });
  await page.close();
  page = await abrir('icone');
  await (await page.$('[data-parte="icone"]')).screenshot({ path: path.join(TMP, 'icone.png'), omitBackground: true });
  await page.close();
  page = await abrir('comentario');
  await page.screenshot({ path: path.join(TMP, 'comentario.png'), omitBackground: true });
  await page.screenshot({ path: path.join(PASTA, 'comentario.png'), omitBackground: true });
  await page.close();
  // máscara do conteúdo: cantos de baixo redondos (os de cima ficam embaixo da barra da janela)
  page = await navegador.newPage();
  await page.setViewport({ width: CONTEUDO.w, height: CONTEUDO.h });
  await page.setContent(`<body style="margin:0;background:#000"><div style="width:${CONTEUDO.w}px;height:${CONTEUDO.h}px;background:#fff;border-radius:0 0 ${CONTEUDO.raio}px ${CONTEUDO.raio}px"></div></body>`);
  await page.screenshot({ path: path.join(TMP, 'mascara.png') });
  await page.close();
  // o fim, quadro a quadro (as animações de CSS pausadas e empurradas na mão)
  page = await abrir('fim');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
  const n = Math.round(FIM_S * FPS);
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => document.getAnimations().forEach((a) => { a.currentTime = t; }), (i * 1000) / FPS);
    await page.screenshot({ path: path.join(TMP, 'fim', `${String(i).padStart(4, '0')}.png`) });
  }
  await page.close();
} finally {
  await navegador.close();
  servidor.close();
}

// ---------- 2. o site na janela ----------
const D = duracao(SITE);
console.log(`Site na janela (${D.toFixed(1)} s)…`);
const icone = { w: 96 + 12 };  // a arte tem 96 px + 6 px de folga de cada lado
await ffmpeg([
  '-loop', '1', '-framerate', String(FPS), '-i', path.join(TMP, 'frente.png'),
  '-i', SITE,
  '-loop', '1', '-i', path.join(TMP, 'mascara.png'),
  '-loop', '1', '-i', path.join(TMP, 'icone.png'),
  '-f', 'lavfi', '-i', `color=c=0xFFF3EC:s=${TRILHO.w}x4:r=${FPS}`,
  '-f', 'lavfi', '-i', `color=c=black@0.0:s=${TRILHO.w}x4:r=${FPS},format=rgba`,
  '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
  '-filter_complex', [
    `[1:v]fps=${FPS},scale=${CONTEUDO.w}:${CONTEUDO.h}:flags=lanczos,format=yuva420p[s0]`,
    `[2:v]format=gray,scale=${CONTEUDO.w}:${CONTEUDO.h}[m]`,
    '[s0][m]alphamerge[s]',
    `[0:v][s]overlay=${CONTEUDO.x}:${CONTEUDO.y}[a]`,
    // o trilho enche junto com o vídeo: a barra cheia desliza pra dentro de uma faixa transparente do tamanho do trilho
    `[5:v][4:v]overlay=x='-${TRILHO.w}+${TRILHO.w}*min(t/${D},1)':y=0[cheio]`,
    `[a][cheio]overlay=${TRILHO.x}:${TRILHO.y - 2}[b]`,
    `[b][3:v]overlay=x='${TRILHO.x}+${TRILHO.w}*min(t/${D},1)-overlay_w/2':y=${TRILHO.y}-overlay_h/2,format=yuv420p[v]`,
  ].join(';'),
  '-map', '[v]', '-map', '6:a', '-t', String(D), '-r', String(FPS),
  '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-c:a', 'aac', '-b:a', '128k', path.join(TMP, 'meio.mp4'),
]);

// ---------- 3. o fim ----------
console.log('Fim…');
await ffmpeg([
  '-framerate', String(FPS), '-i', path.join(TMP, 'fim', '%04d.png'),
  '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
  '-map', '0:v', '-map', '1:a', '-t', String(FIM_S), '-r', String(FPS),
  '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', path.join(TMP, 'fim.mp4'),
]);

// ---------- 4. a selfie com o comentário ----------
const partes = [];
if (selfie) {
  console.log(`Selfie (${selfieS.toFixed(1)} s)…`);
  const audio = temAudio(selfie);
  await ffmpeg([
    '-i', selfie,
    '-loop', '1', '-framerate', String(FPS), '-i', path.join(TMP, 'comentario.png'),
    ...(audio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']),
    '-filter_complex', [
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=${FPS}[v0]`,
      // o comentário entra com um fade rapidinho, como notificação
      '[1:v]format=rgba,fade=in:st=0.35:d=0.3:alpha=1[c]',
      '[v0][c]overlay=0:0,format=yuv420p[v]',
    ].join(';'),
    '-map', '[v]', '-map', audio ? '0:a' : '2:a', '-t', String(selfieS), '-r', String(FPS),
    '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', path.join(TMP, 'abertura.mp4'),
  ]);
  partes.push(path.join(TMP, 'abertura.mp4'));
}
partes.push(path.join(TMP, 'meio.mp4'), path.join(TMP, 'fim.mp4'));

// ---------- 5. tudo junto ----------
console.log('Juntando…');
const entradas = partes.flatMap((p) => ['-i', p]);
const filtro = partes.map((_, i) => `[${i}:v][${i}:a]`).join('') + `concat=n=${partes.length}:v=1:a=1[v][a]`;
await ffmpeg([...entradas, '-filter_complex', filtro, '-map', '[v]', '-map', '[a]', '-r', String(FPS),
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', SAIDA]);
await rm(TMP, { recursive: true, force: true });
await writeFile(path.join(PASTA, 'LEIA.txt'), `ceu-roxo-reel.mp4: o Reel pronto (${selfie ? 'com' : 'sem'} a selfie). Sem música: escolha no Instagram.\ncomentario.png: o comentário do cliente (1080×1920, fundo transparente), pra abertura no CapCut.\n`);
console.log(`✓ ${path.relative(RAIZ, SAIDA)} (${duracao(SAIDA).toFixed(1)} s)`);
