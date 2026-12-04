// Fotos dos ingredientes (os botões do montador) e as peças das camadas do copo, tudo no Blender (Cycles).
// Lê os itens do src/lib/loja.ts, então ingrediente novo na loja já sai com foto.
//
//   npm run blender                       tudo (ingredientes e camadas)
//   npm run blender -- ingredientes       só uma etapa (ingredientes · camadas)
//   npm run blender -- banana mel         só esses ids (nas camadas, o visual: banana, granola…)
//   npm run blender -- --rapido           menos amostras (pra conferir)
//
// Precisa do Blender 4.2+ (testado no 5.2). Caminho: BLENDER_PATH, ou o padrão do Windows/Mac/Linux.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LOJA } from '../src/lib/loja.ts';
import { RAIZ } from './servidor.mjs';

function acharBlender() {
  if (process.env.BLENDER_PATH) return process.env.BLENDER_PATH;
  const pastaWin = 'C:/Program Files/Blender Foundation';
  if (existsSync(pastaWin)) {
    const versoes = readdirSync(pastaWin).filter((d) => d.startsWith('Blender')).sort().reverse();
    for (const v of versoes) {
      const exe = path.join(pastaWin, v, 'blender.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return ['/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender', '/snap/bin/blender'].find((c) => existsSync(c)) ?? 'blender';
}

const ETAPAS = ['ingredientes', 'camadas'];
const args = process.argv.slice(2);
const etapas = args.filter((a) => ETAPAS.includes(a));
const so = args.filter((a) => !ETAPAS.includes(a) && !a.startsWith('--'));
const rapido = args.includes('--rapido');

const config = {
  raiz: RAIZ,
  lado: 384,
  amostras: rapido ? 32 : 160,
  etapas: etapas.length ? etapas : ETAPAS,
  so,
  // calda grossa (Nutella): a medida da camada é maior que a das outras caldas
  itens: LOJA.grupos.flatMap((g) => g.itens.map((i) => ({ id: i.id, nome: i.nome, visual: i.visual, cor: i.cor, grossa: (i.medida ?? 1) > 1.2 }))),
};
const arquivo = path.join(os.tmpdir(), 'ceu-roxo-blender.json');
writeFileSync(arquivo, JSON.stringify(config));

const blender = acharBlender();
console.log(`Blender: ${blender}\nEtapas: ${config.etapas.join(', ')}${so.length ? ` · só ${so.join(', ')}` : ''}`);
const proc = spawn(blender, ['-b', '--factory-startup', '-P', path.join(RAIZ, 'blender', 'estudio.py'), '--', arquivo], { stdio: ['ignore', 'pipe', 'pipe'] });
const filtrar = (dados) => String(dados).split(/\r?\n/).forEach((l) => {
  if (/\[estudio\]|Error|Traceback|File "|^\s+\w.*Error/.test(l)) console.log(l);
});
proc.stdout.on('data', filtrar);
proc.stderr.on('data', filtrar);
proc.on('close', (codigo) => process.exit(codigo ?? 1));
