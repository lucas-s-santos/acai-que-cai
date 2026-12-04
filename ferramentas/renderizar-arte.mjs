// Gera as imagens da marca a partir das páginas em arte/ (HTML + SVG + fontes do Google), usando o
// Chrome (ou Edge) instalado na máquina. Nada aqui é desenhado à mão em programa de imagem: mudou o
// logo, a cor ou um texto do rótulo, roda de novo e o pote 3D já sai com a arte nova.
//
//   npm run arte                      gera tudo
//   npm run arte -- rotulo tampa      só essas peças (nomes da lista PECAS)
//
// A ordem importa: o rótulo e a tampa usam o logo; os renders do pote usam rótulo, tampa e fundo.
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { RAIZ, CHROME, servir, ARGS_CHROME } from './servidor.mjs';

const PECAS = {
  logo: { pagina: 'arte/logo.html', saida: 'midia/marca/logo-nuvem.png', elemento: '#arte' },
  'logo-roxo': { pagina: 'arte/logo.html?cor=roxo', saida: 'midia/marca/logo-roxo.png', elemento: '#arte' },
  icone: { pagina: 'arte/icone.html', saida: 'midia/marca/icone-180.png', w: 180, h: 180, fundo: true },
  rotulo: { pagina: 'arte/rotulo.html', saida: 'midia/pote/rotulo.webp', w: 4096, h: 1100, fundo: true },
  // o mesmo rótulo pela metade: é o que o pote usa no celular (subir o de 4096 pra GPU travava a carga)
  'rotulo-2k': { pagina: 'arte/rotulo.html', saida: 'midia/pote/rotulo-2k.webp', w: 4096, h: 1100, escala: 0.5, fundo: true },
  tampa: { pagina: 'arte/tampa.html', saida: 'midia/pote/tampa.webp', w: 1024, h: 1024 },
  fundo: { pagina: 'arte/fundo.html', saida: 'midia/pote/fundo.webp', w: 1024, h: 1024 },
  'selo-puro': { pagina: 'arte/selo-puro.html', saida: 'midia/marca/selo-puro.png', w: 600, h: 600 },
  'selo-colheita': { pagina: 'arte/selo-colheita.html', saida: 'midia/marca/selo-colheita.png', w: 450, h: 610 },
  // renders do próprio pote 3D (fundo transparente, recortados no contorno): reserva sem WebGL,
  // imagem de compartilhamento e material pra montar post no Canva
  'pote-fechado': { pagina: 'arte/estudio-pote.html?p=0', saida: 'midia/pote-fechado.png', w: 1000, h: 1000, escala: 2, elemento: '#saida', espera: '__pronto' },
  'pote-aberto': { pagina: 'arte/estudio-pote.html?p=0.665', saida: 'midia/pote-aberto.png', w: 1000, h: 1000, escala: 2, elemento: '#saida', espera: '__pronto' },
  'pote-costas': { pagina: 'arte/estudio-pote.html?p=0.29', saida: 'midia/pote-costas.png', w: 1000, h: 1000, escala: 2, elemento: '#saida', espera: '__pronto' },
  'nuvinha-pote': { pagina: 'arte/nuvinha-pote.html', saida: 'midia/nuvinha-pote.webp', w: 1100, h: 1320 },
};

async function renderizar(navegador, base, nome, peca) {
  const page = await navegador.newPage();
  page.on('pageerror', (e) => console.warn(`  [${nome}] erro na página:`, e.message));
  await page.setViewport({ width: peca.w || 1600, height: peca.h || 1000, deviceScaleFactor: peca.escala || 1 });
  await page.goto(`${base}/${peca.pagina}`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  if (peca.espera) await page.waitForFunction((v) => window[v] === true, { timeout: 60000 }, peca.espera);
  const tipo = peca.saida.endsWith('.webp') ? 'webp' : 'png';
  const opcoes = { type: tipo, omitBackground: !peca.fundo, ...(tipo === 'webp' ? { quality: 90 } : {}) };
  const alvo = peca.elemento ? await page.$(peca.elemento) : page;
  const dados = await alvo.screenshot(opcoes);
  const destino = path.join(RAIZ, 'public', peca.saida);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, dados);
  const caixa = peca.elemento ? await alvo.boundingBox() : { width: peca.w, height: peca.h };
  console.log(`  ✓ ${peca.saida}  (${Math.round(caixa.width)}×${Math.round(caixa.height)})`);
  await page.close();
}

const pedidas = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const nomes = pedidas.length ? pedidas : Object.keys(PECAS);
const desconhecidas = nomes.filter((n) => !PECAS[n]);
if (desconhecidas.length) { console.error('Peça desconhecida:', desconhecidas.join(', '), '\nPeças:', Object.keys(PECAS).join(', ')); process.exit(1); }
if (!CHROME) { console.error('Não achei o Chrome/Edge. Defina CHROME_PATH com o caminho do executável.'); process.exit(1); }

const servidor = await servir();
const base = servidor.base;
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
console.log('Gerando arte com', path.basename(CHROME));
try {
  for (const nome of nomes) {
    await renderizar(navegador, base, nome, PECAS[nome]);
  }
} finally {
  await navegador.close();
  servidor.close();
}
