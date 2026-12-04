// Gera as texturas de nuvem (public/midia/texturas/). Rodar de novo dá o mesmo desenho (semente fixa).
//   node ferramentas/gerar-texturas.mjs
// - nuvens.svg        faixa de nuvens do horizonte do hero (ladrilho 1800 de largura, repete em x)
// - nuvens-altas.svg  nuvens soltas no meio do céu do hero (no lugar das folhas de palmeira)
// - letra.svg         estampa de nuvens dentro das letras do "Batido no ponto."
// - nuvens.webp e nuvens-altas.webp: as duas primeiras já rasterizadas, pela metade do tamanho. É o que o
//   site usa: o desfoque do SVG (feGaussianBlur) era refeito pelo navegador a cada quadro da rolagem e
//   derrubava o fps (13 → 58 no desktop); nuvem desfocada esticada 2× fica igual.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { CHROME, ARGS_CHROME } from './servidor.mjs';

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'midia', 'texturas');

function semente(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (v) => v.toFixed(1);

// Nuvem solta: bolotas fundidas com base reta. (x, y) = meio da base, w = largura
function nuvem(x, y, w, fill, r) {
  const h = w * 0.42;
  let s = `<rect x="${f1(x - w / 2)}" y="${f1(y - h * 0.42)}" width="${f1(w)}" height="${f1(h * 0.42)}" rx="${f1(h * 0.21)}"/>`;
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const cx = x - w / 2 + w * (0.18 + 0.64 * k);
    const rr = h * (0.32 + 0.34 * Math.sin(Math.PI * k) + r() * 0.12);
    s += `<circle cx="${f1(cx)}" cy="${f1(y - h * 0.42)}" r="${f1(rr)}"/>`;
  }
  return `<g fill="${fill}">${s}</g>`;
}

// 1) horizonte: três camadas, com 500 px de "chão" sólido embaixo (o site.js sobe a camada com a rolagem)
{
  const r = semente(7), W = 1800, H = 1200;
  const camada = (base, n, rMin, rMax, fill, op) => {
    let s = `<g fill="${fill}" opacity="${op}"><rect x="-50" y="${base}" width="${W + 100}" height="${H - base + 40}"/>`;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.2 + r() * 0.6) * (W / n), rr = rMin + r() * (rMax - rMin);
      s += `<circle cx="${f1(x)}" cy="${f1(base + rr * 0.35)}" r="${f1(rr)}"/>`;
    }
    const rr = (rMin + rMax) / 2;   // a mesma bolota nas duas pontas: a emenda do ladrilho some
    return s + `<circle cx="0" cy="${base + rr * 0.4}" r="${rr}"/><circle cx="${W}" cy="${base + rr * 0.4}" r="${rr}"/></g>`;
  };
  const grad = (id, y1, y2, ...cores) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}">${cores.map((c, i) => `<stop offset="${i / (cores.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  writeFileSync(path.join(PASTA, 'nuvens.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<!-- Nuvens do horizonte do hero: três camadas (longe escura, meio lilás, perto rosada), bordas macias -->
<defs><filter id="m" x="-5%" y="-10%" width="110%" height="120%"><feGaussianBlur stdDeviation="7"/></filter>
${grad('longe', 200, 520, '#6A2C92', '#4A1A6E')}${grad('meio', 330, 640, '#C9A8FF', '#7A3E9E')}${grad('perto', 440, 760, '#FFE3F1', '#F4A8D6', '#A2509E')}</defs>
<g filter="url(#m)">${camada(300, 18, 50, 115, 'url(#longe)', 0.8)}${camada(420, 20, 48, 100, 'url(#meio)', 0.85)}${camada(540, 24, 42, 92, 'url(#perto)', 1)}</g></svg>`);
}

// 2) nuvens soltas no céu do hero: ladrilho 1600×1100 que repete nos dois sentidos. Mais densas nas
// laterais e em cima, ralas no meio (é onde fica o título e o pote).
{
  const r = semente(31), W = 1600, H = 1100;
  let longe = '', perto = '';
  // longe da borda do ladrilho: o desfoque passava do limite do SVG e a nuvem saía cortada reto
  for (let i = 0; i < 16; i++) {
    const w = 160 + r() * 240;
    let x = w / 2 + 40 + r() * (W - w - 80);
    if (Math.abs(x - W / 2) < 260 && r() < 0.7) x = Math.min(W - w / 2 - 40, Math.max(w / 2 + 40, x + (x < W / 2 ? -300 : 300)));
    const y = w * 0.5 + 60 + r() * (H - w * 0.5 - 120);
    const fill = r() < 0.5 ? 'url(#lilas)' : 'url(#rosa)';
    if (i % 3 === 0) longe += nuvem(x, y, w * 0.7, fill, r);
    else perto += nuvem(x, y, w, fill, r);
  }
  writeFileSync(path.join(PASTA, 'nuvens-altas.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<!-- Nuvens soltas no céu do hero (no lugar das folhas de palmeira): duas profundidades, borda macia -->
<defs>
<filter id="longe" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="10"/></filter>
<filter id="perto" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="3.5"/></filter>
<linearGradient id="lilas" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9DDFF"/><stop offset="1" stop-color="#9C72D6"/></linearGradient>
<linearGradient id="rosa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE6F2"/><stop offset="1" stop-color="#C46AAE"/></linearGradient>
</defs>
<g filter="url(#longe)" opacity=".45">${longe}</g>
<g filter="url(#perto)" opacity=".7">${perto}</g></svg>`);
}

// 3) estampa dentro das letras: rosa com nuvens claras e lilases (a letra continua rosa, a palavra se lê)
{
  const r = semente(5), W = 900, H = 900;
  let s = '';
  for (let i = 0; i < 14; i++) {
    const x = r() * W, y = 60 + r() * (H - 60), w = 120 + r() * 200;
    const fill = r() < 0.6 ? '#FFD4E8' : '#C9B0FF';
    s += nuvem(x, y, w, fill, r);
    if (x + w / 2 > W) s += nuvem(x - W, y, w, fill, r);
    if (x - w / 2 < 0) s += nuvem(x + W, y, w, fill, r);
  }
  writeFileSync(path.join(PASTA, 'letra.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#FFA6CF"/>${s}</svg>`);
}
// 4) WEBP pela metade (Chrome desenha o SVG num canvas e codifica)
{
  const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
  const page = await navegador.newPage();
  for (const nome of ['nuvens', 'nuvens-altas']) {
    const svg = readFileSync(path.join(PASTA, `${nome}.svg`), 'utf8');
    const base64 = await page.evaluate(async (texto) => {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(texto)}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth / 2;
      c.height = img.naturalHeight / 2;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', 0.86).split(',')[1];
    }, svg);
    writeFileSync(path.join(PASTA, `${nome}.webp`), Buffer.from(base64, 'base64'));
  }
  await navegador.close();
}
console.log('texturas de nuvem geradas em', PASTA);
