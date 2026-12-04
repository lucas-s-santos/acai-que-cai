// Mede o peso do site no celular (390×844, CPU 4× mais lenta, como um Android médio):
// bytes baixados por tipo, tempo de bloqueio da thread principal, fluidez da rolagem e quanto da CPU
// o site gasta parado no hero e no montador. Serve pra comparar antes/depois de mexer.
//
//   npm run medir                       precisa do npm run build (ou SITE_URL=http://localhost:3000)
//   npm run medir -- desktop            1440×900 sem freio na CPU
import puppeteer from 'puppeteer-core';
import { CHROME, abrirSite, ARGS_CHROME } from './servidor.mjs';

const desktop = process.argv.includes('desktop');
const TELA = desktop
  ? { width: 1440, height: 900, deviceScaleFactor: 1 }
  : { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const FREIO = desktop ? 1 : 4;

const espera = (ms) => new Promise((pronto) => setTimeout(pronto, ms));
const kb = (b) => `${(b / 1024).toFixed(0)} KB`;

const servidor = await abrirSite();
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ARGS_CHROME });
try {
  const page = await navegador.newPage();
  await page.setViewport(TELA);
  const cdp = await page.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: FREIO });
  await cdp.send('Performance.enable');

  const porTipo = {};
  const tipos = new Map();
  cdp.on('Network.responseReceived', (e) => tipos.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', (e) => {
    const t = (tipos.get(e.requestId) || 'Other').toLowerCase();
    porTipo[t] = (porTipo[t] || 0) + e.encodedDataLength;
  });

  await page.evaluateOnNewDocument(() => {
    window.__medida = { bloqueio: 0, lcp: 0 };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__medida.bloqueio += Math.max(0, e.duration - 50); }))
      .observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__medida.lcp = e.startTime; }))
      .observe({ type: 'largest-contentful-paint', buffered: true });
  });

  const t0 = Date.now();
  await page.goto(`${servidor.base}/`, { waitUntil: 'load', timeout: 120000 });
  const carregou = Date.now() - t0;
  await espera(6000);                                   // o que entra depois do load (3D, fotos)
  const carga = await page.evaluate(() => ({ ...window.__medida }));

  // CPU parado: fração do tempo em que a thread principal trabalhou
  const cpuParado = async (ms) => {
    const tempo = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
    const a = await tempo();
    await espera(ms);
    return ((await tempo()) - a) / (ms / 1000);
  };
  const cpuHero = await cpuParado(3000);

  // rolagem com a roda do mouse até o fim, contando os quadros
  await page.evaluate(() => {
    window.__quadros = [];
    const q = (t) => { window.__quadros.push(t); window.__q = requestAnimationFrame(q); };
    window.__q = requestAnimationFrame(q);
  });
  await page.mouse.move(TELA.width / 2, TELA.height / 2);
  const altura = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < altura; y += 120) { await page.mouse.wheel({ deltaY: 120 }); await espera(40); }
  await espera(1200);
  const quadros = await page.evaluate(() => { cancelAnimationFrame(window.__q); return window.__quadros; });
  const deltas = quadros.slice(1).map((t, i) => t - quadros[i]);
  const mediaFps = 1000 / (deltas.reduce((s, d) => s + d, 0) / deltas.length);
  const travados = deltas.filter((d) => d > 34).length / deltas.length;

  // parado no montador
  await page.evaluate(() => document.getElementById('monte')?.scrollIntoView());
  await espera(2500);
  const cpuMontador = await cpuParado(3000);
  const memoria = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value;

  const total = Object.values(porTipo).reduce((s, v) => s + v, 0);
  console.log(`\n${desktop ? 'Desktop' : 'Celular (CPU 4× mais lenta)'} · ${servidor.base}`);
  console.log(`  baixado ............ ${kb(total)}  (${Object.entries(porTipo).sort((a, b) => b[1] - a[1]).map(([t, v]) => `${t} ${kb(v)}`).join(' · ')})`);
  console.log(`  load ............... ${(carregou / 1000).toFixed(1)} s · maior pintura ${(carga.lcp / 1000).toFixed(1)} s`);
  console.log(`  bloqueio da thread . ${carga.bloqueio.toFixed(0)} ms`);
  console.log(`  rolagem ............ ${mediaFps.toFixed(0)} fps de média · ${(travados * 100).toFixed(0)}% dos quadros travados (>34 ms)`);
  console.log(`  CPU parado ......... hero ${(cpuHero * 100).toFixed(0)}% · montador ${(cpuMontador * 100).toFixed(0)}%`);
  console.log(`  memória JS ......... ${(memoria / 1048576).toFixed(0)} MB\n`);
} finally {
  await navegador.close();
  servidor.close();
}
