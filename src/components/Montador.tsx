'use client';

// "Monte o seu": o açaí em camadas. O cliente escolhe o copo e vai tocando nos ingredientes NA ORDEM
// que quiser: cada toque faz a Nuvinha derramar uma camada por cima do que já está no copo (açaí,
// leite condensado, açaí de novo, Ninho, fruta…). Do lado do copo, uma etiqueta por camada: arrasta
// pra trocar de lugar, × pra tirar. Copo cheio, oferece o tamanho maior.
// O copo é desenhado em canvas 2D (lib/copo/copo.ts): leve, e parado não gasta nada.
import Image from 'next/image';
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as EventoPonteiro } from 'react';
import {
  LOJA, brl, corDoItem, estadoPadrao, fotoDoItem, itemPorId, listrasDoCopo, medidaDe, nomeDoCopo, ocupado, precoDe, precoDoItem,
  tamanhoPorId, tamanhoQueCabe, type Combo, type Item, type ItemComGrupo, type Tamanho,
} from '@/lib/loja';
import type { Copo, Rotulo } from '@/lib/copo/copo';
import { Dividido } from './Dividido';
import { ConteudoBotao, Icone } from './Icones';
import { Nuvinha } from './Nuvinha';
import { usePedido } from './Pedido';

interface Camada { k: string; id: string }
interface Aba { id: string; titulo: string; itens: Item[] }

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

// abas a partir do loja.ts: a "aba" de cada item (ou do grupo), na ordem em que aparecem
function abasDaLoja(): Aba[] {
  const abas = new Map<string, Aba>();
  for (const g of LOJA.grupos) for (const i of g.itens) {
    const titulo = i.aba || g.aba || g.titulo, id = slug(titulo);
    if (!abas.has(id)) abas.set(id, { id, titulo, itens: [] });
    abas.get(id)!.itens.push(i);
  }
  return [...abas.values()];
}
const abas = abasDaLoja();
const MENOR_MEDIDA = Math.min(...LOJA.grupos.flatMap((g) => g.itens.map(medidaDe)));

let contador = 0;
const novaChave = () => `c${Date.now().toString(36)}${(contador++).toString(36)}`;
const comChaves = (ids: string[]) => ids.map((id) => ({ k: novaChave(), id }));

// ---------- estado do montador (com desfazer) ----------
interface Foto { tamanho: string; pilha: Camada[] }
interface EstadoMontador extends Foto { passado: Foto[] }
type Acao =
  | { tipo: 'por'; camada: Camada }
  | { tipo: 'tirar'; k: string }
  | { tipo: 'mover'; k: string; para: number; semHistorico?: boolean }
  | { tipo: 'tamanho'; id: string }
  | { tipo: 'esvaziar' }
  | { tipo: 'carregar'; tamanho: string; pilha: Camada[] }
  | { tipo: 'desfazer' };

const cabe = (tamanho: string, pilha: Camada[], extra = 0) => ocupado(pilha.map((c) => c.id)) + extra <= tamanhoPorId(tamanho).capacidade + 1e-6;

function reduzir(s: EstadoMontador, a: Acao): EstadoMontador {
  const guardar = (novo: Foto): EstadoMontador => ({ ...novo, passado: [...s.passado.slice(-29), { tamanho: s.tamanho, pilha: s.pilha }] });
  switch (a.tipo) {
    case 'por': {
      const item = itemPorId(a.camada.id);
      if (!item || !cabe(s.tamanho, s.pilha, medidaDe(item))) return s;
      return guardar({ tamanho: s.tamanho, pilha: [...s.pilha, a.camada] });
    }
    case 'tirar':
      return guardar({ tamanho: s.tamanho, pilha: s.pilha.filter((c) => c.k !== a.k) });
    case 'mover': {
      const i = s.pilha.findIndex((c) => c.k === a.k);
      const para = Math.max(0, Math.min(s.pilha.length - 1, a.para));
      if (i < 0 || i === para) return s;
      const pilha = [...s.pilha];
      const [c] = pilha.splice(i, 1);
      pilha.splice(para, 0, c);
      return a.semHistorico ? { ...s, pilha } : guardar({ tamanho: s.tamanho, pilha });
    }
    case 'tamanho':
      if (a.id === s.tamanho || !cabe(a.id, s.pilha)) return s;
      return guardar({ tamanho: a.id, pilha: s.pilha });
    case 'esvaziar':
      return s.pilha.length ? guardar({ tamanho: s.tamanho, pilha: [] }) : s;
    case 'carregar':
      return guardar({ tamanho: a.tamanho, pilha: a.pilha });
    case 'desfazer': {
      const antes = s.passado.at(-1);
      return antes ? { ...antes, passado: s.passado.slice(0, -1) } : s;
    }
  }
}

// "Me surpreenda": açaí, uma camada de algo, açaí de novo… e termina com peça ou calda por cima
function surpresa(t: Tamanho) {
  const sorteia = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
  const todos = LOJA.grupos.flatMap((g) => g.itens);
  const acais = todos.filter((i) => i.visual === 'acai');
  const meio = todos.filter((i) => i.visual !== 'acai');
  const base = Math.random() < 0.6 ? acais[0] : sorteia(acais);
  const ids = [base.id];
  let livre = t.capacidade - medidaDe(base);
  const usados = new Set<string>();
  while (livre >= 1) {
    const opcoes = meio.filter((i) => !usados.has(i.id) && medidaDe(i) <= livre - (livre > 6 ? 3 : 0));
    if (!opcoes.length) break;
    const i = sorteia(opcoes);
    ids.push(i.id);
    usados.add(i.id);
    livre -= medidaDe(i);
    if (usados.size >= 5) break;
    if (livre >= medidaDe(base) + 2.5 && Math.random() < 0.85) { ids.push(base.id); livre -= medidaDe(base); }
  }
  // por cima fica um ingrediente, nunca açaí puro
  if (ids.length > 1 && ids.at(-1) === base.id) ids.pop();
  return ids;
}

// copinho desenhado do seletor de tamanho: altura pelo ml; a tigela é larga e baixa
function DesenhoCopo({ t }: { t: Tamanho }) {
  if (t.recipiente === 'tigela') {
    return <svg viewBox="0 0 40 32" aria-hidden="true"><path d="M3 12h34c0 9.5-7.6 16-17 16S3 21.5 3 12z" /><path className="linha" d="M3 12h34" /></svg>;
  }
  const h = 14 + ((t.ml - 300) / 400) * 12;
  const topo = 30 - h;
  return <svg viewBox="0 0 40 32" aria-hidden="true"><path d={`M11 ${topo}h18l-2.6 ${h}h-12.8z`} /><path className="linha" d={`M10 ${topo}h20`} /></svg>;
}

function FotoIngrediente({ item }: { item: Item }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou) return <i className="ingrediente__cor" style={{ background: corDoItem(item) }} />;
  // WebP 384 px direto do Blender (o otimizador do Next guardava versões velhas em cache)
  return <Image className="ingrediente__foto" src={fotoDoItem(item.id)} alt="" width={384} height={384} unoptimized draggable={false} onError={() => setFalhou(true)} />;
}

export function Montador() {
  const { adicionar, avisar, registrarMontador } = usePedido();
  const [s, despachar] = useReducer(reduzir, undefined, () => ({ ...estadoPadrao(), pilha: [], passado: [] }));
  const [abaAtual, setAbaAtual] = useState(abas[0].id);
  const [chuva, setChuva] = useState<string | null>(null);
  const [tentou, setTentou] = useState(0);              // tentou pôr e não coube: o aviso pisca
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [compartilhando, setCompartilhando] = useState(false);

  const estudio = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const lugar = useRef<HTMLDivElement>(null);
  const nuvinha = useRef<HTMLDivElement>(null);
  const copo = useRef<Copo | null>(null);
  const rotulos = useRef(new Map<string, HTMLLIElement>());
  const ultimos = useRef<Rotulo[]>([]);
  const rapido = useRef(false);
  const atual = useRef(s);
  const arraste = useRef<{ k: string; y0: number; ativo: boolean; moveu: boolean } | null>(null);
  const chacoalho = useRef<number | null>(null);

  const tamanho = tamanhoPorId(s.tamanho);
  const estado = useMemo(() => ({ tamanho: s.tamanho, camadas: s.pilha.map((c) => c.id) }), [s.tamanho, s.pilha]);
  const preco = precoDe(estado);
  const usado = ocupado(estado.camadas);
  const livre = tamanho.capacidade - usado;
  const cheio = livre < MENOR_MEDIDA - 1e-6;
  const maior = tamanhoQueCabe(estado, MENOR_MEDIDA * 2);
  const nome = nomeDoCopo(estado);
  const comp = preco.grupos.find((g) => g.grupo.inclusos === 'tamanho');
  const extras = preco.grupos.reduce((t, g) => t + g.valor, 0);

  // ---------- o copo (canvas) ----------
  useEffect(() => {
    atual.current = s;
    copo.current?.definir(tamanhoPorId(s.tamanho), s.pilha, { rapido: rapido.current });
  }, [s]);

  useEffect(() => {
    const canvas = tela.current;
    if (!canvas) return;
    let cancelado = false;
    let io: IntersectionObserver | null = null;
    const relativo = (el: Element | null) => {
      const c = canvas.getBoundingClientRect();
      const r = el?.getBoundingClientRect() ?? c;
      return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    };
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('@/lib/copo/copo').then(({ criarCopo }) => {
      if (cancelado) return;
      const c = criarCopo({
        canvas,
        logo: '/midia/marca/logo-nuvem.png',
        semAnimacao: reduzido,
        caixa: () => relativo(lugar.current),
        origem: () => {
          const n = relativo(nuvinha.current);
          return { x: n.x + n.w / 2, y: n.y + n.h * 0.78 };
        },
        alturaRotulo: () => (canvas.clientWidth < 520 ? 27 : 33),
        limitesRotulo: () => {
          const n = relativo(nuvinha.current);
          return { topo: n.y + n.h * 0.9, baixo: canvas.clientHeight - 16 };
        },
        aoRotular: (lista) => {
          ultimos.current = lista;
          for (const r of lista) {
            const el = rotulos.current.get(r.k);
            if (!el || el.dataset.arrastando) continue;
            el.style.transform = `translate(${r.x}px, ${r.y}px) translateY(-50%)`;
            el.style.maxWidth = `${Math.max(90, canvas.clientWidth - r.x - 6)}px`;
            el.classList.add('camada--pronta');
          }
        },
        aoDerramar: (fase, _k, item: ItemComGrupo) => {
          if (fase === 'comecou') setChuva(corDoItem(item).startsWith('conic') ? '#E63946' : corDoItem(item));
          else if (!copo.current?.derramando()) { setChuva(null); rapido.current = false; }
        },
      });
      copo.current = c;
      c.definir(tamanhoPorId(atual.current.tamanho), atual.current.pilha);
      io = new IntersectionObserver(([e]) => c.pausar(!e.isIntersecting), { rootMargin: '200px' });
      io.observe(canvas);
    });
    // ?debug: estado do montador à mão no console (e pras ferramentas de print)
    if (new URLSearchParams(window.location.search).has('debug')) {
      Object.assign(window, { __montador: { get estado() { return atual.current; }, get copo() { return copo.current; } } });
    }
    return () => {
      cancelado = true;
      io?.disconnect();
      copo.current?.destruir();
      copo.current = null;
    };
  }, []);

  // combo aberto no montador: as camadas caem uma atrás da outra, rapidinho
  useEffect(() => {
    registrarMontador({
      carregar(combo: Combo) {
        rapido.current = true;
        despachar({ tipo: 'carregar', tamanho: combo.tamanho, pilha: comChaves(combo.camadas) });
      },
    });
    return () => registrarMontador(null);
  }, [registrarMontador]);

  // ---------- ações ----------
  // a foto do ingrediente voa do botão até a Nuvinha (de onde a camada cai)
  function voar(de: Element | null) {
    const n = nuvinha.current;
    if (!de || !n || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = de.getBoundingClientRect(), b = n.getBoundingClientRect();
    const fantasma = de.cloneNode(true) as HTMLElement;
    fantasma.className = 'fantasma';
    Object.assign(fantasma.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.append(fantasma);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height * 0.5 - (a.top + a.height / 2);
    fantasma.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 70}px) scale(.85) rotate(-12deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.25) rotate(8deg)`, opacity: 0 },
    ], { duration: 560, easing: 'cubic-bezier(.3, .7, .4, 1)', fill: 'forwards' });
    // remove por relógio: o gravador de vídeo pausa as animações e o onfinish nunca chegaria
    window.setTimeout(() => fantasma.remove(), 620);
  }

  function por(id: string, botao: HTMLElement | null) {
    const item = itemPorId(id);
    if (!item) return;
    if (!cabe(atual.current.tamanho, atual.current.pilha, medidaDe(item))) {
      setTentou((n) => n + 1);
      copo.current?.chacoalhar(0.35);
      return;
    }
    voar(botao?.querySelector('.ingrediente__foto, .ingrediente__cor') ?? null);
    despachar({ tipo: 'por', camada: { k: novaChave(), id } });
  }

  function trocarTamanho(t: Tamanho) {
    if (!cabe(t.id, atual.current.pilha)) {
      avisar(`Suas camadas não cabem no ${t.nome.toLowerCase()}. Tira umas antes.`);
      copo.current?.chacoalhar(0.4);
      return;
    }
    despachar({ tipo: 'tamanho', id: t.id });
  }

  async function compartilhar() {
    if (compartilhando) return;
    setCompartilhando(true);
    try {
      const { compartilharCopo } = await import('@/lib/copo/cartao');
      const r = await compartilharCopo(estado, nome);
      if (r === 'baixou') avisar('Imagem do seu copo baixada');
    } catch (erro) {
      console.warn('[montador] não deu pra compartilhar:', erro);
      avisar('Não deu pra gerar a imagem agora');
    } finally {
      setCompartilhando(false);
    }
  }

  // ---------- etiquetas: arrastar pra trocar a camada de lugar ----------
  function soltar(k: string) {
    const el = rotulos.current.get(k);
    if (el) delete el.dataset.arrastando;
    arraste.current = null;
    setArrastando(null);
    const r = ultimos.current.find((x) => x.k === k);
    if (el && r) el.style.transform = `translate(${r.x}px, ${r.y}px) translateY(-50%)`;
  }
  const eventosEtiqueta = (k: string) => ({
    onPointerDown(e: EventoPonteiro<HTMLLIElement>) {
      if ((e.target as Element).closest('button') || e.button > 0) return;
      arraste.current = { k, y0: e.clientY, ativo: false, moveu: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: EventoPonteiro<HTMLLIElement>) {
      const a = arraste.current;
      if (!a || a.k !== k || !tela.current) return;
      if (!a.ativo) {
        if (Math.abs(e.clientY - a.y0) < 6) return;
        a.ativo = true;
        e.currentTarget.dataset.arrastando = '1';
        setArrastando(k);
      }
      const c = tela.current.getBoundingClientRect();
      const y = e.clientY - c.top;
      const r = ultimos.current.find((x) => x.k === k);
      e.currentTarget.style.transform = `translate(${r?.x ?? 0}px, ${y}px) translateY(-50%) scale(1.06)`;
      // nova posição = quantas camadas ficaram abaixo do dedo
      const para = ultimos.current.filter((x) => x.k !== k && x.y > y).length;
      const agora = atual.current.pilha.findIndex((c2) => c2.k === k);
      if (para !== agora) {
        despachar({ tipo: 'mover', k, para, semHistorico: a.moveu });
        a.moveu = true;
      }
    },
    onPointerUp() { soltar(k); },
    onPointerCancel() { soltar(k); },
    onKeyDown(e: KeyboardEvent<HTMLLIElement>) {
      const i = atual.current.pilha.findIndex((c) => c.k === k);
      if (e.key === 'ArrowUp') { e.preventDefault(); despachar({ tipo: 'mover', k, para: i + 1 }); }
      if (e.key === 'ArrowDown') { e.preventDefault(); despachar({ tipo: 'mover', k, para: i - 1 }); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); despachar({ tipo: 'tirar', k }); }
    },
  });

  const aba = abas.find((a) => a.id === abaAtual) ?? abas[0];
  const vezes = (id: string) => estado.camadas.filter((x) => x === id).length;
  const pct = Math.min(100, Math.round((usado / tamanho.capacidade) * 100));
  const resumoConta = s.pilha.length
    ? [
      `${s.pilha.length} ${s.pilha.length === 1 ? 'camada' : 'camadas'}`,
      comp && comp.escolhidos.length ? `${Math.min(comp.escolhidos.length, comp.inclusos)} de ${comp.inclusos} complementos inclusos` : '',
      extras ? `extras ${brl(extras)}` : '',
    ].filter(Boolean).join(' · ')
    : 'Escolhe o copo e começa pelo açaí';

  return (
    <section className="monte secao-sobe" id="monte" data-tema="claro" data-montador>
      {/* Borda de purê: o açaí que o pote derrama "cai" aqui. A coreografia faz as gotas crescerem junto
          com a saída do pote; sem JS fica parada, já escorrida. */}
      <svg className="escorrido" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true" focusable="false" data-escorre>
        <path d="M0 0H1440V20Q1430 23 1420 20Q1413 20 1413 27V37A9 9 0 0 1 1395 37V27Q1395 20 1388 20Q1355 17 1322 20Q1315 20 1315 27V71A15 15 0 0 1 1285 71V27Q1285 20 1278 20Q1208 23 1138 20Q1131 20 1131 27V49A11 11 0 0 1 1109 49V27Q1109 20 1102 20Q1053 17 1004 20Q997 20 997 27V95A17 17 0 0 1 963 95V27Q963 20 956 20Q903 23 850 20Q843 20 843 27V55A11 11 0 0 1 821 55V27Q821 20 814 20Q753.5 17 693 20Q686 20 686 27V68A14 14 0 0 1 658 68V27Q658 20 651 20Q593 23 535 20Q528 20 528 27V34A8 8 0 0 1 512 34V27Q512 20 505 20Q423.5 17 342 20Q335 20 335 27V59A13 13 0 0 1 309 59V27Q309 20 302 20Q229.5 23 157 20Q150 20 150 27V44A10 10 0 0 1 130 44V27Q130 20 123 20Q61.5 17 0 20Z" />
        <g className="escorrido__brilho"><ellipse cx="1293.7" cy="70.3" rx="3" ry="6.8" /><ellipse cx="1115.4" cy="48.5" rx="2.2" ry="5" /><ellipse cx="972.9" cy="94.2" rx="3.4" ry="7.7" /><ellipse cx="827.4" cy="54.5" rx="2.2" ry="5" /><ellipse cx="666.1" cy="67.3" rx="2.8" ry="6.3" /><ellipse cx="316.5" cy="58.4" rx="2.6" ry="5.9" /></g>
      </svg>

      <div className="monte__cabeca">
        <p className="rotulo">Monte o seu</p>
        <Dividido como="h2" className="titulo-xl" data-split partes={['Camada por camada.']} />
        <p className="lead">Açaí, leite condensado, açaí de novo, Ninho, fruta por cima… Toca nos ingredientes na ordem que quiser: a Nuvinha derrama cada um no copo.</p>
      </div>

      <div className={`estudio${s.pilha.length ? '' : ' estudio--vazio'}${arrastando ? ' estudio--arrastando' : ''}`} ref={estudio} data-anima>
        <div className="estudio__ceu" aria-hidden="true" />

        <div className="estudio__copo">
          <div className="tamanhos" role="radiogroup" aria-label="Tamanho">
            {LOJA.tamanhos.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t.id === s.tamanho} data-tamanho={t.id} className="tamanho" onClick={() => trocarTamanho(t)}>
                <DesenhoCopo t={t} />
                <span className="tamanho__nome">{t.curto}</span>
                <small>{brl(t.preco)}</small>
              </button>
            ))}
          </div>

          <div className="copo">
            <canvas
              ref={tela} className="copo__tela" role="img" aria-label={`Seu açaí: ${tamanho.nome}, ${s.pilha.length} camadas`}
              onPointerDown={(e) => { chacoalho.current = e.clientX; }}
              onPointerMove={(e) => {
                if (chacoalho.current == null) return;
                const dx = e.clientX - chacoalho.current;
                chacoalho.current = e.clientX;
                if (Math.abs(dx) > 1) copo.current?.chacoalhar(dx / 60);
              }}
              onPointerUp={() => { chacoalho.current = null; }}
              onPointerLeave={() => { chacoalho.current = null; }}
            />
            <div className="copo__lugar" ref={lugar} aria-hidden="true" />
            <Nuvinha ref={nuvinha} chovendo={!!chuva} cor={chuva ?? undefined} className="copo__nuvinha" />
            <ol className={`camadas${s.pilha.length > 8 ? ' camadas--muitas' : ''}`} aria-label="Camadas do seu açaí, de baixo pra cima">
              {s.pilha.map((c, i) => {
                const item = itemPorId(c.id)!;
                return (
                  <li
                    key={c.k} className={`camada${arrastando === c.k ? ' camada--arrastando' : ''}`} tabIndex={0}
                    ref={(el) => { if (el) rotulos.current.set(c.k, el); else rotulos.current.delete(c.k); }}
                    aria-label={`${i + 1}ª camada: ${item.nome}. Setas pra mudar de lugar, Delete pra tirar.`}
                    {...eventosEtiqueta(c.k)}
                  >
                    <i className="camada__cor" style={{ background: corDoItem(item) }} />
                    <span className="camada__nome">{item.nome}</span>
                    <button type="button" className="camada__tirar" aria-label={`Tirar ${item.nome}`} onClick={() => despachar({ tipo: 'tirar', k: c.k })}>
                      <Icone nome="fechar" />
                    </button>
                  </li>
                );
              })}
            </ol>
            {!s.pilha.length && <p className="copo__vazio">Toca num ingrediente que eu derramo no copo. <b>Começa pelo açaí!</b></p>}
          </div>

          <div className="copo__barra">
            <div className="medidor" style={{ '--cheio': `${pct}%` } as CSSProperties} aria-live="polite">
              <span className="medidor__trilho"><i /></span>
              {cheio || tentou ? (
                <span key={tentou} className={`medidor__texto${tentou ? ' medidor__texto--pisca' : ''}`}>
                  {cheio ? 'Copo cheio!' : 'Não cabe mais isso.'}{' '}
                  {maior ? (
                    <button type="button" className="medidor__maior" onClick={() => { setTentou(0); despachar({ tipo: 'tamanho', id: maior.id }); }}>
                      Passar pro {maior.curto} (+ {brl(maior.preco - tamanho.preco)})
                    </button>
                  ) : 'Tira uma camada pra trocar.'}
                </span>
              ) : (
                <span className="medidor__texto">{s.pilha.length ? `${pct}% cheio` : `Cabem ${Math.floor(tamanho.capacidade / 3)} camadas de açaí`}</span>
              )}
            </div>
            <div className="copo__acoes">
              <button type="button" className="acao" onClick={() => despachar({ tipo: 'desfazer' })} disabled={!s.passado.length} data-montador-desfazer>
                <Icone nome="desfazer" /><span>Desfazer</span>
              </button>
              <button type="button" className="acao" onClick={() => { setTentou(0); despachar({ tipo: 'esvaziar' }); }} disabled={!s.pilha.length} data-montador-limpar>
                <Icone nome="esvaziar" /><span>Esvaziar</span>
              </button>
              <button type="button" className="acao" onClick={() => { setTentou(0); rapido.current = true; despachar({ tipo: 'carregar', tamanho: s.tamanho, pilha: comChaves(surpresa(tamanho)) }); }} data-montador-surpresa>
                <Icone nome="dado" /><span>Me surpreenda</span>
              </button>
              <button type="button" className="acao" onClick={compartilhar} disabled={s.pilha.length < 2 || compartilhando} data-montador-compartilhar>
                <Icone nome="compartilhar" /><span>{compartilhando ? 'Gerando…' : 'Compartilhar'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="estudio__painel">
          <p className="painel__titulo">Próxima camada</p>
          <div className="abas" role="tablist" aria-label="Ingredientes">
            {abas.map((a) => {
              const n = a.itens.filter((i) => estado.camadas.includes(i.id)).length;
              return (
                <button key={a.id} type="button" role="tab" data-aba={a.id} aria-selected={a.id === abaAtual} onClick={() => setAbaAtual(a.id)}>
                  {a.titulo}{n ? <b>{n}</b> : null}
                </button>
              );
            })}
          </div>
          <div className="ingredientes" role="tabpanel" aria-label={aba.titulo}>
            {aba.itens.map((item) => {
              const n = vezes(item.id);
              const naoCabe = medidaDe(item) > livre + 1e-6;
              return (
                <button
                  key={item.id} type="button" data-item={item.id}
                  className={`ingrediente${n ? ' ingrediente--no-copo' : ''}${naoCabe ? ' ingrediente--nao-cabe' : ''}`}
                  onClick={(e) => por(item.id, e.currentTarget)}
                >
                  <FotoIngrediente item={item} />
                  <span className="ingrediente__nome">{item.nome}</span>
                  <small>{precoDoItem(item.id, estado)}</small>
                  {n ? <b className="ingrediente__vezes" aria-label={`${n} no copo`}>{n > 1 ? `×${n}` : '✓'}</b> : null}
                </button>
              );
            })}
          </div>
          <div className="ideias">
            <p className="ideias__titulo">Sem ideia? Começa por um da casa:</p>
            <div className="ideias__lista">
              {LOJA.combos.map((c) => (
                <button
                  key={c.id} type="button" className="ideia" data-ideia={c.id}
                  onClick={() => { setTentou(0); rapido.current = true; despachar({ tipo: 'carregar', tamanho: c.tamanho, pilha: comChaves(c.camadas) }); }}
                >
                  <i style={{ backgroundImage: listrasDoCopo({ tamanho: c.tamanho, camadas: c.camadas }) }} aria-hidden="true" />{c.nome}
                </button>
              ))}
            </div>
          </div>
          <p className="painel__dica">
            {abaAtual === abas[0].id
              ? 'Repete o açaí entre as camadas: é ele que segura o recheio.'
              : 'Arrasta as etiquetas do lado do copo pra trocar a ordem. Chacoalha o copo pra ver balançar.'}
          </p>
        </div>

        <div className="estudio__conta">
          <div className="conta__texto">
            <span>{s.pilha.length ? nome : tamanho.nome}</span>
            <small>{s.pilha.length ? `${tamanho.nome} · ${resumoConta}` : resumoConta}</small>
          </div>
          <strong className="conta__total">{brl(preco.total)}</strong>
          <button
            className="botao botao--rosa" type="button" data-montador-adicionar disabled={!s.pilha.length}
            onClick={() => { adicionar(estado, nome); avisar(`${nome} na sacola! ${brl(preco.total)}`); }}
          >
            <ConteudoBotao texto="Pôr na sacola" icone="pote" />
          </button>
        </div>
      </div>
    </section>
  );
}
