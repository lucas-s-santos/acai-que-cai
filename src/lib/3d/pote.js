// Pote 3D da Céu Roxo (three.js) — o momento assinatura do hero.
//
// Por que 3D de verdade e não uma sequência de quadros (como a referência faz com Lottie):
// 342 quadros pesam ~16 MB e ficam borrados em tela grande; aqui o pote pesa ~300 KB de textura,
// fica nítido em qualquer resolução, reage ao mouse e o roteiro inteiro é uma FUNÇÃO PURA do
// progresso da rolagem — rolar pra trás desfaz tudo, sem estado escondido pra dessincronizar.
//
// Contrato (PLANO.md):
//   const pote = await criarPote({ canvas, pasta: 'midia/pote/' }); // rejeita se WebGL falhar
//   pote.progresso(p)  0..1  jornada do hero (scrub)
//   pote.saida(s)      0..1  encolhe, gira −25° e some
//   pote.ponteiro(x,y) −1..1 inclinação sutil
//   pote.pausar(bool)  para o laço de desenho quando o hero não está na tela
//   pote.destruir()
// Também exporta peças do purê (texturasAcai, geoSuperficieAcai, geoBaga, semente) pro montador 3D.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GRAU = Math.PI / 180;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (a, b, v) => { const t = limita((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const saidaCubica = (t) => 1 - (1 - t) ** 3;
const misto = (a, b, t) => a + (b - a) * t;

// Gerador pseudoaleatório com semente: nuvens e bagas fazem SEMPRE o mesmo caminho,
// senão rolar pra trás e pra frente mostraria trajetórias diferentes.
export function semente(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// Medidas tiradas da foto fontes/pote-vistas.jpg (em pixels da foto), escaladas pra que o corpo
// tenha 1 unidade de altura. y = 0 é o fundo do pote.
// ---------------------------------------------------------------------------------------------
const R_TOPO = 264.5 / 419;          // 0.631 — raio do corpo logo abaixo da tampa
const R_BASE = 226 / 419;            // 0.539 — raio no fundo (o pote é um cone invertido)
const raioCorpo = (y) => R_BASE + (R_TOPO - R_BASE) * y;
const Y_ROTULO = 0.025;              // abaixo disso é a quina arredondada do fundo (sem rótulo)
const Y_BOCA = 1.10;                 // borda da boca: fica escondida debaixo da tampa
const Y_TAMPA = 0.995;               // onde começa a saia da tampa
const R_TAMPA = 297 / 419;           // 0.709 — a tampa é um pouco mais larga que o corpo
const R_INT_BOCA = 0.618;            // parede interna (espessura do plástico ~0.013)
const R_INT_FUNDO = 0.527;
const Y_INT_FUNDO = 0.02;
const raioInterno = (y) => R_INT_FUNDO + (R_INT_BOCA - R_INT_FUNDO) * (y - Y_INT_FUNDO) / (Y_BOCA - Y_INT_FUNDO);
const CENTRO = 0.6;                  // pivô no meio da altura total, pra girar "no próprio eixo"
// Altura "de tela" do pote: fundo → topo da tampa é 1.205, mas com a perspectiva e a tampa
// inclinada pra câmera ele ocupa ~15% a mais. Calibrado medindo o canvas: h=0.55 → 55% da tela.
const ALTURA = 1.38;
const LARGURA = 1.6;

// Câmera fixa: quem anda é o pote. Lente fechada (20°) = pouca distorção, cara de foto de produto.
const FOV = 20;
const DIST = 17;

// ---------------------------------------------------------------------------------------------
// Roteiro. Cada canal é uma lista de [p, valor] interpolada por cúbica monótona (Fritsch–Carlson):
// a velocidade é contínua entre chaves (nada de "trancos" a cada pose) e não ultrapassa os valores
// (sem pote passando do ponto e voltando). Posição em coordenadas normalizadas da tela
// (x −1 esquerda … +1 direita, y −1 baixo … +1 cima) — o site.js diagrama o texto em volta disso.
// ---------------------------------------------------------------------------------------------
function pista(chaves) {
  const n = chaves.length;
  const xs = chaves.map((c) => c[0]);
  const ys = chaves.map((c) => c[1]);
  const d = [];
  const m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

const ROTEIRO = {
  // tela. Na abertura (y −0.13, h 0.49) a tampa fica ~38 px abaixo do pé do "Açaí que cai" em
  // 1440×900: com −0.10/0.55 ela encostava nas letras, e tangente parece erro. Em janela mais
  // larga que isso (o título cresce com a largura) quem segura a folga é o encaixe (FAIXAS, abaixo).
  // (o brilho lavanda do site.js segue estas mesmas chaves)
  x: pista([[0, 0], [0.15, 0], [0.25, 0.45], [0.42, 0.45], [0.50, 0], [0.665, 0], [0.77, 0.40], [1, 0.40]]),
  y: pista([[0, -0.13], [0.15, -0.13], [0.25, -0.02], [0.42, -0.02], [0.50, -0.05], [0.665, -0.05], [0.77, 0.12], [1, 0.12]]),
  // (inclinado pra frente a silhueta cresce ~25%: o h cai junto pra o tamanho percebido ficar igual)
  h: pista([[0, 0.49], [0.15, 0.49], [0.25, 0.60], [0.33, 0.57], [0.42, 0.50], [0.50, 0.48], [0.665, 0.45], [0.77, 0.46], [1, 0.46]]),
  // giro no próprio eixo (Y do pote): −15° é o 3/4 da abertura; +360° mostra as costas com a tabela
  giro: pista([[0, -15], [0.17, -15], [0.41, 345], [0.50, 360], [1, 360]]),
  // tombo pra frente (X): 9° deixa ver um pouco da tampa; 270° = fundo de frente; 450° = tampa de frente.
  // Logo depois que a tampa sai (.64 → .70) ele volta ~24°: com a boca 100% de frente o pote vira
  // um anel chapado; meio de lado aparece a espessura da borda, a parede de dentro e o brilho
  // correndo pelo purê enquanto inclina.
  tomba: pista([[0, 9], [0.17, 9], [0.40, 34], [0.45, 70], [0.525, 270], [0.55, 270], [0.605, 450],
    [0.64, 450], [0.70, 426], [0.78, 382], [1, 380]]),
  // deitar (Z de tela): 0 em pé; ~107° = boca virada pra baixo-esquerda pra derramar
  deita: pista([[0, 0], [0.44, 0], [0.49, -9], [0.555, 7], [0.61, 0], [0.665, 0], [0.785, 106], [1, 108]]),
};

// Celular em pé: não existe "metade direita" livre (o texto ocupa a largura toda), então o pote
// fica centralizado, menor, e procura a faixa vazia de cada tela (medida em 390×844 com o CSS de
// retrato do estilo.css): entre o título e o texto na abertura, em cima do texto na tela 2 (que
// desce), entre o título e os ícones na 3, embaixo do botão na 4 (que sobe) — e o fio de purê sai
// pela borda de baixo em vez de cruzar o texto. Se o layout das telas mudar no celular, é aqui.
// Celular mais baixo (barra do Safari, navegador do Instagram: 390×664, 390×620) usa estas mesmas
// chaves e o encaixe (FAIXAS) desliza/encolhe o pote até caber entre os textos.
const RETRATO = {
  y: pista([[0, 0.03], [0.15, 0.03], [0.25, 0.48], [0.42, 0.48], [0.50, 0.21], [0.665, 0.21], [0.77, -0.42], [1, -0.42]]),
  h: pista([[0, 0.29], [0.15, 0.29], [0.25, 0.31], [0.42, 0.29], [0.50, 0.24], [0.665, 0.24], [0.77, 0.26], [1, 0.26]]),
};

// Faixa livre de cada tela do hero: o texto que fica em cima e embaixo do pote (seletores do
// index.html, medidos no palco do hero — ver encaixar()). As chaves acima foram afinadas em
// 1440×900, 1280×800 e 390×844, mas o título é em vw (cresce com a LARGURA), o pote é fração da
// ALTURA e o resto do texto é em rem: numa janela de verdade (tela menos as barras do navegador:
// 1366×650, 1440×790, celular com a barra do Safari ou dentro do Instagram) a tampa subia no
// "Açaí que cai" e no "ponto." e, no celular, o pote cobria o parágrafo e o botão. Mais
// chaves por proporção nunca cobrem todo aparelho; medir o texto cobre.
// Só conta o que está na mesma coluna do pote: no desktop o "direto" e o "do céu" ficam dos
// lados dele e a linha pontilhada passa por trás (de propósito); no celular estreito eles viram teto.
// peso(p) = quando a regra vale. Sem "deitado" = só no celular em pé (deitado o pote vai pra direita
// nas telas 2 e 4 e o texto fica à esquerda, não tem o que medir).
const FAIXAS = [
  { // abertura (sai junto com o pote indo pra direita)
    peso: (p) => 1 - suave(0.15, 0.25, p),
    deitado: { cima: ['.hero__grande', '.rota__ponta'], baixo: ['.hero__rolar', '.hero__chamada'] },
    retrato: { cima: ['.hero__grande', '.rota__ponta'], baixo: ['.hero__chamada'] },
  },
  { // tela 2 em pé: o pote em cima, o texto embaixo
    peso: (p) => suave(0.15, 0.22, p) * (1 - suave(0.42, 0.47, p)),
    retrato: { cima: [], baixo: ['.tela--2 .rotulo'] },
  },
  { // tela 3: entre o título e os ícones. Já encaixado quando as letras começam a subir (site.js,
    // .495: pegando a regra no meio da subida, a tampa raspava nelas); solta quando o título sai
    // (.585) e a tampa salta.
    peso: (p) => suave(0.44, 0.495, p) * (1 - suave(0.60, 0.64, p)),
    deitado: { cima: ['.titulo-textura'], baixo: ['.icones-circulo'] },
    retrato: { cima: ['.titulo-textura'], baixo: ['.icones-circulo'] },
  },
  { // tela 4 em pé: derrama embaixo do botão (o fio sai pela borda de baixo)
    peso: (p) => suave(0.70, 0.77, p),
    retrato: { cima: ['.tela--4 .botao'], baixo: [] },
  },
];

// Janelas dos acontecimentos (em p)
const TAMPA_INI = 0.595, TAMPA_FIM = 0.69;   // tampa treme, salta, gira e voa pra fora
const NUVEM_INI = 0.612, NUVEM_FIM = 0.80;   // nuvenzinhas estouram da boca e sobem flutuando
const NUVEM_POSE = 0.625;                    // pose do pote no instante do estouro
const JATO_INI = 0.755, JATO_FIM = 0.985;    // purê escorre

const N_NUVENS = 8;
const N_BAGAS = 16;

// ---------------------------------------------------------------------------------------------
// Geometrias auxiliares
// ---------------------------------------------------------------------------------------------

// Remapeia o UV de um CircleGeometry: k = que fração do raio da imagem o disco mostra.
function discoComUV(raio, k, segmentos = 96) {
  const g = new THREE.CircleGeometry(raio, segmentos);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * k, 0.5 + (uv.getY(i) - 0.5) * k);
  return g;
}

// Arco de pontos (r, y) pro perfil de torno
function arco(lista, cx, cy, r, a0, a1, n) {
  for (let i = 0; i <= n; i++) {
    const a = (a0 + (a1 - a0) * (i / n)) * GRAU;
    lista.push(new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
  }
}

// Perfil da tampa, percorrido de dentro pra fora (o sentido define pra onde a normal aponta):
// centro da face de baixo → parede interna da saia → bainha de baixo → saia → lábio de cima → topo.
function perfilTampa() {
  const p = [];
  p.push(new THREE.Vector2(0.0, 0.168));
  p.push(new THREE.Vector2(0.636, 0.168));
  p.push(new THREE.Vector2(0.645, 0.160));
  p.push(new THREE.Vector2(0.645, 0.004));
  p.push(new THREE.Vector2(0.652, 0.0));
  p.push(new THREE.Vector2(0.700, 0.0));
  arco(p, 0.700, 0.018, 0.018, -90, 90, 10);          // bainha arredondada de baixo
  p.push(new THREE.Vector2(0.703, 0.040));
  p.push(new THREE.Vector2(0.706, 0.050));
  p.push(new THREE.Vector2(0.706, 0.150));
  arco(p, 0.690, 0.180, 0.026, -55, 90, 14);          // lábio arredondado de cima
  p.push(new THREE.Vector2(0.676, 0.2055));
  p.push(new THREE.Vector2(0.668, 0.2015));
  p.push(new THREE.Vector2(0.665, 0.197));
  return p;
}

// Quina arredondada do fundo (liga o disco do fundo ao rótulo)
function perfilFundo() {
  const rq = Y_ROTULO;
  const cx = raioCorpo(Y_ROTULO) - rq;
  const p = [new THREE.Vector2(0.49, 0)];
  arco(p, cx, Y_ROTULO, rq, -90, 0, 8);
  return p;
}

// Aba trapezoidal extrudada (a "orelha" da frente e as travas de trás). Chanfro fino (0.002): o
// de 0.004 virava uma quina grossa que o recorte rosa acendia — um "dente" brilhando na borda.
function geoAba(lTopo, lBase, alt, prof) {
  const s = new THREE.Shape();
  s.moveTo(-lBase / 2, 0);
  s.lineTo(lBase / 2, 0);
  s.lineTo(lTopo / 2, alt);
  s.lineTo(-lTopo / 2, alt);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: prof, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 2, curveSegments: 1,
  });
}

// Superfície do açaí: disco polar de raio 1 com relevo de purê (cúpula + espiral + caroços).
export function geoSuperficieAcai() {
  const aneis = 24, lados = 112;
  const pos = [];
  // amplitudes pequenas e frequências baixas: com verniz brilhante, qualquer ondinha vira "zebra"
  const altura = (x, z, r, a) => 0.035 * (1 - r * r)
    + 0.007 * Math.sin(2 * a + 6.5 * r) * r * (1 - r)
    + 0.0025 * Math.sin(4 * x + 1) * Math.sin(3.5 * z + 2)
    + 0.010 * suave(0.86, 1, r)                         // menisco: o purê sobe na parede
    + 0.010 * Math.sin(a + 9 * r) * Math.sin(Math.PI * r) * r; // espiral larga de quando o pote é envasado
  pos.push(0, altura(0, 0, 0, 0), 0);
  for (let i = 1; i <= aneis; i++) {
    const r = i / aneis;
    for (let j = 0; j < lados; j++) {
      const a = (j / lados) * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      pos.push(x, altura(x, z, r, a), z);
    }
  }
  const idx = [];
  for (let j = 0; j < lados; j++) idx.push(0, 1 + ((j + 1) % lados), 1 + j);
  for (let i = 0; i < aneis - 1; i++) {
    const a0 = 1 + i * lados, b0 = 1 + (i + 1) * lados;
    for (let j = 0; j < lados; j++) {
      const j1 = (j + 1) % lados;
      idx.push(a0 + j, b0 + j1, b0 + j);
      idx.push(a0 + j, a0 + j1, b0 + j1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uvs = [];
  for (let i = 0; i < pos.length; i += 3) uvs.push(0.5 + pos[i] * 0.5, 0.5 - pos[i + 2] * 0.5);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Relevo fino do purê como normal map: o disco de geometria é liso demais pra pegar brilho
// quando está de frente pra câmera. Espiral larga (o bico da envasadora) + caroços macios.
// Relevo em textura e não em mais geometria: com verniz, ondinha de malha vira "zebra" prateada;
// no normal map o brilho quebra em manchas macias, que é como purê cremoso reflete.
// O min(1,(4r)²) apaga espiral e dobra bem no centro — sem ele aparece um "X" beliscado no meio.
// Duas texturas do MESMO relevo:
// - normal: o relevo largo + sulcos finos ondulados. Só o relevo largo (inclinação de ~5°) quebrava
//   o brilho em borrões de aquarela; o sulco fino curva rápido, então cada régua do ambiente vira
//   um filete fino seguindo a espiral — o "molhado" nítido de purê cremoso.
// - cor: um multiplicador (média ~0.77 linear) mais escuro nos vales e com pintinhas de fibra. Cor chapada
//   lia como disco pintado; a variação é o que diz "massa grossa" mesmo onde não bate brilho.
export function texturasAcai(n = 512) {
  const h = new Float32Array(n * n);
  const fino = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * 2 - 1, v = (y / n) * 2 - 1;
    const r = Math.hypot(u, v), a = Math.atan2(v, u);
    const meio = Math.min(1, (r * 4) ** 2);
    const espiral = Math.sin(a * 1 - r * 17) * (0.6 + 0.4 * Math.sin(a * 2 + 1.3)) * meio;
    const dobra = 0.5 * Math.sin(a * 3 - r * 9 + 0.7) * Math.sin(r * 6.2) * meio;
    const caroco = 0.35 * Math.sin(u * 13 + 1.1) * Math.sin(v * 11 + 0.4) + 0.2 * Math.sin(u * 23 + v * 19);
    h[y * n + x] = espiral + dobra + caroco;
    // cristas finas da espiral, entortadas (o bico da envasadora nunca anda redondo): perfil
    // cos³ = crista estreita e vale largo e liso. Seno puro, fino e regular, virava disco de vinil
    // cheio de purpurina; aqui são poucos filetes compridos, e só em parte do disco (modula).
    const fase = a - r * 22 + 1.3 * Math.sin(a * 2 + r * 4) + 0.8 * Math.sin(a * 5 - r * 3);
    const modula = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(a * 1.7 + r * 5 + 1));
    fino[y * n + x] = ((1 + Math.cos(fase)) / 2) ** 3 * modula * Math.min(1, (r * 5) ** 2);
  }
  const cn = document.createElement('canvas');
  const cc = document.createElement('canvas');
  cn.width = cn.height = cc.width = cc.height = n;
  const imgN = cn.getContext('2d').createImageData(n, n);
  const imgC = cc.getContext('2d').createImageData(n, n);
  const sorteio = semente(11);
  const k = 2.2, kf = 1.5;                           // relevo largo e crista fina
  const ix = (x, y) => ((y + n) % n) * n + ((x + n) % n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const dx = ((h[ix(x + 1, y)] - h[ix(x - 1, y)]) * k + (fino[ix(x + 1, y)] - fino[ix(x - 1, y)]) * kf * 4) * n / 512 / 4;
    const dy = ((h[ix(x, y + 1)] - h[ix(x, y - 1)]) * k + (fino[ix(x, y + 1)] - fino[ix(x, y - 1)]) * kf * 4) * n / 512 / 4;
    const l = Math.hypot(dx, dy, 1);
    const o = i * 4;
    imgN.data[o] = (0.5 - 0.5 * dx / l) * 255;
    imgN.data[o + 1] = (0.5 + 0.5 * dy / l) * 255;
    imgN.data[o + 2] = (0.5 + 0.5 / l) * 255;
    imgN.data[o + 3] = 255;
    // cor: crista um pouco mais clara e vinho, vale mais escuro e frio, pintinhas escuras soltas
    const crista = limita(0.45 + 0.22 * h[i] + 0.3 * fino[i]);
    const pinta = sorteio() < 0.012 ? 0.6 : 1;
    const f = (0.76 + 0.24 * crista) * pinta;
    imgC.data[o] = 255 * Math.min(1, f * 1.04);
    imgC.data[o + 1] = 255 * f * 0.96;
    imgC.data[o + 2] = 255 * f;
    imgC.data[o + 3] = 255;
  }
  cn.getContext('2d').putImageData(imgN, 0, 0);
  cc.getContext('2d').putImageData(imgC, 0, 0);
  const normal = new THREE.CanvasTexture(cn);
  normal.colorSpace = THREE.NoColorSpace;
  const cor = new THREE.CanvasTexture(cc);
  cor.colorSpace = THREE.SRGBColorSpace;
  return { normal, cor };
}

// Baga de açaí: esfera levemente irregular (um caroço não é bola de gude)
export function geoBaga() {
  const g = new THREE.SphereGeometry(1, 28, 20);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const f = 1 + 0.045 * Math.sin(3.1 * v.x + 1.7) * Math.sin(2.3 * v.y + 0.4) * Math.sin(2.9 * v.z + 2.2)
      + 0.02 * Math.sin(7 * v.x + 5 * v.y + 1.3);
    p.setXYZ(i, v.x * f, v.y * f * 0.94, v.z * f);
  }
  g.computeVertexNormals();
  return g;
}

// Nuvenzinha de desenho animado: bolotas fundidas, base achatada. É o que estoura da boca quando a
// tampa salta (o açaí cai do céu, então o pote é cheio de céu).
function geoNuvem() {
  const bolotas = [[0, 0.04, 0, 0.5], [0.44, -0.06, 0.04, 0.38], [-0.42, -0.08, -0.03, 0.36], [0.16, 0.26, -0.04, 0.36],
    [-0.18, 0.22, 0.07, 0.33], [0.74, -0.16, 0, 0.25], [-0.7, -0.18, 0.02, 0.24]];
  const g = mergeGeometries(bolotas.map(([x, y, z, r]) => new THREE.SphereGeometry(r, 22, 16).translate(x, y, z)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -0.2) p.setY(i, -0.2 + (y + 0.2) * 0.18);   // base reta, como nuvem de desenho
  }
  g.scale(1, 0.82, 0.72);
  g.computeVertexNormals();
  return g;
}

// Ambiente de reflexo próprio (em vez do RoomEnvironment cinza): uma sala roxa escura com
// softbox quente em cima à esquerda e duas réguas de luz atrás, lilás e rosa. Assim o brilho
// do plástico e do purê já sai nas cores da marca, que nem foto de estúdio.
// comRosa = false: a mesma sala sem a régua rosa (ver o tombo, em atualizar).
function criarAmbiente(comRosa = true) {
  const cena = new THREE.Scene();
  const caixa = new THREE.BoxGeometry(1, 1, 1);
  const plano = new THREE.PlaneGeometry(1, 1);
  const sala = new THREE.Mesh(caixa, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.07, 0.03, 0.11), side: THREE.BackSide }));
  sala.scale.set(16, 12, 16);
  cena.add(sala);
  const painel = (r, g, b, k, x, y, z, w, h) => {
    const m = new THREE.Mesh(plano, new THREE.MeshBasicMaterial({ color: new THREE.Color(r * k, g * k, b * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.scale.set(w, h, 1);
    m.lookAt(0, 0, 0);
    cena.add(m);
  };
  painel(1.0, 0.92, 0.80, 7.0, -3.5, 4.5, 4.0, 5.0, 3.0);   // softbox principal, quente
  // régua vertical: o risco de brilho no corpo. Estreita e forte (não larga e fraca): vira o
  // filete nítido de foto de embalagem de PP brilhante, em vez de um véu que deixa o rótulo fosco
  painel(1.0, 0.96, 0.90, 16.0, -5.0, 0.0, 5.5, 0.45, 9.0);
  painel(0.85, 0.85, 1.0, 1.1, 0.5, 0.0, 7.0, 9.0, 5.0);    // rebatedor frontal, fraco
  painel(1.0, 1.0, 1.0, 2.2, 0.0, 6.5, -0.5, 6.0, 4.0);     // luz de teto
  painel(0.71, 0.61, 1.0, 6.0, -6.5, 1.0, -3.5, 1.4, 8.0);  // régua lilás atrás à esquerda
  if (comRosa) painel(1.0, 0.45, 0.72, 4.0, 6.5, 0.0, -3.5, 1.4, 8.0);   // régua rosa atrás à direita
  return { cena, descartar: () => { cena.traverse((o) => o.material?.dispose()); caixa.dispose(); plano.dispose(); } };
}

// Ambiente só do purê (e do fio, que é a mesma massa): a superfície fica de frente pra câmera na
// hora da tampa, e o ambiente do pote não tem nada nessa direção (fica um disco fosco). Aqui: só
// painéis PEQUENOS e fortes (o softbox grande do pote, refletido num disco liso, vira um véu
// rosa-prateado — iogurte de morango). Pequenos de propósito: painel grande vira manchas claras de
// camuflagem, painel pequeno vira filetes brancos seguindo a espiral (é isso que lê "molhado").
function criarAmbienteAcai() {
  const cena = new THREE.Scene();
  const caixa = new THREE.BoxGeometry(1, 1, 1);
  const plano = new THREE.PlaneGeometry(1, 1);
  const sala = new THREE.Mesh(caixa, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.02, 0.06), side: THREE.BackSide }));
  sala.scale.set(16, 12, 16);
  cena.add(sala);
  const painel = (r, g, b, k, x, y, z, w, h) => {
    const m = new THREE.Mesh(plano, new THREE.MeshBasicMaterial({ color: new THREE.Color(r * k, g * k, b * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.scale.set(w, h, 1); m.lookAt(0, 0, 0); cena.add(m);
  };
  painel(1.0, 0.95, 0.92, 9.0, -0.4, 3.6, 6.6, 0.5, 0.32);   // pontinhos perto da câmera: o reflexo
  painel(1.0, 0.95, 0.92, 8.0, 3.4, -1.0, 6.6, 0.4, 0.4);   // "molhado" quando o purê olha pra frente
  painel(1.0, 0.95, 0.92, 14.0, -2.2, 2.6, 7.0, 0.8, 0.5);   // beauty dish: em cima à esquerda da câmera
  painel(0.90, 0.85, 1.0, 7.0, 2.6, 1.4, 7.2, 0.5, 0.7);    // rebatedor pequeno à direita
  painel(0.85, 0.80, 1.0, 3.0, 0.4, -2.8, 7.0, 1.4, 0.3);   // filete de baixo
  // Enquanto o pote tomba (p .70–.80) o purê deixa de olhar pra câmera e passa a refletir, em
  // ordem: em cima à esquerda pela frente → esquerda → atrás à esquerda e embaixo. Antes ali havia
  // um softbox médio e uma régua lavanda 1.4×8: o normal map espalhava os dois em manchas lilás de
  // camuflagem e o resto do disco ficava chapado. Agora são réguas FINAS e fortes espalhadas por
  // esse caminho: cada ondinha da espiral pega só uma linha delas = filete branco nítido de molhado.
  painel(1.0, 0.94, 0.88, 12.0, -3.9, 4.6, 3.2, 0.22, 1.5);  // em cima à esquerda (p ≈ .72)
  painel(1.0, 0.94, 0.88, 10.0, -2.6, 5.2, 4.4, 1.3, 0.18);
  painel(1.0, 0.95, 0.92, 9.0, -5.0, 2.6, 4.8, 0.18, 1.2);
  painel(1.0, 0.96, 0.94, 11.0, -7.2, 1.4, 0.6, 0.2, 1.6);   // esquerda (p ≈ .75)
  painel(1.0, 0.96, 0.94, 8.0, -7.0, 2.8, -2.2, 1.1, 0.16);
  painel(0.95, 0.92, 1.0, 8.0, -6.6, -0.9, 2.6, 0.9, 0.16);
  painel(0.95, 0.92, 1.0, 7.0, -5.6, -1.6, -4.6, 0.2, 1.1);  // atrás à esquerda, embaixo (p ≥ .8)
  painel(0.71, 0.61, 1.0, 3.0, -6.5, 1.0, -3.5, 0.3, 2.2);   // régua lilás, agora só um fio de cor
  return { cena, descartar: () => { cena.traverse((o) => o.material?.dispose()); caixa.dispose(); plano.dispose(); } };
}

// ---------------------------------------------------------------------------------------------
export async function criarPote({ canvas, pasta = 'midia/pote/' } = {}) {
  if (!canvas) throw new Error('criarPote: faltou o canvas');

  let renderer;
  try {
    // Sem MSAA em tela retina: a densidade 2× já suaviza a borda, e MSAA 4× num canvas de tela
    // cheia em 2880×1800 come ~160 MB de memória de vídeo. 'default' (não 'high-performance'):
    // não acorda a placa dedicada do MacBook só pra um pote — engasgo na troca e bateria.
    renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: (window.devicePixelRatio || 1) < 1.5, powerPreference: 'default',
    });
  } catch (erro) {
    throw new Error('WebGL indisponível: ' + (erro?.message || erro));
  }
  renderer.setClearColor(0x000000, 0);              // fundo transparente: o CSS do hero aparece atrás
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;  // ACES deixaria o roxo acinzentado
  renderer.toneMappingExposure = 1.0;

  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
  camera.position.set(0, 0, DIST);

  // ---------- reflexos ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  const amb = criarAmbiente();
  const envRT = pmrem.fromScene(amb.cena, 0.035);
  amb.descartar();
  cena.environment = envRT.texture;
  cena.environmentIntensity = 1.0;
  const ambSR = criarAmbiente(false);
  const envSemRosaRT = pmrem.fromScene(ambSR.cena, 0.035);
  ambSR.descartar();
  const ambA = criarAmbienteAcai();
  const envAcaiRT = pmrem.fromScene(ambA.cena, 0.02);   // desfoque menor: brilho do purê é nítido
  ambA.descartar();

  // ---------- luzes ----------
  // chave quente em cima à esquerda; dois recortes por trás separam o pote roxo do céu roxo
  const chave = new THREE.DirectionalLight('#FFE7C9', 2.4);
  chave.position.set(-5, 6, 7);
  // bem por trás (z −11): só a quina da silhueta acende, a frente do rótulo fica limpa
  const recorteLilas = new THREE.DirectionalLight('#B59BFF', 6.0);
  recorteLilas.position.set(-6, 3, -11);
  const recorteRosa = new THREE.DirectionalLight('#FF7FBF', 3.0);
  recorteRosa.position.set(6, 1, -11);
  const ceu = new THREE.HemisphereLight('#E4D6FF', '#1F0833', 0.55);
  cena.add(chave, recorteLilas, recorteRosa, ceu);

  // ---------- texturas ----------
  const toque = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  const carregador = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const carregar = (nome) => carregador.loadAsync(pasta + nome).then((tx) => {
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = aniso;
    return tx;
  }).catch(() => null);                             // textura faltando não derruba o pote
  // no celular o rótulo vai em 2048 (o de 4096 levava meio segundo só pra subir pra GPU)
  const [txRotulo, txTampa, txFundo] = await Promise.all([
    carregar(toque ? 'rotulo-2k.webp' : 'rotulo.webp'), carregar('tampa.webp'), carregar('fundo.webp'),
  ]);
  if (txRotulo) txRotulo.wrapS = THREE.RepeatWrapping; // a emenda (u=0/1, nas costas) filtra sem risco

  // ---------- materiais ----------
  const COR_PLASTICO = '#43195F';                   // o roxo do fundo do rótulo, pra tampa e corpo casarem
  const plastico = new THREE.MeshPhysicalMaterial({
    color: COR_PLASTICO, roughness: 0.40, clearcoat: 0.35, clearcoatRoughness: 0.14,
    sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color('#B59BFF'),
  });
  // o mesmo ambiente da cena, mas explícito (os clones abaixo herdam): só assim envMapIntensity
  // vale — com cena.environment o three ignora a intensidade do material, e é ela que o roteiro
  // baixa no tombo (ver atualizar)
  plastico.envMap = envRT.texture;
  const matRotulo = plastico.clone();
  matRotulo.color.set(txRotulo ? '#FFFFFF' : COR_PLASTICO);
  matRotulo.map = txRotulo;
  matRotulo.roughness = 0.36;
  matRotulo.sheen = 0.1;                            // brilho de veludo demais "embaça" a arte
  // verniz liso por cima: pega o filete da régua vertical (lê "pote de PP brilhante", não cartão)
  matRotulo.clearcoat = 0.6;
  matRotulo.clearcoatRoughness = 0.1;
  const matTampaTopo = plastico.clone();
  matTampaTopo.color.set(txTampa ? '#FFFFFF' : COR_PLASTICO);
  matTampaTopo.map = txTampa;
  const matFundo = plastico.clone();
  matFundo.color.set(txFundo ? '#FFFFFF' : COR_PLASTICO);
  matFundo.map = txFundo;
  matFundo.roughness = 0.5;
  if (txFundo) { matFundo.bumpMap = txFundo; matFundo.bumpScale = 2.5; } // símbolos em relevo pegam luz
  const matInterno = new THREE.MeshPhysicalMaterial({ color: '#2C0F45', roughness: 0.5, side: THREE.BackSide });
  // purê de açaí: base roxa cremosa e fosca (roughness alto, especular quase zero) com uma camada
  // de verniz bem lisa por cima — é o verniz, quebrado pelo normal map, que faz o "molhado".
  // Base brilhante + verniz somavam dois reflexos e o disco ficava prateado.
  const txAcai = texturasAcai();
  txAcai.normal.anisotropy = aniso;
  txAcai.cor.anisotropy = aniso;
  // Cor: açaí congelado é roxo quase preto, puxado pro vinho. A base parece "acinzentada" de
  // propósito: o NeutralToneMapping tem um pé que esmaga o menor canal das cores escuras (o verde
  // daqui), então #4C1A5C saía magenta de geleia de uva (~rgb 72,4,76). Esta sai ~rgb 55,15,62.
  // O disco multiplica pela textura de cor (média ~0.77), então a cor dele sobe na mesma medida.
  const COR_ACAI = '#413054';
  const matAcai = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(COR_ACAI).multiplyScalar(1 / 0.77), map: txAcai.cor,
    roughness: 0.62, specularIntensity: 0.12,
    clearcoat: 1.0, clearcoatRoughness: 0.07,
    normalMap: txAcai.normal, normalScale: new THREE.Vector2(0.6, 0.6),
    clearcoatNormalMap: txAcai.normal, clearcoatNormalScale: new THREE.Vector2(0.8, 0.8),
    envMapIntensity: 1.0,
  });
  matAcai.envMap = envAcaiRT.texture;               // ambiente próprio (ver criarAmbienteAcai)
  // Fio: a MESMA massa do pote (mesma cor, mesmo ambiente de reflexo). Com cor própria e o
  // ambiente do pote ele pegava brilho rosa-malva e lia como plástico, não como purê saindo dali.
  // Sem sheen: o veludo claro na borda era justamente o que dava cara de bala de goma.
  const matJato = new THREE.MeshPhysicalMaterial({
    color: COR_ACAI, roughness: 0.5, specularIntensity: 0.2,
    clearcoat: 1.0, clearcoatRoughness: 0.08,
  });
  matJato.envMap = envAcaiRT.texture;
  // baga: veludo arroxeado por cima (a "pruína" do açaí de verdade) em vez de bolinha de rolamento
  const matBaga = new THREE.MeshPhysicalMaterial({
    color: '#26102E', roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.28,
    sheen: 1.0, sheenRoughness: 0.45, sheenColor: new THREE.Color('#8A5AA6'),
  });
  // nuvem: algodão fosco com um veludo rosado na borda (o sheen pega a luz de recorte e "acende")
  const matNuvem = new THREE.MeshPhysicalMaterial({
    color: '#FFFFFF', roughness: 0.9, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color('#FFC4E4'),
    emissive: new THREE.Color('#5A2A7A'), emissiveIntensity: 0.12,
  });

  // ---------- montagem ----------
  // palco (posição/escala na tela + saída) → pivo (rotações do roteiro + flutuação + mouse)
  // → pote (geometria com o fundo em y=0, deslocada pro pivô ficar no meio)
  const palco = new THREE.Group();
  const pivo = new THREE.Group();
  const pote = new THREE.Group();
  pote.position.y = -CENTRO;
  pivo.add(pote);
  palco.add(pivo);
  cena.add(palco);

  // corpo com rótulo: cone aberto; thetaStart = π põe u=0.5 (frente do rótulo) virado pra +Z (câmera)
  const geoRotulo = new THREE.CylinderGeometry(R_TOPO, raioCorpo(Y_ROTULO), 1 - Y_ROTULO, 128, 1, true, Math.PI, Math.PI * 2);
  geoRotulo.translate(0, Y_ROTULO + (1 - Y_ROTULO) / 2, 0);
  pote.add(new THREE.Mesh(geoRotulo, matRotulo));

  const geoQuina = new THREE.LatheGeometry(perfilFundo(), 128);
  pote.add(new THREE.Mesh(geoQuina, plastico));

  const geoFundo = discoComUV(0.49, 0.9);
  geoFundo.rotateX(Math.PI / 2);                    // virado pra baixo; topo da imagem = frente do pote
  pote.add(new THREE.Mesh(geoFundo, matFundo));

  const geoPescoco = new THREE.CylinderGeometry(0.632, R_TOPO, Y_BOCA - 1, 128, 1, true);
  geoPescoco.translate(0, 1 + (Y_BOCA - 1) / 2, 0);
  pote.add(new THREE.Mesh(geoPescoco, plastico));

  // interior: só existe pro olho quando a tampa sai
  const interior = new THREE.Group();
  const geoBorda = new THREE.TorusGeometry(0.627, 0.0145, 12, 128);
  geoBorda.rotateX(Math.PI / 2);
  geoBorda.translate(0, Y_BOCA, 0);
  interior.add(new THREE.Mesh(geoBorda, plastico));
  const geoParede = new THREE.CylinderGeometry(R_INT_BOCA, R_INT_FUNDO, Y_BOCA - Y_INT_FUNDO, 128, 1, true);
  geoParede.translate(0, Y_INT_FUNDO + (Y_BOCA - Y_INT_FUNDO) / 2, 0);
  interior.add(new THREE.Mesh(geoParede, matInterno));
  const acai = new THREE.Mesh(geoSuperficieAcai(), matAcai);
  // matriz montada à mão a cada quadro (nível + inclinação + esticada só na direção do tombo)
  acai.matrixAutoUpdate = false;
  interior.add(acai);
  // Purê grudado na parede logo acima do nível (borda de cima irregular): sem isso a parede
  // interna era plástico roxo limpo e o açaí parecia um disco pintado, não uma massa cremosa.
  // Filho do disco: acompanha nível e raio sozinho.
  {
    const lados = 128;
    const gb = new THREE.CylinderGeometry(0.999, 0.996, 1, lados, 1, true);
    const pb = gb.attributes.position;
    for (let i = 0; i < pb.count; i++) {
      const x = pb.getX(i), z = pb.getZ(i), y = pb.getY(i);
      const a = Math.atan2(z, x);
      const alto = 0.03 + 0.018 * Math.sin(a * 5 + 0.7) * Math.sin(a * 3 + 2.1) + 0.008 * Math.sin(a * 17);
      pb.setY(i, y > 0 ? alto : 0.0);
    }
    gb.computeVertexNormals();
    const matBorda = matAcai.clone();
    matBorda.side = THREE.DoubleSide;
    matBorda.normalMap = null;                       // o UV do cilindro não casa com o do disco
    matBorda.clearcoatNormalMap = null;
    matBorda.map = null;
    matBorda.color.set(COR_ACAI);                    // = média do disco com a textura de cor
    acai.add(new THREE.Mesh(gb, matBorda));
  }
  pote.add(interior);

  // tampa
  const tampa = new THREE.Group();
  const geoTampa = new THREE.LatheGeometry(perfilTampa(), 128);
  tampa.add(new THREE.Mesh(geoTampa, plastico));
  const geoTampaTopo = discoComUV(0.665, 0.92);
  geoTampaTopo.rotateX(-Math.PI / 2);               // virado pra cima; topo da imagem = costas
  geoTampaTopo.translate(0, 0.197, 0);
  tampa.add(new THREE.Mesh(geoTampaTopo, matTampaTopo));
  // começa um pouco dentro da bainha: lê como peça moldada junto, não colada por cima
  const geoAbaFrente = geoAba(0.24, 0.18, 0.078, 0.012);
  geoAbaFrente.translate(0, -0.014, 0.700);
  tampa.add(new THREE.Mesh(geoAbaFrente, plastico));
  for (const lado of [-1, 1]) {
    const g = geoAba(0.075, 0.075, 0.055, 0.008);   // travas rasas: fundas pareciam quadrados soltos
    g.rotateY(Math.PI);
    g.translate(lado * 0.09, 0.09, -0.698);
    tampa.add(new THREE.Mesh(g, plastico));
  }
  tampa.position.y = Y_TAMPA;
  pote.add(tampa);

  // ---------- jato de purê (tubo afinado, refeito a cada quadro em buffers fixos) ----------
  // Seção ELÍPTICA: sai do lábio como lâmina larga e fecha num cordão ao cair. Tubo redondo de
  // largura constante lia como mangueira de plástico. 32 lados: com a elipse achatada, 20 lados
  // deixavam a silhueta facetada. N_INI anéis no começo: viram a ponta de cima, redonda, quando o
  // fio se solta do pote na saída (ver atualizarJato).
  const N_ANEIS = 120, N_LADOS = 32, N_PONTA = 16, N_INI = 10;
  const N_CRU = 150, N_CRU_DENTRO = 22;
  const vertsJato = N_ANEIS * (N_LADOS + 1);
  const posJato = new Float32Array(vertsJato * 3);
  const norJato = new Float32Array(vertsJato * 3);
  const idxJato = [];
  for (let i = 0; i < N_ANEIS - 1; i++) {
    for (let j = 0; j < N_LADOS; j++) {
      const a = i * (N_LADOS + 1) + j, b = a + N_LADOS + 1;
      idxJato.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geoJato = new THREE.BufferGeometry();
  const atrPosJato = new THREE.BufferAttribute(posJato, 3).setUsage(THREE.DynamicDrawUsage);
  const atrNorJato = new THREE.BufferAttribute(norJato, 3).setUsage(THREE.DynamicDrawUsage);
  geoJato.setAttribute('position', atrPosJato);
  geoJato.setAttribute('normal', atrNorJato);
  geoJato.setIndex(idxJato);
  const jato = new THREE.Mesh(geoJato, matJato);
  jato.frustumCulled = false;                        // a forma muda todo quadro; sem caixa fixa
  jato.visible = false;
  palco.add(jato);

  // memória reaproveitada (nada de alocar por quadro)
  const cru = Array.from({ length: N_CRU }, () => new THREE.Vector3());
  const cruR = new Float32Array(N_CRU);
  const cruS = new Float32Array(N_CRU);
  // fator de largura (W, no eixo da borda) e de altura (H) da elipse, por ponto cru e por anel
  const cruW = new Float32Array(N_CRU), cruH = new Float32Array(N_CRU);
  const anelW = new Float32Array(N_ANEIS), anelH = new Float32Array(N_ANEIS);
  const largo = new THREE.Vector3(), eTmp = new THREE.Vector3(), grav = new THREE.Vector3();
  let cruWs = 1, cruHs = 1;                          // W/H da última amostra avulsa (bagas)
  const anelC = Array.from({ length: N_ANEIS }, () => new THREE.Vector3());
  const anelT = Array.from({ length: N_ANEIS }, () => new THREE.Vector3());
  const anelN = Array.from({ length: N_ANEIS }, () => new THREE.Vector3());
  const anelB = Array.from({ length: N_ANEIS }, () => new THREE.Vector3());
  const anelR = new Float32Array(N_ANEIS);
  const anelS = new Float32Array(N_ANEIS);
  const cosL = new Float32Array(N_LADOS + 1), senL = new Float32Array(N_LADOS + 1);
  for (let j = 0; j <= N_LADOS; j++) { const a = (j / N_LADOS) * Math.PI * 2; cosL[j] = Math.cos(a); senL[j] = Math.sin(a); }

  // ---------- bagas ----------
  const bagas = new THREE.InstancedMesh(geoBaga(), matBaga, N_BAGAS);
  bagas.frustumCulled = false;
  bagas.visible = false;
  palco.add(bagas);
  // Poucas e graúdas, descendo MONTADAS no purê: bolinhas pequenas saindo antes do fio liam como
  // contas pretas ou pingos, não como açaí rolando junto da massa.
  const B = (() => {
    const r = semente(42);
    return Array.from({ length: N_BAGAS }, (_, i) => ({
      // em qd: quando passa pelo lábio. Espalhadas até 0.94 pra ainda ter baga descendo no fim do
      // hero (a tela 4 fica presa um bom trecho em p ≈ 1 e o fio sem baga nenhuma parecia xarope)
      saida: 0.06 + (i / (N_BAGAS - 1)) * 0.86 + r() * 0.03,
      vel: 0.7 + r() * 0.6,
      solta: i % 4 === 1,                                // 1 em 4 se solta e cai livre
      ang: (r() - 0.5) * 2.0,                            // posição em volta do fio (0 = lado da câmera)
      lado: (r() - 0.5) * 0.55,
      sobe: r() * 0.35,
      raio: 0.072 + r() * 0.022,
      eixo: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
      giro: 4 + r() * 8,
      achata: 0.9 + r() * 0.15,
    }));
  })();

  // ---------- nuvens (no espaço do mundo: depois que saem, não seguem o pote) ----------
  const nuvens = new THREE.InstancedMesh(geoNuvem(), matNuvem, N_NUVENS);
  nuvens.frustumCulled = false;
  nuvens.visible = false;
  cena.add(nuvens);
  const F = (() => {
    const r = semente(7);
    const tons = ['#FFFFFF', '#FFE6F2', '#EFE6FF', '#FFFFFF', '#FFE0EE'];
    return Array.from({ length: N_NUVENS }, (_, i) => {
      nuvens.setColorAt(i, new THREE.Color(tons[i % tons.length]));
      return {
        atraso: r() * 0.18,
        ang: (i / N_NUVENS) * Math.PI * 2 + (r() - 0.5) * 0.6,
        dist: 1.5 + r() * 1.3,
        frente: 0.5 + r() * 1.1,
        sobe: 0.7 + r() * 1.1,
        tam: 0.34 + r() * 0.26,
        giro: (r() - 0.5) * 1.6,
        fase: r() * 6.28,
      };
    });
  })();
  if (nuvens.instanceColor) nuvens.instanceColor.needsUpdate = true;

  // ---------- estado ----------
  let pAlvo = 0, pAtual = 0, sAlvo = 0, sAtual = 0;
  const ptrAlvo = new THREE.Vector2();
  const ptr = new THREE.Vector2();
  let relogio = 0, raf = 0, pausado = false, destruido = false, ultimo = 0, precisaMedir = true, saltoAgendado = false;
  let meiaA = 1, meiaL = 1, fEstreito = 0, fRetrato = 0, opacidadeAplicada = '';
  const mqMovimento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let calmo = !!mqMovimento?.matches;
  const aoMudarMovimento = (e) => { calmo = e.matches; };
  mqMovimento?.addEventListener?.('change', aoMudarMovimento);

  // temporários
  const _eul = new THREE.Euler(0, 0, 0, 'ZXY');
  const _eul2 = new THREE.Euler();
  const qBase = new THREE.Quaternion();
  const qExtra = new THREE.Quaternion();
  const qInv = new THREE.Quaternion();
  const qEstouro = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const mTmp = new THREE.Matrix4(), mAcaiE = new THREE.Matrix4();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const boca = new THREE.Vector3(), eixo = new THREE.Vector3(), baixo = new THREE.Vector3();
  const q0 = new THREE.Vector3(), q1 = new THREE.Vector3(), q2 = new THREE.Vector3(), vel0 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), radial = new THREE.Vector3();
  const escTmp = new THREE.Vector3();
  const CIMA = new THREE.Vector3(0, 1, 0);
  const GRAV = 2.4;                                  // "gravidade" em unidades do pote por s² de roteiro
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  // Teto de densidade: começa em 2 (retina; 1.5 no celular, onde a tela cheia em 2× pesava) e desce de
  // 0.25 em 0.25 se a máquina não segurar ~45 fps — num notebook fraco é melhor um pote um tiquinho
  // mais macio do que engasgando. (o gravador de vídeo sobe o teto pra 2.5: o quadro sai em 1080 de
  // largura sem reamostrar o pote)
  let tetoDpr = window.__poteDprMax || (toque ? 1.5 : 2), somaDt = 0, nDt = 0, quadrosIgnorados = 45;
  function vigiarDesempenho(dt) {
    if (quadrosIgnorados > 0) { quadrosIgnorados--; return; }   // 1ºs quadros: compilação/decodificação
    if (document.hidden || dt >= 0.1) return;                    // aba no fundo (ou volta do repouso) não conta
    somaDt += dt;
    if (++nDt < 90) return;
    const media = somaDt / nDt;
    somaDt = 0; nDt = 0;
    if (media > 1 / 45 && tetoDpr > 1 && Math.min(window.devicePixelRatio || 1, 2) > 1) {
      tetoDpr = Math.max(1, tetoDpr - 0.25);
      precisaMedir = true;
    }
  }

  function medir() {
    precisaMedir = false;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tetoDpr));
    renderer.setSize(w, h, false);                   // false: o tamanho na tela é do CSS
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    meiaA = DIST * Math.tan((FOV * GRAU) / 2);
    meiaL = meiaA * camera.aspect;
    // desktop (≥ 1.35) = 0 e 0; tela quase quadrada só encolhe um pouco; celular em pé = RETRATO
    fEstreito = 1 - limita((camera.aspect - 0.95) / 0.40);
    fRetrato = 1 - suave(0.70, 0.95, camera.aspect);
    largTela = w;
    altTela = h;
    medirObstaculos();
  }

  // ---------- faixa livre (o pote não cobre o texto das telas; ver FAIXAS) ----------
  // Silhueta do pote no espaço do pivô: aro do fundo, quina, saia, lábio e topo da tampa. A tampa
  // entra sempre, mesmo voando: tirar ela no meio do salto faria o pote dar um pulo de tamanho.
  const SILHUETA = [];
  for (const [y, r] of [[0, 0.49], [Y_ROTULO, raioCorpo(Y_ROTULO)], [Y_TAMPA, R_TAMPA], [Y_TAMPA + 0.18, 0.716], [Y_TAMPA + 0.2055, 0.676]]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      SILHUETA.push(new THREE.Vector3(r * Math.cos(a), y - CENTRO, r * Math.sin(a)));
    }
  }
  const silhuetaGirada = SILHUETA.map(() => new THREE.Vector3());
  const qSilhueta = new THREE.Quaternion();
  let obstaculos = null;                             // por FAIXA: caixas em px a partir do topo do palco
  let largTela = 1, altTela = 1;

  // Mede onde o texto de cada tela está. offsetTop/Left ignoram transform, então é a posição de
  // descanso (as telas entram e saem com y animado). O palco do hero fica preso no topo, igual ao
  // canvas fixo: px do topo do palco = px do topo do canvas, mesmo no Safari, onde o canvas tem a
  // altura da tela visível e o palco (100vh) a da tela sem a barra.
  function medirObstaculos() {
    obstaculos = null;
    const palcoHero = canvas.ownerDocument.querySelector('.hero__palco');
    if (!palcoHero || getComputedStyle(palcoHero).position !== 'sticky') return;   // sem coreografia
    const caixa = (el) => {
      if (!el.offsetParent) return null;             // display: none (ex.: "Scroll" no celular)
      let x = 0, y = 0, no = el;
      while (no && no !== palcoHero) { x += no.offsetLeft; y += no.offsetTop; no = no.offsetParent; }
      return no === palcoHero ? { l: x, t: y, r: x + el.offsetWidth, b: y + el.offsetHeight } : null;
    };
    const caixas = (seletores) => seletores.flatMap((s) => [...palcoHero.querySelectorAll(s)].map(caixa).filter(Boolean));
    const lado = (o) => o && { cima: caixas(o.cima), baixo: caixas(o.baixo) };
    obstaculos = FAIXAS.map((f) => ({ deitado: lado(f.deitado), retrato: lado(f.retrato) }));
  }

  // Limites do y do centro do pote (mundo) pra silhueta caber na faixa livre, com escala S.
  // Projeção de verdade, ponto a ponto: a tampa inclinada pra câmera fica maior que o fundo.
  let yMinFaixa = 0, yMaxFaixa = 0;
  function limitesFaixa(o, x, S) {
    const tg = meiaA / DIST;
    const respiro = Math.max(10, 0.015 * altTela);
    // em cima e embaixo soma a flutuação ociosa (o pivô sobe e desce ~0.03 e balança): medido só
    // com a pose base, o pote encostava no texto a cada meia volta da flutuação. Pros lados ela é
    // quase nada, e cada px conta no celular, onde o pote passa entre o "direto" e o "do céu".
    const folga = respiro + ((0.04 * S) / meiaA) * (altTela / 2);
    // vão horizontal do pote nesse tamanho (px): só o texto na mesma coluna conta
    let nxMin = Infinity, nxMax = -Infinity;
    for (const v of silhuetaGirada) {
      const nx = (x + S * v.x) / ((DIST - S * v.z) * tg * camera.aspect);
      if (nx < nxMin) nxMin = nx;
      if (nx > nxMax) nxMax = nx;
    }
    const esq = ((1 + nxMin) / 2) * largTela - respiro, dir = ((1 + nxMax) / 2) * largTela + respiro;
    let topo = 0, base = altTela;                    // sem texto: a borda do canvas
    for (const c of o.cima) if (c.r > esq && c.l < dir) topo = Math.max(topo, c.b + folga);
    for (const c of o.baixo) if (c.r > esq && c.l < dir) base = Math.min(base, c.t - folga);
    const T = 1 - (2 * topo) / altTela, B = 1 - (2 * base) / altTela;
    yMinFaixa = -Infinity; yMaxFaixa = Infinity;
    for (const v of silhuetaGirada) {
      const d = (DIST - S * v.z) * tg;
      yMaxFaixa = Math.min(yMaxFaixa, T * d - S * v.y);
      yMinFaixa = Math.max(yMinFaixa, B * d - S * v.y);
    }
    return yMinFaixa <= yMaxFaixa;
  }

  // Encaixa o pote na faixa de cada tela ativa: primeiro desliza (sobe/desce) dentro dela e só
  // encolhe se não couber. Onde já cabia nada muda. Função pura de p (e do tamanho da tela): rolar
  // pra trás desfaz igual. Escreve o y em _encaixe.y e devolve a escala.
  const _encaixe = { y: 0 };
  function encaixar(p, x, y, S) {
    let girou = false;
    for (let i = 0; i < FAIXAS.length; i++) {
      const w = FAIXAS[i].peso(p);
      const o = obstaculos[i][fRetrato >= 0.5 ? 'retrato' : 'deitado'];
      if (w < 1e-3 || !o) continue;
      if (!girou) {                                  // pose só quando alguma faixa vale (no desktop, metade do hero não tem)
        poseBase(p, qSilhueta);
        for (let k = 0; k < SILHUETA.length; k++) silhuetaGirada[k].copy(SILHUETA[k]).applyQuaternion(qSilhueta);
        girou = true;
      }
      let S1 = S, y1;
      if (limitesFaixa(o, x, S)) {
        y1 = limita(y, yMinFaixa, yMaxFaixa);
      } else {
        // encolher nunca piora (pote menor e menos texto na coluna dele): busca binária no maior que cabe
        let lo = 0.45 * S, hi = S;
        if (!limitesFaixa(o, x, lo)) {
          S1 = lo;                                   // nem assim: o menor, no meio da faixa
          y1 = (yMinFaixa + yMaxFaixa) / 2;
        } else {
          for (let k = 0; k < 14; k++) {
            const meio = (lo + hi) / 2;
            if (limitesFaixa(o, x, meio)) lo = meio; else hi = meio;
          }
          limitesFaixa(o, x, lo);
          S1 = lo;
          y1 = limita(y, yMinFaixa, yMaxFaixa);
        }
      }
      S = misto(S, S1, w);
      y = misto(y, y1, w);
    }
    _encaixe.y = y;
    return S;
  }

  const escalaPara = (h) => Math.min((h * 2 * meiaA) / ALTURA, (0.92 * 2 * meiaL) / LARGURA);
  // Lugar do pote na tela (escreve em alvo, devolve a escala). Uma função só pro palco e pra
  // origem do estouro das nuvens, senão em tela estreita elas sairiam de onde o pote não está.
  function lugar(p, alvo) {
    // Janela quase quadrada (1000×900, iPad deitado; fEstreito > 0, desktop = 0): o texto da tela 1
    // e o título da tela 4 ficam mais estreitos em px, mas o pote não. Na abertura ele encolhe e
    // sobe um tico (o pé cobria o fim do parágrafo de baixo); no derrame vai mais pra direita (a
    // boca encostava no "copo."). Em 1440×900 e 1280×800 nada disso muda.
    const abertura = fEstreito * (1 - suave(0.15, 0.25, p));
    const derrame = fEstreito * suave(0.665, 0.77, p);
    const hR = ROTEIRO.h(p) * (1 - 0.12 * fEstreito - 0.15 * abertura - 0.05 * derrame);
    const h = misto(hR, RETRATO.h(p), fRetrato);
    let S = escalaPara(h);
    // o x do roteiro é fração da meia largura, mas o pote tem tamanho pela altura: numa janela
    // quase quadrada (1000×900, iPad deitado) ele passaria da borda direita. Trava dentro da tela.
    const xMax = Math.max(0, meiaL - S * LARGURA * 0.52);
    const x = limita((ROTEIRO.x(p) + 0.10 * derrame) * meiaL * (1 - fRetrato), -xMax, xMax);
    let y = misto(ROTEIRO.y(p) + 0.06 * abertura, RETRATO.y(p), fRetrato) * meiaA;
    if (obstaculos) { S = encaixar(p, x, y, S); y = _encaixe.y; }
    alvo.set(x, y, 0);
    return S;
  }
  function poseBase(p, q) {
    _eul.set(ROTEIRO.tomba(p) * GRAU, ROTEIRO.giro(p) * GRAU, ROTEIRO.deita(p) * GRAU, 'ZXY');
    return q.setFromEuler(_eul);
  }

  // ---------- tampa ----------
  function atualizarTampa(p) {
    const q = limita((p - TAMPA_INI) / (TAMPA_FIM - TAMPA_INI));
    tampa.visible = q < 1;
    interior.visible = q > 0;
    if (q <= 0) {
      tampa.position.set(0, Y_TAMPA, 0);
      tampa.rotation.set(0, 0, 0);
      return;
    }
    if (q >= 1) return;
    const ant = suave(0, 0.25, q);                   // antecipação: treme e desgruda
    const voo = limita((q - 0.25) / 0.75);
    const vs = saidaCubica(voo);
    const tremor = Math.sin(q * 70) * 0.035 * ant * (1 - voo);
    // trajetória do voo no espaço da tela (sobe, vai pra direita e vem um pouco pra câmera),
    // convertida pro espaço do pote, que está todo girado nessa hora
    v1.set(1.6 * voo, 2.3 * voo + 1.4 * voo * voo, 0.9 * voo);
    qInv.copy(pivo.quaternion).invert();
    v1.applyQuaternion(qInv);
    tampa.position.set(0, Y_TAMPA + 0.035 * ant + 0.45 * vs, 0).add(v1);
    // Vira logo depois do tremor (linear em vs, não quadrático): mostra a saia e o lado de baixo e
    // lê como tampa desencaixando. Giro grande no próprio eixo, que aponta pra câmera, parecia
    // adesivo girando chapado na tela.
    tampa.rotation.set(tremor + 1.9 * vs, 3.2 * vs, tremor * 0.6 - 0.9 * vs);
  }

  // ---------- nuvens ----------
  // Estouram da boca junto com a tampa: incham com um "pop" (passam do tamanho e voltam), se afastam
  // subindo devagar, balançando, e murcham no fim. Nuvem não rodopia que nem folha: só um giro manso.
  const _eulN = new THREE.Euler();
  function atualizarNuvens(p) {
    const pl = (p - NUVEM_INI) / (NUVEM_FIM - NUVEM_INI);
    const ativo = pl > 0 && pl < 1 && sAtual < 0.02;
    nuvens.visible = ativo;
    if (!ativo) return;
    // pose do pote no instante do estouro: origem e eixo fixos (função pura de p)
    poseBase(NUVEM_POSE, qEstouro);
    const Sx = lugar(NUVEM_POSE, boca);
    v1.set(0, Y_BOCA - CENTRO, 0).applyQuaternion(qEstouro).multiplyScalar(Sx);
    boca.add(v1);
    eixo.set(0, 1, 0).applyQuaternion(qEstouro);
    e1.set(1, 0, 0).applyQuaternion(qEstouro);
    e2.set(0, 0, 1).applyQuaternion(qEstouro);
    for (let i = 0; i < N_NUVENS; i++) {
      const f = F[i];
      const t = limita((pl - f.atraso) / 0.82);
      if (t <= 0 || t >= 1) { nuvens.setMatrixAt(i, ZERO); continue; }
      const ida = 1 - (1 - t) ** 2.6;
      radial.copy(e1).multiplyScalar(Math.cos(f.ang)).addScaledVector(e2, Math.sin(f.ang));
      v3.copy(boca)
        .addScaledVector(radial, Sx * f.dist * ida)
        .addScaledVector(eixo, Sx * f.frente * ida)
        .addScaledVector(CIMA, Sx * (f.sobe * t + 0.08 * Math.sin(t * 7 + f.fase)));
      _eulN.set(0.12 * Math.sin(t * 5 + f.fase), f.giro * t + f.fase, 0.1 * Math.sin(t * 4 + f.fase), 'YXZ');
      qTmp.setFromEuler(_eulN);
      // pop: 0 → 1.15 → 1 (estouro), depois murcha no fim
      const k = limita(t / 0.16);
      const pop = k < 1 ? 1.15 * suave(0, 1, k) : 1.15 - 0.15 * suave(0.16, 0.3, t);
      const e = Sx * f.tam * pop * (1 - suave(0.72, 1, t));
      escTmp.set(e, e, e);
      mTmp.compose(v3, qTmp, escTmp);
      nuvens.setMatrixAt(i, mTmp);
    }
    nuvens.instanceMatrix.needsUpdate = true;
  }

  // ---------- jato + bagas ----------
  // Ponto e raio do fio no comprimento s. anel ≥ 0 guarda a elipse (W/H) nesse anel; −1 guarda
  // em cruWs/cruHs (bagas); omitido não guarda nada.
  function amostraCru(s, alvo, anel = -2) {
    // busca o trecho [k, k+1] que contém o comprimento s (lista crescente)
    let k = 0;
    while (k < N_CRU - 2 && cruS[k + 1] < s) k++;
    const seg = cruS[k + 1] - cruS[k];
    const f = seg > 1e-6 ? limita((s - cruS[k]) / seg) : 0;
    alvo.lerpVectors(cru[k], cru[k + 1], f);
    if (anel > -2) {
      const w = misto(cruW[k], cruW[k + 1], f), h = misto(cruH[k], cruH[k + 1], f);
      if (anel >= 0) { anelW[anel] = w; anelH[anel] = h; } else { cruWs = w; cruHs = h; }
    }
    return misto(cruR[k], cruR[k + 1], f);
  }

  function atualizarJato(p, t) {
    const qd = limita((p - JATO_INI) / (JATO_FIM - JATO_INI));
    // Saída: o fio se SOLTA do lábio e cai inteiro pra fora da tela enquanto o pote encolhe e
    // gira. Antes ele ia até o pé da tela medido com a escala viva: com o pote a 10% do tamanho o
    // fio ficava 10× mais comprido e 10× mais fino — um risco de 2 px atravessando a seção
    // amarela e o texto da história. Começa em .34: até ali (#story −0.75) o derrame ainda cruza
    // o painel amarelo com a grossura certa.
    const corte = suave(0.34, 0.50, sAtual);
    const ativo = qd > 0.002 && corte < 0.999;
    jato.visible = ativo;
    bagas.visible = ativo;
    if (!ativo) return;

    // gravidade no espaço do palco: na saída o palco gira até −25° e o fio tem que continuar
    // caindo reto na tela, não inclinado junto com o pote
    grav.set(-Math.sin(palco.rotation.z), -Math.cos(palco.rotation.z), 0);
    // boca no espaço do palco
    const q = pivo.quaternion;
    boca.set(0, Y_BOCA - CENTRO, 0).applyQuaternion(q).add(pivo.position);
    eixo.set(0, 1, 0).applyQuaternion(q);
    // ponto mais baixo da borda (onde o purê transborda): gravidade projetada no plano da boca
    baixo.copy(grav).addScaledVector(eixo, -eixo.dot(grav));
    if (baixo.lengthSq() < 1e-3) baixo.set(-1, 0, 0); else baixo.normalize();
    // tangente da borda no ponto mais baixo: é pra onde a "língua" de purê se espalha
    largo.crossVectors(eixo, baixo).normalize();

    // quanto mais o pote deita, mais purê sai: o fio engorda ao longo do derrame
    const fluxo = misto(0.85, 1.12, suave(0.05, 0.9, qd));
    const r0 = 0.15 * fluxo;
    const rLabio = 0.19 * fluxo;
    const LW_DENTRO = 1.9, LH_DENTRO = 0.45;          // dentro e no lábio: lâmina larga e fina
    // direção de saída: pra fora da boca e já um pouco pra baixo (purê grosso não pula pra cima)
    vel0.copy(eixo).addScaledVector(baixo, 0.45).normalize();
    // lábio: a lâmina passa por cima da borda (torus de raio 0.0145) encostada nela
    q2.copy(boca).addScaledVector(baixo, 0.63).addScaledVector(grav, -(rLabio * LH_DENTRO + 0.02)).addScaledVector(eixo, 0.01);
    // por dentro chega no lábio JÁ na direção de saída — sem "cotovelo"
    q1.copy(q2).addScaledVector(vel0, -0.22);
    // por dentro: deitada na parede, sem atravessar o plástico (senão aparece roxo pelo rótulo)
    const yDentro = Y_BOCA - 0.36;
    q0.copy(boca).addScaledVector(eixo, -0.36).addScaledVector(baixo, raioInterno(yDentro) - r0 * LH_DENTRO - 0.008);
    for (let k = 0; k < N_CRU_DENTRO; k++) {
      const u = k / N_CRU_DENTRO;
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      cru[k].set(a * q0.x + b * q1.x + c * q2.x, a * q0.y + b * q1.y + c * q2.y, a * q0.z + b * q1.z + c * q2.z);
      cruR[k] = misto(r0, rLabio, suave(0.3, 1, u));
      cruW[k] = LW_DENTRO;
      cruH[k] = LH_DENTRO;
    }
    // por fora: queda balística. Velocidade de saída alta o bastante pra a curva ter raio maior
    // que a grossura do fio (v²/g > r), senão o tubo dobra sobre si mesmo no lábio.
    vel0.multiplyScalar(0.8);
    // fim um pouco abaixo da borda da tela (em "profundidade" ao longo da gravidade, no espaço do
    // palco): na saída o pote encolhe e o fio continua até embaixo, escorrendo pra seção amarela
    const fundo = (palco.position.y + meiaA * 1.12) / Math.max(palco.scale.y, 1e-4);
    const vd = vel0.dot(grav);
    const tMax = (-vd + Math.sqrt(Math.max(0, vd * vd + 2 * GRAV * (fundo - q2.dot(grav))))) / GRAV;
    const v0 = vel0.length();
    const nFora = N_CRU - N_CRU_DENTRO;
    for (let k = 0; k < nFora; k++) {
      const tt = (k / (nFora - 1)) * tMax;
      const i = N_CRU_DENTRO + k;
      cru[i].copy(q2).addScaledVector(vel0, tt).addScaledVector(grav, 0.5 * GRAV * tt * tt);
      const vel = Math.sqrt(v0 * v0 + 2 * vd * GRAV * tt + GRAV * GRAV * tt * tt);
      // afina acelerando (continuidade), mas purê grosso não vira fio de calda: o piso alto
      // (0.68) mantém um cordão generoso, proporcional à boca larga do pote de 5 L
      cruR[i] = rLabio * Math.max(0.68, (v0 / vel) ** 0.5);
      // a lâmina larga do lábio vai se fechando num cordão redondo
      const fecha = suave(0, 0.55 * tMax, tt);
      cruW[i] = misto(LW_DENTRO * 0.92, 1.0, fecha);
      cruH[i] = misto(LH_DENTRO * 1.3, 1.0, fecha);
    }
    cruS[0] = 0;
    for (let k = 1; k < N_CRU; k++) cruS[k] = cruS[k - 1] + cru[k].distanceTo(cru[k - 1]);
    const sLabio = cruS[N_CRU_DENTRO];
    const total = cruS[N_CRU - 1];
    // 1º a língua chega no lábio; 2º cai acelerando (gravidade) e completa o fio em ~45% do trecho;
    // o resto da rolagem é o derrame cheio, engordando, com bagas descendo por ele
    const lingua = suave(0, 0.10, qd);
    const queda = limita((qd - 0.07) / 0.38);
    const visivel = Math.max(0.03, sLabio * (0.25 + 0.75 * lingua) + (total - sLabio) * queda ** 1.8);
    // começo do trecho visível: 0 (dentro do pote) até soltar; depois desce acelerando (corte²)
    const sIni = visivel * corte * corte;
    const resta = visivel - sIni;

    // anéis: ponta de cima (só quando soltou) + corpo uniforme + ponta de baixo mais densa (gota)
    const rFim = amostraCru(visivel, v1);
    const rGota = rFim * 1.18;
    const ponta = Math.min(3 * rGota, corte > 0 ? resta * 0.45 : visivel * 0.9);
    const rIni = corte > 0 ? amostraCru(sIni, v1) : 0;
    const pontaI = corte > 0 ? Math.min(2.5 * rIni, resta * 0.45) : 0;
    const rgI = pontaI / 2;
    const nCorpo = N_ANEIS - N_PONTA;
    for (let i = 0; i < N_ANEIS; i++) {
      let s;
      if (i < N_INI) { const k = i / (N_INI - 1); s = sIni + pontaI * (1 - (1 - k) * (1 - k)); }
      else if (i < nCorpo) s = sIni + pontaI + ((i - N_INI) / (nCorpo - N_INI)) * (resta - ponta - pontaI);
      else { const k = (i - nCorpo) / (N_PONTA - 1); s = visivel - ponta * (1 - k) * (1 - k); }
      anelS[i] = s;
      let r = amostraCru(s, anelC[i], i);
      const e = visivel - s;                          // distância até a ponta
      const rg = Math.min(rGota, ponta / 2);
      // a gota da ponta é redonda: a elipse volta a círculo antes dela
      if (e < ponta) { const f = suave(rg * 0.5, ponta, e); anelW[i] = misto(1, anelW[i], f); anelH[i] = misto(1, anelH[i], f); }
      if (e < rg) r = rg * Math.sqrt(Math.max(0, 1 - ((rg - e) / rg) ** 2));
      else if (e < ponta) r = misto(r, rg, suave(ponta, rg, e));
      // ponta de cima depois de soltar: mesma gota redonda, espelhada
      const eI = s - sIni;
      if (pontaI > 0 && eI < pontaI) {
        const f = suave(rgI * 0.5, pontaI, eI);
        anelW[i] = misto(1, anelW[i], f); anelH[i] = misto(1, anelH[i], f);
        if (eI < rgI) r = rgI * Math.sqrt(Math.max(0, 1 - ((rgI - eI) / rgI) ** 2));
        else r = misto(r, rgI, suave(pontaI, rgI, eI));
      }
      // ondulação viscosa descendo o fio (só fora do pote). O termo em qd faz ela andar com a
      // rolagem também (no modo calmo t é 0); amplitude ≥ 0.08 já vira linguiça amarrada.
      const fora = suave(sLabio, sLabio + 0.5, s);
      if (e > rg && eI > rgI) r *= 1 + fora * (0.06 * Math.sin(10 * s - 6 * t - 12 * qd) + 0.035 * Math.sin(23 * s - 9 * t));
      anelR[i] = r;
    }
    // referencial de cada anel: T = direção do fio, N = eixo largo da elipse, B = T×N
    for (let i = 0; i < N_ANEIS; i++) {
      const a = anelC[Math.max(0, i - 1)], b = anelC[Math.min(N_ANEIS - 1, i + 1)];
      anelT[i].subVectors(b, a);
      if (anelT[i].lengthSq() < 1e-12) anelT[i].copy(i ? anelT[i - 1] : eixo); else anelT[i].normalize();
      // eixo largo da elipse = tangente da borda, projetada no plano do anel
      anelN[i].copy(largo).addScaledVector(anelT[i], -largo.dot(anelT[i]));
      if (anelN[i].lengthSq() < 1e-8) anelN[i].copy(i ? anelN[i - 1] : baixo); else anelN[i].normalize();
      anelB[i].crossVectors(anelT[i], anelN[i]);
    }
    // balanço lateral do fio (vivo), zero no lábio
    if (t !== 0) {
      for (let i = 0; i < N_ANEIS; i++) {
        const s = anelS[i];
        const m = suave(sLabio, sLabio + 0.7, s) * 0.02;
        anelC[i].addScaledVector(anelN[i], m * Math.sin(6 * s - 3.1 * t)).addScaledVector(anelB[i], m * Math.cos(4.5 * s - 2.3 * t));
      }
    }
    // vértices + normais (elipse em volta de C; normal inclinada pela variação do raio, −T·dr/ds)
    let o = 0;
    for (let i = 0; i < N_ANEIS; i++) {
      const ia = Math.max(0, i - 1), ib = Math.min(N_ANEIS - 1, i + 1);
      const ds = anelS[ib] - anelS[ia];
      const dr = ds > 1e-6 ? (anelR[ib] - anelR[ia]) / ds : 0;
      const C = anelC[i], T = anelT[i], N = anelN[i], Bn = anelB[i], r = anelR[i];
      const kw = anelW[i], kh = anelH[i];
      for (let j = 0; j <= N_LADOS; j++) {
        const cw = cosL[j], sh = senL[j];
        posJato[o] = C.x + r * (kw * cw * N.x + kh * sh * Bn.x);
        posJato[o + 1] = C.y + r * (kw * cw * N.y + kh * sh * Bn.y);
        posJato[o + 2] = C.z + r * (kw * cw * N.z + kh * sh * Bn.z);
        // normal da elipse ∝ (kh·cos, kw·sin) + inclinação do raio ao longo do fio
        let nx = kh * cw * N.x + kw * sh * Bn.x, ny = kh * cw * N.y + kw * sh * Bn.y, nz = kh * cw * N.z + kw * sh * Bn.z;
        const l0 = Math.hypot(nx, ny, nz) || 1;
        nx = nx / l0 - T.x * dr; ny = ny / l0 - T.y * dr; nz = nz / l0 - T.z * dr;
        const l = Math.hypot(nx, ny, nz) || 1;
        norJato[o] = nx / l; norJato[o + 1] = ny / l; norJato[o + 2] = nz / l;
        o += 3;
      }
    }
    atrPosJato.needsUpdate = true;
    atrNorJato.needsUpdate = true;

    // bagas: a maioria desce MONTADA no purê (rolando na superfície, do lado da câmera);
    // algumas se soltam no lábio e caem livres
    v2.crossVectors(grav, eixo);                     // = eixo × "cima"
    if (v2.lengthSq() < 1e-4) v2.set(0, 0, 1); else v2.normalize();
    for (let i = 0; i < N_BAGAS; i++) {
      const b = B[i];
      const tau = qd - b.saida;
      if (tau <= 0) { bagas.setMatrixAt(i, ZERO); continue; }
      // na saída elas somem junto com o fio: com o pote do tamanho de uma moeda, baga solta no ar
      // virava pontinho de pimenta espalhado pela tela
      const e = b.raio * suave(0, 0.03, tau) * (1 - suave(0.2, 0.6, corte));
      if (b.solta) {
        const tl = tau * 1.55;
        v3.copy(vel0).normalize().multiplyScalar(b.vel).addScaledVector(v2, b.lado * 0.5).addScaledVector(grav, -b.sobe);
        v1.copy(q2).addScaledVector(v3, tl).addScaledVector(grav, 0.5 * GRAV * tl * tl);
        if (v1.dot(grav) > fundo + 0.3) { bagas.setMatrixAt(i, ZERO); continue; }
        qTmp.setFromAxisAngle(b.eixo, b.giro * tl);
      } else {
        let sB = sLabio * 0.55 + b.vel * 7 * tau + 16 * tau * tau;
        if (sB > total) { bagas.setMatrixAt(i, ZERO); continue; }
        sB = Math.min(sB, visivel - rGota * 0.6);
        // acima do ponto onde o fio soltou não tem mais purê pra ela montar
        if (sB < 0.02 || sB < sIni + pontaI * 0.5) { bagas.setMatrixAt(i, ZERO); continue; }
        const rr = amostraCru(sB, v1, -1);
        amostraCru(Math.min(total, sB + 0.03), v3);
        v3.sub(v1).normalize();                        // tangente
        e1.copy(largo).addScaledVector(v3, -largo.dot(v3)).normalize();
        e2.crossVectors(v3, e1);
        // lado virado pra câmera, girado b.ang em volta do fio
        radial.set(0, 0, 1).addScaledVector(v3, -v3.z);
        if (radial.lengthSq() < 1e-6) radial.copy(e2); else radial.normalize();
        eTmp.crossVectors(v3, radial);
        radial.multiplyScalar(Math.cos(b.ang)).addScaledVector(eTmp, Math.sin(b.ang));
        const kr = Math.hypot(cruWs * radial.dot(e1), cruHs * radial.dot(e2));
        v1.addScaledVector(radial, rr * kr + e * 0.45);
        qTmp.setFromAxisAngle(b.eixo, (sB / b.raio) * 0.6);
      }
      escTmp.set(e, e * b.achata, e);
      mTmp.compose(v1, qTmp, escTmp);
      bagas.setMatrixAt(i, mTmp);
    }
    bagas.instanceMatrix.needsUpdate = true;
  }

  // ---------- quadro ----------
  function atualizar(dt) {
    if (precisaMedir) medir();
    // amortece o scrub (peso) — no modo calmo vai direto pro alvo
    const k = calmo ? 1 : 1 - Math.exp(-dt / 0.085);
    pAtual += (pAlvo - pAtual) * k;
    if (Math.abs(pAlvo - pAtual) < 1e-5) pAtual = pAlvo;
    sAtual += (sAlvo - sAtual) * k;
    if (Math.abs(sAlvo - sAtual) < 1e-5) sAtual = sAlvo;
    const kp = 1 - Math.exp(-dt * 3.5);
    ptr.x += (ptrAlvo.x - ptr.x) * kp;
    ptr.y += (ptrAlvo.y - ptr.y) * kp;

    const p = pAtual;
    const vivo = calmo ? 0 : 1;
    const t = calmo ? 0 : relogio;

    // palco: lugar e tamanho na tela + saída (encolhe, gira −25°)
    const S = lugar(p, palco.position);
    // Saída: encolhe ainda opaco e só some quando já está pequeno. Encolher e desbotar juntos
    // deixava um "fantasma" grande meio transparente, com o rótulo vazando por dentro.
    const es = suave(0, 0.65, sAtual);
    palco.scale.setScalar(Math.max(S * (1 - es), 1e-5));
    palco.rotation.z = -25 * GRAU * es;
    palco.visible = sAtual < 0.999;
    const opac = sAtual > 0 ? String(1 - suave(0.4, 0.65, sAtual)) : '';
    if (opac !== opacidadeAplicada) { canvas.style.opacity = opac; opacidadeAplicada = opac; }
    // Recorte rosa por trás: cheio na abertura; APAGADO enquanto o pote inclina pro derrame — de
    // raspão ele pinta uma faixa larga do rótulo de rosa por cima do "Açaí" (até com 0.6);
    // volta a 2.0 no derrame, onde faz o filete rosa na borda do fio. Função de p: rolar pra trás
    // desfaz igual.
    recorteRosa.intensity = 3.0 * (1 - suave(0.64, 0.70, p)) + 2.0 * suave(0.76, 0.84, p);
    // Mesmo trecho, mesmo motivo: com o rótulo virado pra direita, a régua rosa do AMBIENTE
    // (reflexo do verniz e, principalmente, a luz difusa que o ambiente espalha) lavava o logo
    // e o gargalo de rosa — baixar a intensidade não resolve, só escurece
    // o mesmo rosa. Daqui até o fim o rótulo e o plástico usam a sala SEM a régua rosa. A troca
    // é em p .67, com a boca de frente pra câmera (quase nada de rótulo à vista) e com o ambiente
    // a meia força nesse instante, então não se vê o "pulo".
    const vira = suave(0.64, 0.70, p);
    const envPote = vira < 0.5 ? envRT.texture : envSemRosaRT.texture;
    const kEnv = 1 - 0.5 * (1 - Math.abs(2 * vira - 1));
    for (const m of [matRotulo, plastico, matInterno]) { m.envMap = envPote; m.envMapIntensity = kEnv; }
    // verniz mais fino no tombo: de raspão ele espelhava a sala inteira num véu por cima da arte
    const raspao = vira * (1 - suave(0.80, 0.86, p));
    matRotulo.clearcoat = 0.6 - 0.3 * raspao;
    plastico.clearcoat = 0.35 - 0.1 * raspao;

    // pivô: roteiro + flutuação ociosa + inclinação do mouse (por cima do roteiro, no espaço da tela)
    poseBase(p, qBase);
    const amp = vivo * (1 - 0.7 * suave(0.66, 0.78, p));
    _eul2.set(
      0.030 * Math.sin(t * 0.9 + 1) * amp - ptr.y * 0.10 * vivo,
      0.060 * Math.sin(t * 0.55) * amp + ptr.x * 0.18 * vivo,
      0.025 * Math.sin(t * 0.7 + 2) * amp,
    );
    qExtra.setFromEuler(_eul2);
    pivo.quaternion.multiplyQuaternions(qExtra, qBase);
    pivo.position.set(0, 0.03 * Math.sin(t * 1.15) * amp, 0);

    atualizarTampa(p);

    // nível do purê: baixa um pouco enquanto derrama (só até 0.30: a boca tem que parecer cheia,
    // um pote quase vazio jorrando um fio grosso não convence). Começa a baixar já no tombo (.68):
    // cheio até .73 o purê virava um "disco em pé" tampando a boca do pote deitado.
    if (interior.visible) {
      const prof = misto(0.08, 0.30, suave(0.68, 0.82, p));
      const y = Y_BOCA - prof;
      // Purê grosso escorrega pro lado de baixo: o disco inclina até 11° na direção da gravidade
      // (vista de dentro do pote), o lado da borda que vai derramar fica mais cheio e o de cima
      // afunda. Só no tombo pro derrame; de frente (.64–.69) ele fica reto, como foi envasado.
      qTmp.copy(palco.quaternion).multiply(pivo.quaternion).invert();
      v1.set(0, -1, 0).applyQuaternion(qTmp);        // gravidade no espaço do pote
      const lateral = Math.hypot(v1.x, v1.z);
      const ang = 11 * GRAU * lateral * suave(0.69, 0.78, p);
      const r = raioInterno(y) + 0.004;
      if (ang > 1e-4) {
        const bx = v1.x / lateral, bz = v1.z / lateral;   // direção "ladeira abaixo" na boca
        // Inclinado, o disco encurta (cos) só na direção do tombo e a borda de baixo sobe pra onde
        // a parede é mais larga. Estica só nessa direção e escorrega o centro pro lado de baixo:
        // escala uniforme maior furava o rótulo do lado de cima (uma faixa roxa no logo).
        const k = 1 / Math.cos(ang) - 1;
        mAcaiE.set(r * (1 + k * bx * bx), 0, r * k * bx * bz, 0,
          0, 1, 0, 0,
          r * k * bx * bz, 0, r * (1 + k * bz * bz), 0,
          0, 0, 0, 1);
        acai.matrix.makeRotationAxis(v2.set(-bz, 0, bx), ang).multiply(mAcaiE);
        const desliza = ((R_INT_BOCA - R_INT_FUNDO) / (Y_BOCA - Y_INT_FUNDO)) * r * Math.tan(ang);
        acai.matrix.setPosition(bx * desliza, y, bz * desliza);
      } else {
        acai.matrix.makeScale(r, 1, r).setPosition(0, y, 0);
      }
      acai.matrixWorldNeedsUpdate = true;
    }

    atualizarNuvens(p);
    atualizarJato(p, t);
  }

  // Depois que o pote saiu de cena (saída = 1) não adianta redesenhar um quadro vazio a 60 fps:
  // limpa uma vez e espera ele voltar.
  let vazioDesenhado = false;
  function desenhar() {
    const vazio = !palco.visible && !nuvens.visible;
    if (vazio && vazioDesenhado) return;
    vazioDesenhado = vazio;
    renderer.render(cena, camera);
  }

  // Desenha sob demanda: só enquanto a rolagem (scrub), o mouse ou o fio de açaí (que escorre com o
  // tempo) mexem no quadro. Parado, nenhum quadro novo: a flutuação do pote parado é CSS (translate no
  // canvas, só o compositor). Antes o pote redesenhava a 60 fps pra sempre e comia uma CPU inteira.
  const mexendo = () => precisaMedir
    || Math.abs(pAlvo - pAtual) > 1e-5 || Math.abs(sAlvo - sAtual) > 1e-5
    || Math.abs(ptrAlvo.x - ptr.x) > 1e-3 || Math.abs(ptrAlvo.y - ptr.y) > 1e-3;
  const correTempo = () => !calmo && jato.visible;

  function quadro(agora) {
    raf = 0;
    const dt = Math.min(Math.max((agora - ultimo) / 1000, 0), 0.1);
    ultimo = agora;
    if (correTempo()) relogio += dt;
    vigiarDesempenho(dt);
    atualizar(dt);
    desenhar();
    if (mexendo() || correTempo()) raf = requestAnimationFrame(quadro);
  }

  function ligar() {
    if (raf || pausado || destruido) return;
    ultimo = performance.now();
    quadrosIgnorados = Math.max(quadrosIgnorados, 10);   // a volta da pausa não conta como lentidão
    raf = requestAnimationFrame(quadro);
  }
  function desligar() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // ---------- tamanho ----------
  const aoRedimensionar = () => { precisaMedir = true; ligar(); };
  let observador = null;
  if ('ResizeObserver' in window) {
    observador = new ResizeObserver(aoRedimensionar);
    observador.observe(canvas);
  }
  window.addEventListener('resize', aoRedimensionar);
  // a fonte chegando muda a quebra do parágrafo da abertura (e onde o texto começa): mede de novo
  const fontes = canvas.ownerDocument.fonts;
  fontes?.addEventListener?.('loadingdone', aoRedimensionar);

  // ---------- prepara: compila todos os shaders antes do 1º quadro (nada de engasgo no scroll) ----------
  medir();
  const escondidos = [];
  cena.traverse((o) => { if (!o.visible) { escondidos.push(o); o.visible = true; } });
  try {
    if (renderer.compileAsync) await renderer.compileAsync(cena, camera);
    else renderer.compile(cena, camera);
  } catch { /* compilar antes é só otimização */ }
  for (const o of escondidos) o.visible = false;
  atualizar(0);
  desenhar();
  ligar();

  const api = {
    progresso(p) { pAlvo = limita(+p || 0); ligar(); },
    saida(s) { sAlvo = limita(+s || 0); ligar(); },
    ponteiro(x, y) { ptrAlvo.set(limita(+x || 0, -1, 1), limita(+y || 0, -1, 1)); ligar(); },
    pausar(sim) {
      pausado = !!sim;
      if (pausado) { desligar(); return; }
      // Voltando: pula direto pro ponto atual da rolagem e desenha JÁ, antes do navegador pintar.
      // Senão (a) aparece por um quadro o desenho velho (depois de recarregar no meio da página,
      // o pote em pé da abertura) e (b) o amortecimento "avança rápido" o roteiro inteiro em
      // 0.3 s — giro, tampa, nuvens — na cara de quem só voltou a rolar.
      // Em microtarefa: no mesmo update do ScrollTrigger o pausar(false) chega ANTES do
      // progresso()/saida() novos (medido); a microtarefa roda depois deles e antes da pintura.
      if (!saltoAgendado) {
        saltoAgendado = true;
        queueMicrotask(() => {
          saltoAgendado = false;
          if (pausado || destruido) return;
          pAtual = pAlvo;
          sAtual = sAlvo;
          atualizar(0);
          desenhar();
        });
      }
      ligar();
    },
    destruir() {
      if (destruido) return;
      destruido = true;
      desligar();
      observador?.disconnect();
      window.removeEventListener('resize', aoRedimensionar);
      fontes?.removeEventListener?.('loadingdone', aoRedimensionar);
      mqMovimento?.removeEventListener?.('change', aoMudarMovimento);
      const geos = new Set(), mats = new Set();
      cena.traverse((o) => { if (o.geometry) geos.add(o.geometry); if (o.material) mats.add(o.material); });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      [txRotulo, txTampa, txFundo, txAcai.normal, txAcai.cor].forEach((tx) => tx?.dispose());
      envRT.dispose();
      envSemRosaRT.dispose();
      envAcaiRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.style.opacity = '';
    },
  };
  // Só pra bancada (teste-pote.html): desenha um quadro na hora, sem depender do
  // requestAnimationFrame (que congela em aba escondida). Não faz parte do contrato.
  Object.defineProperty(api, '_quadro', {
    value: (dt = 1 / 60) => { if (destruido) return; relogio += dt; atualizar(dt); desenhar(); },
  });
  return api;
}
