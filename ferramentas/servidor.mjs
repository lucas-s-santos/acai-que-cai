// Servidores pros scripts da pasta ferramentas/:
// - servir(): estático mínimo pras páginas de arte/ (módulos ES não funcionam por file://).
//   /midia/... sai de public/midia, igual no site.
// - abrirSite(): o site Next (prints e vídeo). Usa SITE_URL se tiver (ex.: o npm run dev aberto);
//   senão sobe o build de produção num porto livre (rode npm run build antes).
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((c) => existsSync(c));

const TIPOS = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.mp4': 'video/mp4',
};

export function servir() {
  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const caminho = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const arquivo = path.join(RAIZ, caminho.startsWith('/midia/') ? 'public' : '', caminho);
    if (!arquivo.startsWith(RAIZ)) { res.writeHead(403).end(); return; }
    try {
      const corpo = await readFile(arquivo);
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(corpo);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((pronto) => servidor.listen(0, '127.0.0.1', () => {
    servidor.base = `http://127.0.0.1:${servidor.address().port}`;
    pronto(servidor);
  }));
}

// WebGL de verdade (ANGLE) no headless; sem isso o pote cai no SwiftShader, bem mais lento
export const ARGS_CHROME = ['--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const portaLivre = () => new Promise((pronto) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => pronto(port)); });
});

export async function abrirSite() {
  if (process.env.SITE_URL) return { base: process.env.SITE_URL.replace(/\/$/, ''), close() {} };
  if (!existsSync(path.join(RAIZ, '.next', 'BUILD_ID'))) {
    throw new Error('Sem build de produção: rode "npm run build" antes (ou aponte SITE_URL pro npm run dev).');
  }
  const porta = await portaLivre();
  const next = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(porta)], { cwd: RAIZ, stdio: 'ignore' });
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(base)).ok) return { base, close: () => next.kill() }; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  next.kill();
  throw new Error('o next start não respondeu');
}
