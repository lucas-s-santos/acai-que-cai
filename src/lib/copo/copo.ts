// =============================================================================================
// O copo do montador, desenhado em canvas 2D (nada de WebGL: leve até em celular simples).
// Copo de plástico transparente visto de frente e um pouco de cima, com as camadas empilhadas de
// baixo pra cima. Cada camada é uma faixa entre a borda de cima dela e a da camada de baixo:
//   acai/creme  purê com textura (marmorizado, pintinhas da fruta)
//   calda       faixa fina e brilhante que escorre pela parede (gotas descendo)
//   po          faixa fosca com grão
//   peças       fotos do Blender (public/midia/camadas/<visual>.webp) encostadas no plástico
// A camada de cima mostra a superfície (a elipse da boca) e, se for peça, um montinho por cima.
//
// Cada camada nova é DERRAMADA da Nuvinha (fio, pó caindo ou peças caindo) e a altura cresce junto.
// Só desenha enquanto alguma coisa se mexe: parado, o copo não gasta nada.
//
// Uso (components/Montador.tsx):
//   const copo = criarCopo({ canvas, caixa, origem, aoRotular });
//   copo.definir(tamanho, [{ k, id }, ...]);        // de baixo pra cima; k = chave estável da camada
//   copo.chacoalhar(forca); copo.pausar(true); copo.destruir();
//   await fotoDoCopo(tamanho, ids, 520, 520)       // canvas estático (combos, cartão pra compartilhar)
// =============================================================================================
import { itemPorId, medidaDe, type ItemComGrupo, type Tamanho, type Visual } from '@/lib/loja';

export interface CamadaCopo { k: string; id: string }
export interface Caixa { x: number; y: number; w: number; h: number }
/** etiqueta ao lado do copo: y do centro dela e x onde começa (px do canvas); yCamada = meio da camada, em medidas */
export interface Rotulo { k: string; y: number; yCamada: number; x: number }

export interface OpcoesCopo {
  canvas: HTMLCanvasElement;
  /** onde o copo mora, em px do canvas: o maior copo cabe inteiro aí */
  caixa: () => Caixa;
  /** de onde caem as camadas (a barriga da Nuvinha), em px do canvas */
  origem?: () => { x: number; y: number };
  /** posição das etiquetas (o componente move os elementos); só chama quando muda */
  aoRotular?: (r: Rotulo[]) => void;
  /** altura de uma etiqueta, pra elas não encavalarem */
  alturaRotulo?: () => number;
  /** margem de cima e de baixo pras etiquetas (px do canvas) */
  limitesRotulo?: () => { topo: number; baixo: number };
  aoDerramar?: (fase: 'comecou' | 'acabou', k: string, item: ItemComGrupo) => void;
  logo?: string;
  /** sem derrame (movimento reduzido, foto estática) */
  semAnimacao?: boolean;
  /** densidade de pixels (padrão: a da tela, no máximo 2) */
  dpr?: number;
}

export interface Copo {
  definir(tamanho: Tamanho, camadas: CamadaCopo[], opcoes?: { rapido?: boolean }): void;
  chacoalhar(forca: number): void;
  medir(): void;
  pausar(sim: boolean): void;
  destruir(): void;
  /** tem derrame acontecendo ou na fila */
  derramando(): boolean;
}

type Tipo = 'acai' | 'creme' | 'calda' | 'po' | 'pecas';
const tipoDe = (v: Visual): Tipo => (v === 'acai' || v === 'creme' || v === 'calda' || v === 'po' ? v : 'pecas');

const TAU = Math.PI * 2;
const limita = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const misto = (a: number, b: number, t: number) => a + (b - a) * t;
const saida = (t: number) => 1 - (1 - t) ** 3;

function aleatorio(semente: number) {
  let s = (semente >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
const hash = (txt: string) => {
  let h = 2166136261;
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

// ---------- cor ----------
type RGB = [number, number, number];
const rgbDe = (hex: string): RGB => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const css = ([r, g, b]: RGB, a = 1) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${a})`;
const mistura = (a: RGB, b: RGB, t: number): RGB => [misto(a[0], b[0], t), misto(a[1], b[1], t), misto(a[2], b[2], t)];
const BRANCO: RGB = [255, 255, 255];
const NOITE: RGB = [18, 5, 28];
const luz = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

// =============================================================================================
// Texturas: ruído periódico (ladrilha sem emenda) pintado direto nos pixels, uma por ingrediente
// =============================================================================================
function ruido(n: number, celulas: number, oitavas: number, semente: number) {
  const out = new Float32Array(n * n);
  const r = aleatorio(semente);
  let amp = 1, soma = 0;
  for (let o = 0; o < oitavas; o++) {
    const c = celulas << o;
    const g = Float32Array.from({ length: c * c }, r);
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * c, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % c;
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * c, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % c;
        const a = g[y0 * c + x0] + (g[y0 * c + x1] - g[y0 * c + x0]) * sx;
        const b = g[y1 * c + x0] + (g[y1 * c + x1] - g[y1 * c + x0]) * sx;
        out[y * n + x] += amp * (a + (b - a) * sy);
      }
    }
    soma += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= soma;
  return out;
}

const LADO_TEX = 192;
let ruidos: { marmore: Float32Array; fino: Float32Array; grao: Float32Array; veio: Float32Array } | null = null;
const pegarRuidos = () => (ruidos ??= {
  marmore: ruido(LADO_TEX, 3, 4, 11),
  fino: ruido(LADO_TEX, 12, 2, 23),
  grao: Float32Array.from({ length: LADO_TEX * LADO_TEX }, aleatorio(5)),
  veio: ruido(LADO_TEX, 2, 3, 37),
});

function novoCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const texturas = new Map<string, HTMLCanvasElement>();
function texturaDe(chave: string, tipo: Tipo | 'fundo', cor: RGB) {
  const ja = texturas.get(chave);
  if (ja) return ja;
  const n = LADO_TEX;
  const { marmore, fino, grao, veio } = pegarRuidos();
  const c = novoCanvas(n, n);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const claro = mistura(cor, BRANCO, luz(cor) > 0.6 ? 0.5 : 0.28);
  const escuro = mistura(cor, NOITE, 0.45);
  for (let i = 0; i < n * n; i++) {
    const m = marmore[i], f = fino[i], g = grao[i];
    let px: RGB;
    if (tipo === 'acai') {
      // purê grosso: manchas mais claras (onde encostou no plástico), pintinhas escuras da casca
      const mancha = limita((m - 0.5) * 3.2);
      px = mistura(mistura(escuro, cor, limita(0.35 + m * 0.9)), claro, mancha * 0.55);
      if (f > 0.74) px = mistura(px, NOITE, (f - 0.74) * 1.6);
      if (g > 0.993) px = mistura(px, claro, 0.5);
    } else if (tipo === 'creme') {
      px = mistura(mistura(cor, escuro, 0.1 - m * 0.1), BRANCO, limita((veio[i] - 0.55) * 1.2) * 0.35);
    } else if (tipo === 'calda') {
      px = mistura(cor, claro, limita((veio[i] - 0.45) * 1.4) * 0.45);
    } else if (tipo === 'po') {
      px = mistura(cor, mistura(cor, NOITE, 0.12), limita(0.5 - m) * 0.8 + (g - 0.5) * 0.35);
      if (g > 0.97) px = mistura(px, BRANCO, 0.6);
    } else {
      px = mistura(cor, NOITE, 0.15 + m * 0.3);
    }
    img.data[i * 4] = px[0];
    img.data[i * 4 + 1] = px[1];
    img.data[i * 4 + 2] = px[2];
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  texturas.set(chave, c);
  return c;
}

// =============================================================================================
// Imagens (fotos das peças, logo): carregam uma vez e acordam quem estiver desenhando
// =============================================================================================
const imagens = new Map<string, { img: HTMLImageElement; ok: boolean; erro: boolean; ouvintes: Set<() => void> }>();
function imagem(src: string, aoCarregar?: () => void) {
  let e = imagens.get(src);
  if (!e) {
    const img = new Image();
    img.decoding = 'async';
    const novo = { img, ok: false, erro: false, ouvintes: new Set<() => void>() };
    imagens.set(src, novo);
    img.onload = () => { novo.ok = true; novo.ouvintes.forEach((f) => f()); novo.ouvintes.clear(); };
    img.onerror = () => { novo.erro = true; novo.ouvintes.forEach((f) => f()); novo.ouvintes.clear(); };
    img.src = src;
    e = novo;
  }
  if (!e.ok && !e.erro && aoCarregar) e.ouvintes.add(aoCarregar);
  return e;
}
const esperarImagem = (src: string) => new Promise<void>((pronto) => {
  const e = imagem(src, pronto);
  if (e.ok || e.erro) pronto();
});

// cada peça: 8 fotos de 160 px lado a lado (0–3 de frente, encostadas no plástico; 4–7 de cima, no montinho)
export const fotoDasPecas = (v: Visual) => `/midia/camadas/${v}.webp`;
const LADO_PECA = 160;

// tamanho de cada peça em relação à altura da faixa dela, quanto cobre, e a cor do que fica entre elas
// filtro: acerto de cor da foto no copo (a banana do Blender ficava cinza contra o roxo)
const PECAS: Partial<Record<Visual, { tam: number; dens: number; topo: number; fundo?: string; cor: string; filtro?: string }>> = {
  banana: { tam: 0.92, dens: 1.05, topo: 0.85, cor: '#F2E3A6', filtro: 'saturate(1.9) brightness(1.1) contrast(1.05)' },
  morango: { tam: 0.98, dens: 1.0, topo: 0.85, cor: '#D9233A' },
  kiwi: { tam: 0.96, dens: 1.0, topo: 0.85, cor: '#7DBE3A' },
  manga: { tam: 0.62, dens: 1.25, topo: 1.0, cor: '#FFB21C', filtro: 'hue-rotate(-6deg) saturate(1.35) brightness(1.08)' },
  granola: { tam: 0.86, dens: 1.5, topo: 1.1, fundo: '#7E4E22', cor: '#C98E45', filtro: 'brightness(1.2) saturate(1.1)' },
  pacoca: { tam: 0.62, dens: 1.5, topo: 1.15, fundo: '#9C6E3E', cor: '#D9B98C' },
  amendoim: { tam: 0.5, dens: 1.5, topo: 1.2, fundo: '#7A4A24', cor: '#C58D57' },
  flocos: { tam: 0.66, dens: 1.5, topo: 1.15, fundo: '#8C5A1E', cor: '#E9B44C' },
  confete: { tam: 0.44, dens: 1.35, topo: 1.2, cor: '#E63946' },
  coco: { tam: 0.4, dens: 2.4, topo: 1.6, fundo: '#EDE3D2', cor: '#FFFBF2' },
};

// a tira de fotos de uma peça já com o acerto de cor (uma cópia por peça, feita uma vez)
const folhas = new Map<Visual, HTMLCanvasElement | HTMLImageElement>();
function folhaDe(v: Visual, aoCarregar?: () => void) {
  const pronta = folhas.get(v);
  if (pronta) return pronta;
  const e = imagem(fotoDasPecas(v), aoCarregar);
  if (!e.ok) return null;
  const filtro = PECAS[v]?.filtro;
  let f: HTMLCanvasElement | HTMLImageElement = e.img;
  if (filtro) {
    const c = novoCanvas(e.img.naturalWidth, e.img.naturalHeight);
    const ctx = c.getContext('2d')!;
    ctx.filter = filtro;
    ctx.drawImage(e.img, 0, 0);
    f = c;
  }
  folhas.set(v, f);
  return f;
}

// =============================================================================================
// Forma do recipiente (medidas de verdade, em cm, e depois em px)
// =============================================================================================
interface Forma { cx: number; base: number; alt: number; rTopo: number; rFundo: number; tigela: number; e: number }

function medidasCm(t: Tamanho) {
  if (t.recipiente === 'tigela') return { alt: 7.4, rTopo: 8.2, rFundo: 4.6, tigela: 1, e: 0.27 };
  const alt = 9.4 + (t.ml - 300) * 0.0115;
  const rTopo = 3.95 + (t.ml - 300) * 0.0013;
  return { alt, rTopo, rFundo: rTopo * 0.71, tigela: 0, e: 0.2 };
}

function formaPara(t: Tamanho, cx: Caixa): Forma {
  const m = medidasCm(t);
  // todos os copos na mesma escala (o de 300 sai menor que o de 700); a tigela cabe sozinha
  // a tigela é larga: com espaço (computador) passa um pouco da caixa e anda pra direita pra não sair pela esquerda
  const k = m.tigela
    ? Math.min((cx.h * 0.7) / m.alt, (cx.w * (cx.w < 260 ? 1 : 1.2)) / (2 * m.rTopo * 1.06))
    : Math.min(cx.h / (14.4 * 1.09), cx.w / (2 * 4.48 * 1.12));
  const rFundo = m.rFundo * k;
  const sobra = Math.max(0, m.rTopo * k * 1.06 - cx.w / 2);
  return {
    cx: cx.x + cx.w / 2 + sobra,
    base: cx.y + cx.h - m.e * rFundo - Math.max(6, cx.h * 0.03),
    alt: m.alt * k, rTopo: m.rTopo * k, rFundo, tigela: m.tigela, e: m.e,
  };
}

function raio(f: Forma, t: number) {
  const reto = f.rFundo + (f.rTopo - f.rFundo) * t;
  if (!f.tigela) return reto;
  return misto(reto, f.rFundo + (f.rTopo - f.rFundo) * (1 - (1 - t) ** 2.3), f.tigela);
}
const yDe = (f: Forma, t: number) => f.base - t * f.alt;
const parede = (f: Forma) => Math.max(1.6, f.rTopo * 0.022);
const T_FUNDO = 0.045, T_CHEIO = 0.972;

// tabela de senos pra meia-volta da frente (φ = 0 esquerda, π/2 frente, π direita)
const N_ARCO = 56;
const COS = Float32Array.from({ length: N_ARCO + 1 }, (_, i) => Math.cos((i / N_ARCO) * Math.PI));
const SIN = Float32Array.from({ length: N_ARCO + 1 }, (_, i) => Math.sin((i / N_ARCO) * Math.PI));

// =============================================================================================
// Camadas vivas
// =============================================================================================
interface Lugar { phi: number; v: number; esc: number; rot: number; q: number }
interface Viva {
  k: string; item: ItemComGrupo; tipo: Tipo; cor: RGB; medida: number;
  topo: number; vel: number;        // em medidas, a partir do fundo
  enche: number;                    // 0 → 1 enquanto derrama
  saindo: boolean;
  sem: number;
  fases: [number, number, number];
  amp: number;                      // ondulação parada da borda (px por 30 px/cm)
  onda: number; faseOnda: number;   // marola (derrame, chacoalhada)
  frente: Lugar[]; monte: Lugar[];
  gotas: { phi: number; comp: number; larg: number }[];
}

function novaViva(k: string, item: ItemComGrupo): Viva {
  const sem = hash(k + item.id);
  const r = aleatorio(sem);
  const tipo = tipoDe(item.visual);
  const cor = rgbDe(item.cor || PECAS[item.visual]?.cor || '#4E0B47');
  // peças de frente: girassol em φ (cobre a frente toda em qualquer prefixo da lista) e altura sorteada
  const frente: Lugar[] = [];
  const monte: Lugar[] = [];
  if (tipo === 'pecas') {
    const g0 = r();
    for (let i = 0; i < 70; i++) {
      frente.push({ phi: 0.03 + 0.94 * ((g0 + i * 0.618034) % 1), v: 0.22 + 0.56 * r(), esc: 0.8 + 0.35 * r(), rot: (r() - 0.5) * 1.4, q: Math.floor(r() * 4) });
    }
    for (let i = 0; i < 60; i++) {
      const a = (g0 + i * 0.618034) * TAU;
      monte.push({ phi: a, v: Math.sqrt((i + 0.5) / 60) * (0.88 + 0.1 * r()), esc: 0.85 + 0.3 * r(), rot: r() * TAU, q: 4 + Math.floor(r() * 4) });
    }
  }
  const gotas = tipo === 'calda'
    ? Array.from({ length: 7 }, (_, i) => ({ phi: 0.12 + (0.76 * (i + 0.2 + r() * 0.6)) / 7, comp: 0.25 + r() * 0.75, larg: 0.7 + r() * 0.6 }))
    : [];
  const amp = { acai: 2.4, creme: 1.8, calda: 1.4, po: 3.0, pecas: 3.6 }[tipo];
  return {
    k, item, tipo, cor, medida: medidaDe(item), topo: 0, vel: 0, enche: 0, saindo: false, sem,
    fases: [r() * TAU, r() * TAU, r() * TAU], amp, onda: 0, faseOnda: r() * TAU, frente, monte, gotas,
  };
}

// partículas do derrame (respingo, pó, peça caindo)
interface Particula { x: number; y: number; vx: number; vy: number; r: number; cor: RGB; rot: number; vr: number; q: number; vis?: Visual; morre: number; sobe: boolean }
interface Derrame {
  viva: Viva; fase: 'caindo' | 'enchendo' | 'soltando'; t: number; dur: number;
  cabeca: number; vCabeca: number; cauda: number; vCauda: number; primeiro: boolean; soltas: number;
}

// =============================================================================================
export function criarCopo(o: OpcoesCopo): Copo {
  const { canvas } = o;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2D indisponível');
  const c2 = ctx;

  let W = 1, H = 1, dpr = 1;
  let tamanho: Tamanho | null = null;
  let forma: Forma | null = null;
  let alvoForma: Forma | null = null;
  let cap = 15, capAlvo = 15;
  const vivas = new Map<string, Viva>();
  let ordem: string[] = [];
  const fila: string[] = [];
  let derrame: Derrame | null = null;
  let particulas: Particula[] = [];
  let rapido = false;
  let inclina = 0, vInclina = 0;
  let relogio = 0;
  let raf = 0, ultimo = 0, pausado = false, destruido = false, sujo = true;
  let ultimosRotulos = '';
  let fonte = 'system-ui, sans-serif';
  const acordar = () => {
    sujo = true;
    if (!raf && !pausado && !destruido) { ultimo = performance.now(); raf = requestAnimationFrame(quadro); }
  };
  const logo = o.logo ? imagem(o.logo, acordar) : null;

  // ---------- medidas ----------
  function medir() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    dpr = o.dpr ?? Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.isConnected) fonte = getComputedStyle(canvas).getPropertyValue('--fonte-texto').trim() || fonte;
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    const mudou = canvas.width !== w || canvas.height !== h;
    if (mudou) { canvas.width = w; canvas.height = h; }
    if (tamanho) { alvoForma = formaPara(tamanho, o.caixa()); forma = { ...alvoForma }; }
    ultimosRotulos = '';
    // mudar o tamanho do canvas apaga o desenho: redesenha já, sem esperar o próximo quadro
    if (mudou && !pausado && !destruido) { calcularRotulos(); desenhar(); }
    acordar();
  }

  // ---------- definir: tamanho + camadas (diferença com o que já está no copo) ----------
  function definir(t: Tamanho, camadas: CamadaCopo[], op: { rapido?: boolean } = {}) {
    rapido = !!op.rapido;
    const trocouRecipiente = tamanho?.recipiente !== t.recipiente;
    tamanho = t;
    capAlvo = t.capacidade;
    alvoForma = formaPara(t, o.caixa());
    if (!forma || trocouRecipiente || o.semAnimacao) { forma = { ...alvoForma }; cap = capAlvo; }

    const novas = camadas.filter((c) => itemPorId(c.id));
    const chaves = new Set(novas.map((c) => c.k));
    for (const k of ordem) {
      const v = vivas.get(k)!;
      if (!chaves.has(k) && !v.saindo) {
        v.saindo = true;
        const i = fila.indexOf(k);
        if (i >= 0) fila.splice(i, 1);
      }
    }
    // a ordem nova; quem está saindo continua logo acima de quem estava embaixo dele
    const nova = novas.map((c) => c.k);
    ordem.forEach((k, idx) => {
      if (!vivas.get(k)!.saindo) return;
      let j = idx - 1;
      while (j >= 0 && vivas.get(ordem[j])!.saindo) j--;
      const pos = j < 0 ? 0 : Math.max(0, nova.indexOf(ordem[j]) + 1);
      nova.splice(pos, 0, k);
    });
    // camadas novas nascem com altura zero em cima de quem está embaixo delas
    for (const c of novas) {
      if (vivas.has(c.k)) continue;
      const v = novaViva(c.k, itemPorId(c.id)!);
      const idx = nova.indexOf(c.k);
      let abaixo = 0;
      for (let j = idx - 1; j >= 0; j--) { const w = vivas.get(nova[j]); if (w) { abaixo = w.topo; break; } }
      v.topo = abaixo;
      if (o.semAnimacao) v.enche = 1; else fila.push(c.k);
      vivas.set(c.k, v);
      if (v.tipo === 'pecas') imagem(fotoDasPecas(v.item.visual), acordar);
    }
    ordem = nova;
    if (o.semAnimacao) assentar();
    acordar();
  }

  // alturas-alvo: cada camada em cima da de baixo
  function alvos() {
    let soma = 0;
    const res = new Map<string, number>();
    for (const k of ordem) {
      const v = vivas.get(k)!;
      if (!v.saindo) soma += v.medida * v.enche;
      res.set(k, soma);
    }
    return res;
  }
  function assentar() {
    const a = alvos();
    for (const k of [...ordem]) {
      const v = vivas.get(k)!;
      v.topo = a.get(k)!;
      v.vel = 0;
      if (v.saindo) { vivas.delete(k); ordem = ordem.filter((x) => x !== k); }
    }
  }

  // ---------- geometria ----------
  const tUnid = () => (T_CHEIO - T_FUNDO) / Math.max(1, cap);
  const tDe = (u: number) => T_FUNDO + u * tUnid();
  const escalaPx = () => (forma ? forma.alt / 13 : 30) / 30;   // ondas e espessuras acompanham o tamanho

  function onda(v: Viva, i: number) {
    const phi = (i / N_ARCO) * Math.PI;
    const borda = Math.sqrt(SIN[i]);
    const [a, b, c] = v.fases;
    const parado = v.amp * (0.55 * Math.sin(2 * phi + a) + 0.3 * Math.sin(5 * phi + b) + 0.15 * Math.sin(11 * phi + c));
    const marola = v.onda * Math.sin(3 * phi + v.faseOnda + relogio * 9);
    return (parado * escalaPx() + marola) * borda;
  }

  // pontos da borda de cima de uma camada (meia elipse da frente, com a ondulação)
  function borda(f: Forma, v: Viva | null, u: number, out: Float32Array) {
    const t = tDe(u), y = yDe(f, t), r = raio(f, t) - parede(f);
    for (let i = 0; i <= N_ARCO; i++) {
      out[i * 2] = f.cx - r * COS[i];
      out[i * 2 + 1] = y + f.e * r * SIN[i] + (v ? onda(v, i) : 0);
    }
    return out;
  }

  function caminhoInterior(f: Forma) {
    const p = new Path2D();
    const pw = parede(f);
    const passos = f.tigela ? 14 : 1;
    // parede esquerda, de cima pra baixo
    for (let s = 0; s <= passos; s++) {
      const t = misto(1, T_FUNDO, s / passos);
      const x = f.cx - (raio(f, t) - pw), y = yDe(f, t);
      if (s === 0) p.moveTo(x, y); else p.lineTo(x, y);
    }
    // fundo (frente)
    const rf = raio(f, T_FUNDO) - pw, yf = yDe(f, T_FUNDO);
    for (let i = 0; i <= N_ARCO; i++) p.lineTo(f.cx - rf * COS[i], yf + f.e * rf * SIN[i]);
    // parede direita, de baixo pra cima
    for (let s = 0; s <= passos; s++) {
      const t = misto(T_FUNDO, 1, s / passos);
      p.lineTo(f.cx + (raio(f, t) - pw), yDe(f, t));
    }
    // boca (metade de trás)
    const rb = raio(f, 1) - pw, yb = yDe(f, 1);
    for (let i = N_ARCO; i >= 0; i--) p.lineTo(f.cx - rb * COS[i], yb - f.e * rb * SIN[i]);
    p.closePath();
    return p;
  }

  function caminhoSilhueta(f: Forma) {
    const p = new Path2D();
    const passos = f.tigela ? 14 : 1;
    for (let s = 0; s <= passos; s++) {
      const t = misto(1, 0, s / passos);
      const x = f.cx - raio(f, t), y = yDe(f, t);
      if (s === 0) p.moveTo(x, y); else p.lineTo(x, y);
    }
    const r0 = raio(f, 0), y0 = yDe(f, 0);
    for (let i = 0; i <= N_ARCO; i++) p.lineTo(f.cx - r0 * COS[i], y0 + f.e * r0 * SIN[i]);
    for (let s = 0; s <= passos; s++) {
      const t = misto(0, 1, s / passos);
      p.lineTo(f.cx + raio(f, t), yDe(f, t));
    }
    const r1 = raio(f, 1), y1 = yDe(f, 1);
    for (let i = N_ARCO; i >= 0; i--) p.lineTo(f.cx - r1 * COS[i], y1 - f.e * r1 * SIN[i]);
    p.closePath();
    return p;
  }

  // =============================================================================================
  // Desenho
  // =============================================================================================
  const bufA = new Float32Array((N_ARCO + 1) * 2);
  const bufB = new Float32Array((N_ARCO + 1) * 2);

  function desenhar() {
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2.clearRect(0, 0, W, H);
    if (!forma || !tamanho) return;
    const f = forma;
    c2.save();
    // a chacoalhada inclina o copo inteiro em volta do pé
    if (Math.abs(inclina) > 1e-4) {
      c2.translate(f.cx, f.base);
      c2.rotate(inclina);
      c2.translate(-f.cx, -f.base);
    }
    desenharChao(f);
    const interior = caminhoInterior(f);
    // fundo do copo vazio: o plástico de trás
    c2.fillStyle = 'rgba(255, 243, 236, .045)';
    c2.fill(interior);
    arcoBoca(f, 'tras');

    const lista = ordem.map((k) => vivas.get(k)!).filter((v) => v.topo > 0.004);
    c2.save();
    c2.clip(interior);
    // de cima pra baixo: cada camada pinta tudo abaixo da sua borda; a de baixo cobre o resto
    const porTopo = [...lista].sort((a, b) => b.topo - a.topo);
    for (const v of porTopo) desenharFaixa(f, v, lista);
    for (const v of lista) if (v.tipo === 'calda') desenharGotas(f, v, lista);
    c2.restore();
    const topo = porTopo[0];
    if (topo) desenharSuperficie(f, topo, interior);
    desenharDerrame(f);
    desenharPlastico(f, interior);
    c2.restore();
    desenharLinhas(f);
  }

  // a camada de baixo de v na pilha (ou nada)
  function abaixoDe(v: Viva, lista: Viva[]) {
    let melhor: Viva | null = null;
    for (const w of lista) if (w !== v && w.topo <= v.topo && (!melhor || w.topo > melhor.topo)) melhor = w;
    return melhor;
  }

  function desenharChao(f: Forma) {
    const y = yDe(f, 0) + f.e * f.rFundo * 0.55;
    const rx = f.rFundo * (f.tigela ? 1.5 : 1.75);
    const g = c2.createRadialGradient(f.cx, y, 0, f.cx, y, rx);
    g.addColorStop(0, 'rgba(10, 2, 18, .5)');
    g.addColorStop(0.55, 'rgba(10, 2, 18, .18)');
    g.addColorStop(1, 'rgba(10, 2, 18, 0)');
    c2.save();
    c2.translate(f.cx, y);
    c2.scale(1, 0.2);
    c2.translate(-f.cx, -y);
    c2.fillStyle = g;
    c2.beginPath();
    c2.arc(f.cx, y, rx, 0, TAU);
    c2.fill();
    c2.restore();
  }

  const padroes = new Map<string, CanvasPattern>();
  function padrao(v: Viva, tipo: Tipo | 'fundo', cor: RGB, chave: string) {
    let p = padroes.get(chave);
    if (!p) { p = c2.createPattern(texturaDe(chave, tipo, cor), 'repeat')!; padroes.set(chave, p); }
    const r = aleatorio(v.sem);
    p.setTransform(new DOMMatrix([0.9, 0, 0, 0.9, r() * 400, r() * 400]));
    return p;
  }

  function desenharFaixa(f: Forma, v: Viva, lista: Viva[]) {
    const pts = borda(f, v, v.topo, bufA);
    const s = escalaPx();
    c2.beginPath();
    c2.moveTo(pts[0] - 40, pts[1]);
    for (let i = 0; i <= N_ARCO; i++) c2.lineTo(pts[i * 2], pts[i * 2 + 1]);
    c2.lineTo(pts[N_ARCO * 2] + 40, pts[N_ARCO * 2 + 1]);
    c2.lineTo(f.cx + f.rTopo * 2, f.base + f.alt);
    c2.lineTo(f.cx - f.rTopo * 2, f.base + f.alt);
    c2.closePath();
    const de = abaixoDe(v, lista);
    if (v.tipo === 'pecas') {
      const cfg = PECAS[v.item.visual];
      const fundo = cfg?.fundo ? rgbDe(cfg.fundo) : mistura(de ? de.cor : [62, 26, 79], NOITE, de && luz(de.cor) > 0.6 ? 0.15 : 0.35);
      c2.fillStyle = padrao(v, 'fundo', fundo, 'fundo:' + (cfg?.fundo ?? css(fundo)));
    } else {
      c2.fillStyle = padrao(v, v.tipo, v.cor, v.item.id);
    }
    c2.fill();

    // sombra fininha onde esta camada encosta na de baixo
    const baixo = de ? borda(f, de, de.topo, bufB) : null;
    if (baixo) {
      c2.beginPath();
      for (let i = 0; i <= N_ARCO; i++) c2[i ? 'lineTo' : 'moveTo'](baixo[i * 2], baixo[i * 2 + 1] - 1);
      c2.strokeStyle = 'rgba(12, 3, 20, .22)';
      c2.lineWidth = 2.4 * s;
      c2.stroke();
    }
    // brilho de líquido na borda de cima (calda, creme, purê)
    if (v.tipo !== 'pecas' && v.tipo !== 'po') {
      c2.beginPath();
      for (let i = 4; i <= N_ARCO - 4; i++) c2[i > 4 ? 'lineTo' : 'moveTo'](pts[i * 2], pts[i * 2 + 1] + 1.4 * s);
      c2.strokeStyle = v.tipo === 'calda' ? 'rgba(255, 255, 255, .35)' : 'rgba(255, 243, 236, .16)';
      c2.lineWidth = (v.tipo === 'calda' ? 1.6 : 1.2) * s;
      c2.stroke();
    }
    if (v.tipo === 'calda') {
      // faixa fina e lisa: um reflexo comprido no meio dela
      const meio = de ? (v.topo + de.topo) / 2 : v.topo / 2;
      const m = borda(f, null, meio, bufB);
      c2.beginPath();
      for (let i = 10; i <= 22; i++) c2[i > 10 ? 'lineTo' : 'moveTo'](m[i * 2], m[i * 2 + 1]);
      c2.strokeStyle = 'rgba(255, 255, 255, .22)';
      c2.lineWidth = 2 * s;
      c2.lineCap = 'round';
      c2.stroke();
    }
    if (v.tipo === 'pecas') desenharPecasDeFrente(f, v, de);
  }

  // peças encostadas no plástico: girassol em φ, achatadas perto das bordas (o copo é redondo)
  function desenharPecasDeFrente(f: Forma, v: Viva, de: Viva | null) {
    const cfg = PECAS[v.item.visual]!;
    const u0 = de ? de.topo : 0, u1 = v.topo;
    if (u1 - u0 < 0.02) return;
    const y0 = yDe(f, tDe(u0)), y1 = yDe(f, tDe(u1));
    const faixa = y0 - y1;
    const cheia = (v.medida * f.alt * tUnid());               // altura da faixa assentada
    const tam = cheia * cfg.tam * (f.tigela ? 0.8 : 1);
    const rMeio = raio(f, tDe((u0 + u1) / 2)) - parede(f);
    const precisa = Math.min(v.frente.length, Math.round(((Math.PI * rMeio * cheia) / (tam * tam * 0.62)) * cfg.dens));
    const folha = folhaDe(v.item.visual, acordar);
    const visiveis = v.frente.slice(0, precisa).sort((a, b) => Math.sin(a.phi * Math.PI) - Math.sin(b.phi * Math.PI));
    for (const l of visiveis) {
      const phi = l.phi * Math.PI;
      const yb = y0 - faixa * l.v;
      const r = raio(f, tDe(misto(u0, u1, l.v))) - parede(f);
      const x = f.cx - r * Math.cos(phi);
      const y = yb + f.e * r * Math.sin(phi);
      const t = tam * l.esc * Math.min(1, 0.35 + faixa / cheia * 0.65);
      const achata = 0.35 + 0.65 * Math.sin(phi);
      peca(folha, l.q, x, y, t, achata, l.rot, cfg.cor);
    }
  }

  function peca(folha: HTMLCanvasElement | HTMLImageElement | null, q: number, x: number, y: number, t: number, achata: number, rot: number, cor: string) {
    c2.save();
    c2.translate(x, y);
    c2.scale(achata, 1);
    c2.rotate(rot);
    if (folha) {
      c2.drawImage(folha, q * LADO_PECA, 0, LADO_PECA, LADO_PECA, -t / 2, -t / 2, t, t);
    } else {
      c2.fillStyle = cor;
      c2.beginPath();
      c2.ellipse(0, 0, t * 0.38, t * 0.3, 0, 0, TAU);
      c2.fill();
    }
    c2.restore();
  }

  // calda escorrendo pela parede, da borda de baixo dela pra dentro da camada de baixo
  function desenharGotas(f: Forma, v: Viva, lista: Viva[]) {
    const de = abaixoDe(v, lista);
    if (!de || v.enche < 0.3) return;
    const pts = borda(f, de, de.topo, bufA);
    const s = escalaPx();
    const abaixo2 = abaixoDe(de, lista);
    const fundoDe = yDe(f, tDe(abaixo2 ? abaixo2.topo : 0));
    const grossa = v.medida > 1.2 ? 1.5 : 1;
    const corG = css(v.cor), brilho = 'rgba(255, 255, 255, .32)';
    for (const g of v.gotas) {
      const i = Math.round(g.phi * N_ARCO);
      const x = pts[i * 2], y = pts[i * 2 + 1] - 1;
      const achata = 0.4 + 0.6 * SIN[i];
      const larg = 4.2 * s * g.larg * grossa * achata;
      const comp = Math.min((fundoDe - y) * 0.85, 30 * s * g.comp) * saida(limita((v.enche - 0.3) / 0.7));
      if (comp < 2) continue;
      c2.beginPath();
      c2.moveTo(x - larg * 0.9, y);
      c2.bezierCurveTo(x - larg * 0.5, y + comp * 0.3, x - larg * 0.5, y + comp * 0.7, x - larg * 0.5, y + comp - larg * 0.5);
      c2.arc(x, y + comp - larg * 0.5, larg * 0.5, Math.PI, 0, true);
      c2.bezierCurveTo(x + larg * 0.5, y + comp * 0.7, x + larg * 0.5, y + comp * 0.3, x + larg * 0.9, y);
      c2.closePath();
      c2.fillStyle = corG;
      c2.fill();
      c2.beginPath();
      c2.moveTo(x - larg * 0.18, y + 2);
      c2.lineTo(x - larg * 0.18, y + comp - larg * 0.7);
      c2.strokeStyle = brilho;
      c2.lineWidth = Math.max(0.8, larg * 0.22);
      c2.lineCap = 'round';
      c2.stroke();
    }
  }

  // a boca da camada de cima: elipse inteira, com o jeito de cada ingrediente
  function desenharSuperficie(f: Forma, v: Viva, interior: Path2D) {
    const t = tDe(v.topo), y = yDe(f, t), r = raio(f, t) - parede(f);
    const pts = borda(f, v, v.topo, bufA);
    const caminho = new Path2D();
    for (let i = N_ARCO; i >= 0; i--) caminho[i === N_ARCO ? 'moveTo' : 'lineTo'](f.cx - r * COS[i], y - f.e * r * SIN[i]);
    for (let i = 0; i <= N_ARCO; i++) caminho.lineTo(pts[i * 2], pts[i * 2 + 1]);
    caminho.closePath();
    c2.save();
    c2.clip(interior);
    const lista = ordem.map((k) => vivas.get(k)!).filter((w) => w.topo > 0.004);
    const de = abaixoDe(v, lista);
    // calda em cima: a boca mostra o que está embaixo dela, com a calda em fio e poça por cima
    const sob = v.tipo === 'calda' && de ? de : null;
    if (sob && sob.tipo === 'pecas') {
      const cfg = PECAS[sob.item.visual];
      const abaixo = abaixoDe(sob, lista);
      const fundo = cfg?.fundo ? rgbDe(cfg.fundo) : abaixo ? abaixo.cor : rgbDe('#3E1A4F');
      c2.fillStyle = padrao(sob, abaixo && !cfg?.fundo ? abaixo.tipo : 'fundo', fundo, abaixo && !cfg?.fundo ? abaixo.item.id : 'fundo:' + (cfg?.fundo ?? css(fundo)));
    } else if (sob) {
      c2.fillStyle = padrao(sob, sob.tipo, sob.cor, sob.item.id);
    } else if (v.tipo === 'pecas') {
      const cfg = PECAS[v.item.visual];
      const fundo = cfg?.fundo ? rgbDe(cfg.fundo) : de ? de.cor : rgbDe('#3E1A4F');
      c2.fillStyle = padrao(v, de && !cfg?.fundo ? de.tipo : 'fundo', fundo, de && !cfg?.fundo ? de.item.id : 'fundo:' + (cfg?.fundo ?? css(fundo)));
    } else {
      c2.fillStyle = padrao(v, v.tipo, v.cor, v.item.id);
    }
    c2.fill(caminho);
    // luz de cima: mais claro atrás, escurece pra frente; brilho de líquido
    const g = c2.createLinearGradient(0, y - f.e * r, 0, y + f.e * r);
    const liquido = v.tipo === 'calda' || v.tipo === 'acai' || v.tipo === 'creme';
    g.addColorStop(0, liquido ? 'rgba(255, 255, 255, .2)' : 'rgba(255, 255, 255, .1)');
    g.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
    g.addColorStop(1, 'rgba(12, 3, 20, .18)');
    c2.fillStyle = g;
    c2.fill(caminho);
    if (liquido) {
      c2.save();
      c2.translate(f.cx - r * 0.28, y - f.e * r * 0.25);
      c2.scale(1, f.e * 1.1);
      const b = c2.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
      b.addColorStop(0, v.tipo === 'calda' ? 'rgba(255, 255, 255, .42)' : 'rgba(255, 255, 255, .2)');
      b.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c2.fillStyle = b;
      c2.beginPath();
      c2.arc(0, 0, r * 0.45, 0, TAU);
      c2.fill();
      c2.restore();
    }

    if (v.tipo === 'po') {
      // montinho no meio
      c2.save();
      c2.translate(f.cx, y - f.e * r * 0.1);
      c2.scale(1, f.e * 1.4);
      const m = c2.createRadialGradient(0, 0, 0, 0, 0, r * 0.6);
      m.addColorStop(0, 'rgba(255, 255, 255, .45)');
      m.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c2.fillStyle = m;
      c2.beginPath();
      c2.arc(0, 0, r * 0.6, 0, TAU);
      c2.fill();
      c2.restore();
    }
    c2.restore();
    if (v.tipo === 'pecas') desenharMonte(f, v, y, r);
    if (sob?.tipo === 'pecas') desenharMonte(f, sob, y, r);
    if (v.tipo === 'calda') desenharFio(f, v, y, r, !sob || sob.tipo !== 'pecas');
  }

  // calda em cima: uma poça brilhante no meio e o fio em zigue-zague, como a loja faz com o bico
  function desenharFio(f: Forma, v: Viva, y: number, r: number, poca: boolean) {
    const s = escalaPx();
    const grossa = v.medida > 1.2 ? 1.45 : 1;
    const rnd = aleatorio(v.sem);
    const escuro = mistura(v.cor, NOITE, luz(v.cor) > 0.6 ? 0.18 : 0.3);
    if (poca) {
      const rp = r * 0.5 * Math.min(1, 0.4 + v.enche * 0.6);
      c2.beginPath();
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * TAU;
        const k = 1 + 0.14 * Math.sin(3 * a + v.fases[0]) + 0.07 * Math.sin(7 * a + v.fases[1]);
        c2[i ? 'lineTo' : 'moveTo'](f.cx + Math.cos(a) * rp * k, y + Math.sin(a) * rp * k * f.e);
      }
      c2.closePath();
      c2.fillStyle = css(v.cor);
      c2.fill();
      c2.strokeStyle = css(escuro, 0.5);
      c2.lineWidth = 1.2 * s;
      c2.stroke();
    }
    // fio: ida e volta de uma borda à outra, de trás pra frente
    const voltas = 6;
    c2.beginPath();
    for (let i = 0; i <= voltas * 10; i++) {
      const q = i / (voltas * 10);
      const lado = Math.sin(q * voltas * Math.PI) * 0.86;
      const prof = misto(-0.75, 0.8, q) + (rnd() - 0.5) * 0.04;
      const larg = Math.sqrt(Math.max(0, 1 - prof * prof));
      const xx = f.cx + lado * larg * r;
      const yy = y + prof * f.e * r;
      c2[i ? 'lineTo' : 'moveTo'](xx, yy);
    }
    c2.lineJoin = 'round';
    c2.lineCap = 'round';
    c2.strokeStyle = css(escuro, 0.55);
    c2.lineWidth = 4.4 * s * grossa;
    c2.stroke();
    c2.strokeStyle = css(v.cor);
    c2.lineWidth = 3.2 * s * grossa;
    c2.stroke();
    c2.strokeStyle = 'rgba(255, 255, 255, .35)';
    c2.lineWidth = 1 * s;
    c2.stroke();
  }

  // peças por cima: montinho no meio da boca, de trás pra frente
  function desenharMonte(f: Forma, v: Viva, y: number, r: number) {
    const cfg = PECAS[v.item.visual]!;
    const cheia = v.medida * f.alt * tUnid();
    const tam = cheia * cfg.tam * cfg.topo * (f.tigela ? 0.85 : 0.92) * Math.min(1, 0.3 + v.enche * 0.7);
    const area = Math.PI * r * r;
    const n = Math.min(v.monte.length, Math.round((area / (tam * tam * 1.1)) * cfg.dens * 0.8 * v.enche));
    const folha = folhaDe(v.item.visual, acordar);
    const pecas = v.monte.slice(0, n).map((l) => {
      const rr = l.v * (r - tam * 0.32);
      const x = f.cx + Math.cos(l.phi) * rr;
      const yy = y + Math.sin(l.phi) * rr * f.e;
      const sobe = (1 - l.v * l.v) * tam * 0.55;          // mais alto no meio
      return { l, x, y: yy - sobe, chao: yy };
    }).sort((a, b) => a.chao - b.chao);
    for (const p of pecas) peca(folha, p.l.q, p.x, p.y, tam * p.l.esc, 1, p.l.rot * 0.25, cfg.cor);
  }

  // o fio, o pó ou as peças caindo da Nuvinha
  function desenharDerrame(f: Forma) {
    const d = derrame;
    const s = escalaPx();
    if (d && (d.viva.tipo === 'acai' || d.viva.tipo === 'creme' || d.viva.tipo === 'calda')) {
      const org = o.origem?.() ?? { x: f.cx, y: yDe(f, 1) - f.alt * 0.4 };
      const larg = (d.viva.tipo === 'calda' ? (d.viva.medida > 1.2 ? 6 : 4.2) : 11) * s;
      const y0 = d.fase === 'soltando' ? d.cauda : org.y;
      const y1 = d.cabeca;
      if (y1 - y0 > 1) {
        c2.beginPath();
        const passos = 18;
        for (let i = 0; i <= passos; i++) {
          const q = i / passos, yy = misto(y0, y1, q);
          const afina = 0.75 + 0.25 * Math.min(1, q * 3);
          const xx = org.x + Math.sin(yy * 0.045 + relogio * 14) * 1.3 * s - (larg * afina) / 2;
          c2[i ? 'lineTo' : 'moveTo'](xx, yy);
        }
        for (let i = passos; i >= 0; i--) {
          const q = i / passos, yy = misto(y0, y1, q);
          const afina = 0.75 + 0.25 * Math.min(1, q * 3);
          c2.lineTo(org.x + Math.sin(yy * 0.045 + relogio * 14) * 1.3 * s + (larg * afina) / 2, yy);
        }
        c2.closePath();
        const g = c2.createLinearGradient(org.x - larg / 2, 0, org.x + larg / 2, 0);
        g.addColorStop(0, css(mistura(d.viva.cor, NOITE, 0.35)));
        g.addColorStop(0.35, css(mistura(d.viva.cor, BRANCO, 0.18)));
        g.addColorStop(1, css(mistura(d.viva.cor, NOITE, 0.25)));
        c2.fillStyle = g;
        c2.fill();
        // ponta redonda caindo
        if (d.fase === 'caindo') {
          c2.beginPath();
          c2.arc(org.x, y1, larg * 0.55, 0, TAU);
          c2.fill();
        }
      }
    }
    for (const p of particulas) {
      if (p.q >= 0 && p.vis) {
        peca(folhaDe(p.vis, acordar), p.q, p.x, p.y, p.r, 1, p.rot, css(p.cor));
      } else {
        c2.fillStyle = css(p.cor);
        c2.beginPath();
        c2.arc(p.x, p.y, p.r, 0, TAU);
        c2.fill();
      }
    }
  }

  function arcoBoca(f: Forma, lado: 'tras' | 'frente') {
    const r = raio(f, 1), y = yDe(f, 1);
    const s = escalaPx();
    c2.beginPath();
    for (let i = 0; i <= N_ARCO; i++) {
      const x = f.cx - r * COS[i], yy = y + (lado === 'tras' ? -1 : 1) * f.e * r * SIN[i];
      c2[i ? 'lineTo' : 'moveTo'](x, yy);
    }
    c2.lineCap = 'round';
    if (lado === 'tras') {
      c2.strokeStyle = 'rgba(255, 243, 236, .42)';
      c2.lineWidth = 1.6 * s;
      c2.stroke();
    } else {
      c2.strokeStyle = 'rgba(255, 255, 255, .85)';
      c2.lineWidth = 2.6 * s;
      c2.stroke();
      // a dobrinha da borda: uma segunda linha logo abaixo
      c2.beginPath();
      for (let i = 0; i <= N_ARCO; i++) c2[i ? 'lineTo' : 'moveTo'](f.cx - r * 0.985 * COS[i], y + 4 * s + f.e * r * 0.985 * SIN[i]);
      c2.strokeStyle = 'rgba(255, 255, 255, .25)';
      c2.lineWidth = 1.2 * s;
      c2.stroke();
    }
  }

  // plástico por cima de tudo: sombra redonda, reflexos, paredes, fundo, borda e a estampa
  function desenharPlastico(f: Forma, interior: Path2D) {
    const s = escalaPx();
    const silhueta = caminhoSilhueta(f);
    c2.save();
    c2.clip(silhueta);
    // volume: as bordas escurecem (o líquido é visto de raspão) e o meio fica limpo
    const g = c2.createLinearGradient(f.cx - f.rTopo, 0, f.cx + f.rTopo, 0);
    g.addColorStop(0, 'rgba(14, 3, 24, .55)');
    g.addColorStop(0.13, 'rgba(14, 3, 24, .16)');
    g.addColorStop(0.32, 'rgba(14, 3, 24, 0)');
    g.addColorStop(0.7, 'rgba(14, 3, 24, 0)');
    g.addColorStop(0.88, 'rgba(14, 3, 24, .2)');
    g.addColorStop(1, 'rgba(14, 3, 24, .6)');
    c2.fillStyle = g;
    c2.fill(interior);
    estampa(f);
    // reflexos compridos (seguem a parede inclinada)
    reflexo(f, -0.86, -0.7, 0.3, 0.07);
    reflexo(f, -0.8, -0.74, 0.5, 0.12);
    reflexo(f, 0.66, 0.73, 0.28, 0.06);
    c2.restore();

    // paredes e fundo
    c2.lineCap = 'round';
    const passos = f.tigela ? 14 : 1;
    for (const lado of [-1, 1]) {
      c2.beginPath();
      for (let k = 0; k <= passos; k++) {
        const t = misto(0.012, 0.995, k / passos);
        c2[k ? 'lineTo' : 'moveTo'](f.cx + lado * raio(f, t), yDe(f, t));
      }
      c2.strokeStyle = lado < 0 ? 'rgba(255, 255, 255, .55)' : 'rgba(255, 255, 255, .38)';
      c2.lineWidth = 1.5 * s;
      c2.stroke();
    }
    const r0 = raio(f, 0), y0 = yDe(f, 0);
    c2.beginPath();
    for (let i = 0; i <= N_ARCO; i++) c2[i ? 'lineTo' : 'moveTo'](f.cx - r0 * COS[i], y0 + f.e * r0 * SIN[i]);
    c2.strokeStyle = 'rgba(255, 255, 255, .42)';
    c2.lineWidth = 1.4 * s;
    c2.stroke();
    const rf = raio(f, T_FUNDO), yf = yDe(f, T_FUNDO);
    c2.beginPath();
    for (let i = 0; i <= N_ARCO; i++) c2[i ? 'lineTo' : 'moveTo'](f.cx - rf * COS[i], yf + f.e * rf * SIN[i]);
    c2.strokeStyle = 'rgba(255, 255, 255, .18)';
    c2.lineWidth = 1 * s;
    c2.stroke();
    arcoBoca(f, 'frente');
  }

  function reflexo(f: Forma, a: number, b: number, alfa: number, t0: number) {
    c2.beginPath();
    const passos = f.tigela ? 10 : 1;
    for (let k = 0; k <= passos; k++) {
      const t = misto(t0, 0.93, k / passos);
      c2[k ? 'lineTo' : 'moveTo'](f.cx + raio(f, t) * a, yDe(f, t));
    }
    for (let k = passos; k >= 0; k--) {
      const t = misto(t0, 0.93, k / passos);
      c2.lineTo(f.cx + raio(f, t) * b, yDe(f, t));
    }
    c2.closePath();
    const g = c2.createLinearGradient(0, yDe(f, 0.93), 0, yDe(f, t0));
    g.addColorStop(0, `rgba(255, 255, 255, ${alfa})`);
    g.addColorStop(0.55, `rgba(255, 255, 255, ${alfa * 0.55})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c2.fillStyle = g;
    c2.fill();
  }

  // estampa do copo: faixa de nuvens embaixo e o logo enrolado no plástico (segue a curva do copo)
  let carimbo: HTMLCanvasElement | null = null;
  function estampa(f: Forma) {
    const s = escalaPx();
    // nuvens: duas fileiras de bolhas redondas (a de trás lilás e mais alta), seguindo a curva do copo
    const tB = f.tigela ? 0.16 : 0.085;
    const ponto = (phi: number, t: number): [number, number] => {
      const r = raio(f, t) + 0.6;
      return [f.cx - r * Math.cos(phi), yDe(f, t) + f.e * r * Math.sin(phi)];
    };
    const fileira = (base: number, sem: number, larg: [number, number], cor: CanvasGradient | string) => {
      const rnd = aleatorio(sem);
      const rr = raio(f, base);
      c2.beginPath();
      let primeiro = true;
      for (let a = -0.06; a < 1.06;) {
        const w = larg[0] + rnd() * (larg[1] - larg[0]);
        // bolha redonda na tela: altura ~ metade da largura que ela ocupa na frente do copo
        const h = (0.5 * w * Math.PI * rr) / f.alt;
        for (let i = 0; i <= 10; i++) {
          const q = i / 10;
          const phi = limita(a + w * q, 0, 1) * Math.PI;
          const [x, y] = ponto(phi, base + h * Math.sqrt(Math.max(0, Math.sin(q * Math.PI))));
          if (primeiro) { c2.moveTo(x, y); primeiro = false; } else c2.lineTo(x, y);
        }
        a += w * 0.86;
      }
      for (let i = N_ARCO; i >= 0; i--) {
        const [x, y] = ponto((i / N_ARCO) * Math.PI, -0.03);
        c2.lineTo(x, y);
      }
      c2.closePath();
      c2.fillStyle = cor;
      c2.fill();
    };
    const gN = c2.createLinearGradient(0, yDe(f, tB + 0.08), 0, yDe(f, 0));
    gN.addColorStop(0, 'rgba(255, 248, 244, .98)');
    gN.addColorStop(0.75, 'rgba(246, 232, 252, .98)');
    gN.addColorStop(1, 'rgba(214, 196, 255, .98)');
    fileira(tB + 0.03, 3, [0.1, 0.16], 'rgba(214, 196, 255, .92)');
    fileira(tB, 7, [0.08, 0.13], gN);
    // o tamanho impresso na faixa
    if (tamanho && f.rTopo > 40) {
      const [x, y] = ponto(Math.PI / 2, tB * 0.42);
      c2.fillStyle = 'rgba(58, 15, 92, .8)';
      c2.font = `800 ${Math.max(8, 8.5 * s)}px ${fonte}`;
      c2.textAlign = 'center';
      c2.textBaseline = 'middle';
      c2.fillText(tamanho.recipiente === 'tigela' ? 'AÇAÍ DO PARÁ' : `${tamanho.ml} ML`, x, y);
    }

    // logo: carimbo (logo creme com contorno roxo) enrolado no cilindro em fatias verticais
    if (!logo?.ok) return;
    if (!carimbo) {
      const lw = 520, lh = Math.round((lw * logo.img.naturalHeight) / logo.img.naturalWidth);
      const pad = 10;
      carimbo = novoCanvas(lw + pad * 2, lh + pad * 2);
      const cc = carimbo.getContext('2d')!;
      const tinta = novoCanvas(lw, lh);
      const tc = tinta.getContext('2d')!;
      tc.drawImage(logo.img, 0, 0, lw, lh);
      tc.globalCompositeOperation = 'source-in';
      tc.fillStyle = 'rgba(34, 8, 54, .55)';
      tc.fillRect(0, 0, lw, lh);
      for (let a = 0; a < 16; a++) cc.drawImage(tinta, pad + Math.cos((a / 16) * TAU) * 5, pad + Math.sin((a / 16) * TAU) * 5);
      cc.drawImage(logo.img, pad, pad, lw, lh);
    }
    const tLogo = f.tigela ? 0.6 : 0.58;
    const r = raio(f, tLogo) + 0.8;
    const span = f.tigela ? 0.36 * Math.PI : 0.52 * Math.PI;
    const alturaLogo = (span * r) / (carimbo.width / carimbo.height);
    const yC = yDe(f, tLogo);
    const fatias = 48;
    c2.globalAlpha = 0.94;
    for (let i = 0; i < fatias; i++) {
      const u0 = i / fatias, u1 = (i + 1) / fatias;
      const p0 = Math.PI / 2 + (u0 - 0.5) * span, p1 = Math.PI / 2 + (u1 - 0.5) * span;
      const x0 = f.cx - r * Math.cos(p0), x1 = f.cx - r * Math.cos(p1);
      const pm = (p0 + p1) / 2;
      const y = yC + f.e * r * Math.sin(pm) - alturaLogo / 2;
      const sx = u0 * carimbo.width, sw = carimbo.width / fatias;
      c2.drawImage(carimbo, sx, 0, sw, carimbo.height, x0, y, x1 - x0 + 0.6, alturaLogo);
    }
    c2.globalAlpha = 1;
  }

  // linhas das etiquetas: da parede do copo até a etiqueta
  let rotulosAtuais: Rotulo[] = [];
  function desenharLinhas(f: Forma) {
    if (!rotulosAtuais.length) return;
    const s = escalaPx();
    c2.lineWidth = 1;
    for (const r of rotulosAtuais) {
      const v = vivas.get(r.k);
      if (!v) continue;
      const tm = tDe(Math.max(0, r.yCamada));
      const xParede = f.cx + raio(f, tm) + 3;
      const yp = yDe(f, tm);
      c2.strokeStyle = 'rgba(255, 243, 236, .4)';
      c2.beginPath();
      c2.moveTo(xParede + 2, yp);
      const xm = misto(xParede, r.x, 0.55);
      c2.bezierCurveTo(xm, yp, xm, r.y, r.x - 6, r.y);
      c2.stroke();
      c2.fillStyle = 'rgba(255, 243, 236, .85)';
      c2.beginPath();
      c2.arc(xParede, yp, 2.3 * Math.max(0.8, s), 0, TAU);
      c2.fill();
    }
  }

  // posição das etiquetas: na altura do meio de cada camada, sem encavalar
  function calcularRotulos() {
    if (!forma || !o.aoRotular) return;
    const f = forma;
    const h = o.alturaRotulo?.() ?? 30;
    const lim = o.limitesRotulo?.() ?? { topo: h / 2 + 8, baixo: H - h / 2 - 8 };
    const lista: Rotulo[] = [];
    let abaixo = 0;
    for (const k of ordem) {
      const v = vivas.get(k)!;
      if (v.saindo) continue;
      const meioU = (abaixo + Math.max(v.topo, abaixo)) / 2;
      abaixo = Math.max(abaixo, v.topo);
      lista.push({ k, y: yDe(f, tDe(meioU)), yCamada: meioU, x: f.cx + f.rTopo + Math.max(22, f.rTopo * 0.3) });
    }
    // de baixo pra cima, cada uma pelo menos h acima da anterior; se passar do topo, desce todo mundo
    for (let i = 0; i < lista.length; i++) {
      lista[i].y = Math.min(lista[i].y, lim.baixo);
      if (i) lista[i].y = Math.min(lista[i].y, lista[i - 1].y - h);
    }
    for (let i = lista.length - 1; i >= 0; i--) {
      if (i === lista.length - 1) lista[i].y = Math.max(lista[i].y, lim.topo);
      else lista[i].y = Math.max(lista[i].y, lista[i + 1].y + h);
    }
    rotulosAtuais = lista;
    const assinatura = lista.map((r) => `${r.k}:${Math.round(r.y)}:${Math.round(r.x)}`).join('|');
    if (assinatura !== ultimosRotulos) {
      ultimosRotulos = assinatura;
      o.aoRotular(lista);
    }
  }

  // =============================================================================================
  // Movimento
  // =============================================================================================
  function superficieY(f: Forma) {
    let topo = 0;
    for (const k of ordem) { const v = vivas.get(k)!; if (!v.saindo) topo = Math.max(topo, v.topo); }
    return yDe(f, tDe(topo));
  }

  function comecarDerrame() {
    while (fila.length) {
      const k = fila.shift()!;
      const v = vivas.get(k);
      if (!v || v.saindo) continue;
      const org = o.origem?.() ?? { x: forma!.cx, y: yDe(forma!, 1) - forma!.alt * 0.4 };
      const vel = rapido ? 1.6 : 1;
      derrame = {
        viva: v, fase: 'caindo', t: 0, dur: ({ acai: 0.8, creme: 0.75, calda: 0.6, po: 0.7, pecas: 0.65 }[v.tipo]) / vel,
        cabeca: org.y, vCabeca: 120, cauda: org.y, vCauda: 0, primeiro: false, soltas: 0,
      };
      o.aoDerramar?.('comecou', k, v.item);
      return;
    }
  }

  function passoDerrame(dt: number, f: Forma) {
    const d = derrame;
    if (!d) return;
    const org = o.origem?.() ?? { x: f.cx, y: yDe(f, 1) - f.alt * 0.4 };
    const ySup = superficieY(f);
    const G = f.alt * 11;
    const v = d.viva;
    d.t += dt;
    if (v.saindo) { derrame = null; return; }
    const liquido = v.tipo === 'acai' || v.tipo === 'creme' || v.tipo === 'calda';
    if (liquido) {
      if (d.fase === 'caindo') {
        d.vCabeca += G * dt;
        d.cabeca += d.vCabeca * dt;
        if (d.cabeca >= ySup) { d.cabeca = ySup; d.fase = 'enchendo'; d.t = 0; respingo(org.x, ySup, v.cor, 7); v.onda = 3 * escalaPx(); }
      } else {
        d.cabeca = ySup;
        v.enche = Math.min(1, saida(Math.min(1, d.t / d.dur)));
        if (Math.random() < dt * 14) respingo(org.x, ySup, v.cor, 1);
        if (d.fase === 'enchendo' && d.t > d.dur * 0.75) { d.fase = 'soltando'; d.cauda = org.y; d.vCauda = 0; }
        if (d.fase === 'soltando') {
          d.vCauda += G * dt;
          d.cauda += d.vCauda * dt;
          if (d.cauda >= ySup - 1 && v.enche >= 1) acabarDerrame();
        }
      }
    } else {
      // pó: grãozinhos caindo · peças: as fotos caindo girando
      const pecas = v.tipo === 'pecas';
      const total = pecas ? 9 : 90, janela = pecas ? 0.42 : 0.5;
      const devidas = Math.min(total, Math.floor((d.t / janela) * total));
      const larg = Math.max(10, f.rTopo * 0.5);
      while (d.soltas < devidas) {
        d.soltas++;
        const tam = pecas ? v.medida * f.alt * tUnid() * (PECAS[v.item.visual]?.tam ?? 0.6) * 0.85 : (0.9 + Math.random() * 1.4) * escalaPx();
        particulas.push({
          x: org.x + (Math.random() - 0.5) * larg, y: org.y + Math.random() * 6, vx: (Math.random() - 0.5) * 30, vy: 60 + Math.random() * 90,
          r: tam, cor: pecas ? rgbDe(PECAS[v.item.visual]?.cor ?? '#fff') : mistura(v.cor, BRANCO, Math.random() * 0.4),
          rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8, q: pecas ? 4 + Math.floor(Math.random() * 4) : -1, vis: v.item.visual,
          morre: ySup + (Math.random() - 0.3) * f.e * f.rTopo * 0.8, sobe: false,
        });
      }
      if (d.primeiro) {
        if (d.fase === 'caindo') { d.fase = 'enchendo'; d.t = 0; }
        v.enche = Math.min(1, saida(Math.min(1, d.t / d.dur)));
        if (v.enche >= 1 && d.soltas >= total && !particulas.length) acabarDerrame();
      }
    }
  }

  function acabarDerrame() {
    if (!derrame) return;
    derrame.viva.enche = 1;
    const k = derrame.viva.k, item = derrame.viva.item;
    derrame = null;
    o.aoDerramar?.('acabou', k, item);
  }

  function respingo(x: number, y: number, cor: RGB, n: number) {
    const s = escalaPx();
    for (let i = 0; i < n; i++) {
      particulas.push({
        x: x + (Math.random() - 0.5) * 6, y: y - 2, vx: (Math.random() - 0.5) * 140 * s, vy: -(80 + Math.random() * 160) * s,
        r: (1 + Math.random() * 1.8) * s, cor: mistura(cor, BRANCO, 0.1), rot: 0, vr: 0, q: -1, morre: y + 2, sobe: true,
      });
    }
  }

  function passoParticulas(dt: number, f: Forma) {
    const G = f.alt * 11;
    for (const p of particulas) {
      p.vy += G * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.sobe && p.vy > 0) p.sobe = false;
      if (!p.sobe && p.y >= p.morre) {
        p.r = -1;
        if (derrame && !derrame.primeiro) { derrame.primeiro = true; derrame.viva.onda = 2.2 * escalaPx(); }
      }
    }
    particulas = particulas.filter((p) => p.r > 0);
  }

  function quadro(agora: number) {
    raf = 0;
    if (pausado || destruido) return;
    const dt = Math.min(0.05, Math.max(0, (agora - ultimo) / 1000));
    ultimo = agora;
    relogio += dt;
    let mexendo = false;
    if (forma && alvoForma) {
      const k = 1 - Math.exp(-dt / 0.12);
      for (const chave of ['cx', 'base', 'alt', 'rTopo', 'rFundo', 'tigela', 'e'] as const) {
        const d = alvoForma[chave] - forma[chave];
        if (Math.abs(d) > 0.05 || (chave === 'tigela' && Math.abs(d) > 0.002) || (chave === 'e' && Math.abs(d) > 0.0005)) { forma[chave] += d * k; mexendo = true; } else forma[chave] = alvoForma[chave];
      }
      if (Math.abs(capAlvo - cap) > 0.01) { cap += (capAlvo - cap) * k; mexendo = true; } else cap = capAlvo;
    }
    if (!derrame && fila.length) comecarDerrame();
    if (forma) passoDerrame(dt, forma);
    if (derrame || particulas.length) mexendo = true;
    if (forma) passoParticulas(dt, forma);

    // molas das alturas
    const a = alvos();
    for (const k of [...ordem]) {
      const v = vivas.get(k)!;
      const alvo = a.get(k)!;
      const ac = 260 * (alvo - v.topo) - 26 * v.vel;
      v.vel += ac * dt;
      v.topo += v.vel * dt;
      if (Math.abs(alvo - v.topo) > 0.002 || Math.abs(v.vel) > 0.01) mexendo = true;
      else { v.topo = alvo; v.vel = 0; }
      if (v.onda > 0.05) { v.onda *= Math.exp(-dt / 0.55); mexendo = true; } else v.onda = 0;
      if (v.saindo && Math.abs(alvo - v.topo) < 0.01 && Math.abs(v.vel) < 0.05) {
        vivas.delete(k);
        ordem = ordem.filter((x) => x !== k);
        mexendo = true;
      }
    }
    // inclinação da chacoalhada (mola)
    if (Math.abs(inclina) > 1e-4 || Math.abs(vInclina) > 1e-4) {
      vInclina += (-90 * inclina - 9 * vInclina) * dt;
      inclina += vInclina * dt;
      mexendo = true;
    } else { inclina = 0; vInclina = 0; }

    if (mexendo || sujo) {
      sujo = false;
      calcularRotulos();
      desenhar();
    }
    if (mexendo) raf = requestAnimationFrame(quadro);
  }

  // ---------- partida ----------
  const observador = new ResizeObserver(() => medir());
  observador.observe(canvas);
  medir();

  return {
    definir,
    chacoalhar(forca: number) {
      vInclina += limita(forca, -1, 1) * 0.9;
      for (const v of vivas.values()) v.onda = Math.min(6, v.onda + Math.abs(forca) * 4) * escalaPx();
      acordar();
    },
    medir,
    pausar(sim: boolean) {
      pausado = sim;
      if (sim && raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!sim) acordar();
    },
    destruir() {
      destruido = true;
      if (raf) cancelAnimationFrame(raf);
      observador.disconnect();
    },
    derramando: () => !!derrame || fila.length > 0,
  };
}

// =============================================================================================
// Foto estática de um copo (combos, cartão de compartilhar): espera as fotos das peças e o logo
// =============================================================================================
export async function fotoDoCopo(tamanho: Tamanho, ids: string[], largura: number, altura: number, opcoes: { caixa?: Caixa; logo?: string; escala?: number } = {}) {
  const escala = opcoes.escala ?? Math.min(window.devicePixelRatio || 1, 2);
  const logo = opcoes.logo ?? '/midia/marca/logo-nuvem.png';
  const visuais = new Set(ids.map((id) => itemPorId(id)?.visual).filter((v): v is Visual => !!v && !!PECAS[v]));
  await Promise.all([esperarImagem(logo), ...[...visuais].map((v) => esperarImagem(fotoDasPecas(v)))]);
  const canvas = novoCanvas(largura * escala, altura * escala);
  // canvas fora do documento não tem caixa: mede pelo tamanho pedido
  canvas.getBoundingClientRect = () => ({ width: largura, height: altura, x: 0, y: 0, top: 0, left: 0, right: largura, bottom: altura, toJSON() {} }) as DOMRect;
  const copo = criarCopo({
    canvas, logo, semAnimacao: true, dpr: escala,
    caixa: () => opcoes.caixa ?? { x: largura * 0.1, y: altura * 0.08, w: largura * 0.8, h: altura * 0.86 },
  });
  copo.definir(tamanho, ids.map((id, i) => ({ k: `${i}:${id}`, id })));
  await new Promise<void>((pronto) => requestAnimationFrame(() => requestAnimationFrame(() => pronto())));
  copo.destruir();
  return canvas;
}
