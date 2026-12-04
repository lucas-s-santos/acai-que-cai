// Monta o Reel do portfólio no formato de sempre do Lucas (1080×1920, 30 fps):
//   [selfie com o comentário do cliente em cima] → [o site rodando numa janela de navegador, no céu da
//   marca, com o nome, o progresso, o logo e a pilha de tecnologias] → [E aí, gostaram?]
//
//   npm run reel                                  sem selfie (começa direto no site)
//   npm run reel -- selfie=C:/caminho/clip.mov    com a selfie (os primeiros 7 s; selfie=clip.mov:5.5 escolhe quanto)
//   npm run reel -- selfie=clip.mov cortes=21.2-23.6,25-26,27.4-29.6
//                                                 a abertura picotada, como nos outros Reels: só esses trechos
//                                                 do vídeo bruto (em segundos), um colado no outro
//   npm run reel -- url=meudominio.com.br         o endereço que aparece na barra da janela
//
// A selfie entra sem o som do quarto (o Reel leva música, escolhida no Instagram). Da selfie pro site,
// o açaí escorre de cima pra baixo cobrindo a tela; do site pro fim, um fade.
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

if (!existsSync(SITE)) { console.error('Falta a gravação do site: rode "npm run video -- vitrine" antes.'); process.exit(1); }
if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH.'); process.exit(1); }
let selfie = null;
let cortes = [];                          // [início, fim] no vídeo bruto, em segundos
if (args.selfie) {
  const m = String(args.selfie).match(/^(.*?)(?::(\d+(?:\.\d+)?))?$/);
  selfie = path.resolve(m[1]);
  if (!existsSync(selfie)) { console.error('Não achei a selfie:', selfie); process.exit(1); }
  const total = duracao(selfie);
  cortes = args.cortes
    ? String(args.cortes).split(',').map((c) => c.split('-').map(Number)).map(([a, b]) => [Math.max(0, a), Math.min(total, b)])
    : [[0, Math.min(total, m[2] ? parseFloat(m[2]) : 7)]];
  if (cortes.some(([a, b]) => !(b > a))) { console.error('Corte inválido em', args.cortes); process.exit(1); }
}
const ESCORRE_S = 0.8, FADE_S = 0.5;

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
  const dur = cortes.reduce((t, [a, b]) => t + b - a, 0);
  console.log(`Selfie (${cortes.length} ${cortes.length === 1 ? 'trecho' : 'trechos'}, ${dur.toFixed(1)} s)…`);
  const trechos = cortes.map(([a, b], k) => `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[t${k}]`);
  await ffmpeg([
    '-i', selfie,
    '-loop', '1', '-framerate', String(FPS), '-i', path.join(TMP, 'comentario.png'),
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    '-filter_complex', [
      ...trechos,
      `${cortes.map((_, k) => `[t${k}]`).join('')}concat=n=${cortes.length}:v=1:a=0[corrido]`,
      `[corrido]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=${FPS}[v0]`,
      // o comentário entra com um fade rapidinho, como notificação, e fica até o açaí escorrer
      '[1:v]format=rgba,fade=in:st=0.35:d=0.3:alpha=1[c]',
      '[v0][c]overlay=0:0:shortest=1,format=yuv420p[v]',
    ].join(';'),
    '-map', '[v]', '-map', '2:a', '-t', String(dur), '-r', String(FPS),
    '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-c:a', 'aac', '-b:a', '128k', path.join(TMP, 'abertura.mp4'),
  ]);
  partes.push(path.join(TMP, 'abertura.mp4'));
}
partes.push(path.join(TMP, 'meio.mp4'), path.join(TMP, 'fim.mp4'));

// ---------- 5. tudo junto ----------
// Selfie → site: o açaí escorre de cima cobrindo a selfie (borda com gotas penduradas, uma faixa roxo
// açaí na frente) e o site aparece atrás. Site → fim: fade. As contas são em fração da tela (u, v),
// então valem pra todos os planos de cor. No xfade, P vai de 1 a 0: q = 1 − P é o quanto já cobriu.
console.log('Juntando…');
const duracoes = partes.map(duracao);
const GOTAS = 'st(0,1-P);st(1,X/W);st(2,Y/H);'
  + 'st(3,0.025*(1+sin(ld(1)*23))+0.11*pow(max(0,sin(ld(1)*11+0.7)),14)+0.075*pow(max(0,sin(ld(1)*17+2.1)),18)+0.05*pow(max(0,sin(ld(1)*29+4)),20));'
  + 'st(4,ld(0)*1.32-0.32+ld(3));'
  // gbrp: plano 0 = G, 1 = B, 2 = R · roxo açaí #3E1147
  + 'if(lt(ld(2),ld(4)-0.03),B,if(lt(ld(2),ld(4)),if(eq(PLANE,0),17,if(eq(PLANE,1),71,62)),A))';
const filtros = partes.map((_, i) => `[${i}:v]fps=${FPS},format=gbrp,settb=AVTB,setpts=PTS-STARTPTS[p${i}]`);
let atual = 'p0', fimAtual = duracoes[0];
for (let i = 1; i < partes.length; i++) {
  const escorre = selfie && i === 1;
  const d = escorre ? ESCORRE_S : FADE_S;
  const saida = `x${i}`;
  filtros.push(escorre
    ? `[${atual}][p${i}]xfade=transition=custom:duration=${d}:offset=${(fimAtual - d).toFixed(3)}:expr='${GOTAS}'[${saida}]`
    : `[${atual}][p${i}]xfade=transition=fade:duration=${d}:offset=${(fimAtual - d).toFixed(3)}[${saida}]`);
  fimAtual += duracoes[i] - d;
  atual = saida;
}
filtros.push(`[${atual}]format=yuv420p[v]`);
await ffmpeg([...partes.flatMap((p) => ['-i', p]), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
  '-filter_complex', filtros.join(';'), '-map', '[v]', '-map', `${partes.length}:a`, '-t', fimAtual.toFixed(3), '-r', String(FPS),
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', SAIDA]);
await rm(TMP, { recursive: true, force: true });
await writeFile(path.join(PASTA, 'LEIA.txt'), `ceu-roxo-reel.mp4: o Reel pronto (${selfie ? 'com' : 'sem'} a selfie). Sem música: escolha no Instagram.\ncomentario.png: o comentário do cliente (1080×1920, fundo transparente), pra abertura no CapCut.\n`);
console.log(`✓ ${path.relative(RAIZ, SAIDA)} (${duracao(SAIDA).toFixed(1)} s)`);
