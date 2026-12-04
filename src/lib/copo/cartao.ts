// Cartão pra compartilhar o copo montado (1080×1350, o retrato do Instagram): o copo desenhado, o
// nome que o montador deu pra ele, as camadas e o preço. No celular abre o "compartilhar" do sistema
// (Instagram, WhatsApp…); no computador baixa o PNG.
import { LOJA, brl, corDoItem, itemPorId, precoDe, tamanhoPorId, type Estado } from '@/lib/loja';
import { fotoDoCopo } from './copo';

const L = 1080, A = 1350;

function fonte(variavel: string, reserva: string) {
  const f = getComputedStyle(document.documentElement).getPropertyValue(variavel).trim();
  return f ? `${f}, ${reserva}` : reserva;
}

export async function cartaoDoCopo(estado: Estado, nome: string) {
  const titulo = fonte('--font-fraunces', 'Georgia, serif');
  const texto = fonte('--font-figtree', 'system-ui, sans-serif');
  await document.fonts?.ready;
  const tamanho = tamanhoPorId(estado.tamanho);
  const copo = await fotoDoCopo(tamanho, estado.camadas, 560, 900, { escala: 1, caixa: { x: 30, y: 40, w: 500, h: 840 } });
  const logo = await new Promise<HTMLImageElement>((pronto, falha) => {
    const img = new Image();
    img.onload = () => pronto(img);
    img.onerror = falha;
    img.src = '/midia/marca/logo-nuvem.png';
  });

  const c = document.createElement('canvas');
  c.width = L;
  c.height = A;
  const ctx = c.getContext('2d')!;
  // céu: noite em cima, roxo, rosa no horizonte
  const ceu = ctx.createLinearGradient(0, 0, 0, A);
  ceu.addColorStop(0, '#12051C');
  ceu.addColorStop(0.45, '#2A0B45');
  ceu.addColorStop(0.8, '#5B1E7A');
  ceu.addColorStop(1, '#C45FA0');
  ctx.fillStyle = ceu;
  ctx.fillRect(0, 0, L, A);
  ctx.fillStyle = 'rgba(255, 255, 255, .8)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 397) % L, y = (i * 211) % (A * 0.55), r = 0.8 + ((i * 7) % 5) / 3;
    ctx.globalAlpha = 0.25 + ((i * 13) % 10) / 14;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // nuvens embaixo
  ctx.fillStyle = 'rgba(255, 214, 236, .55)';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(-40 + i * 105, A - 40 + Math.sin(i * 1.7) * 30, 110 + (i % 3) * 30, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 243, 236, .9)';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(-60 + i * 110, A + 20 + Math.cos(i * 1.3) * 26, 100 + (i % 4) * 22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.drawImage(copo, 30, 300, 560, 900);

  // cabeçalho
  ctx.drawImage(logo, 70, 70, 300, (300 * logo.naturalHeight) / logo.naturalWidth);
  ctx.fillStyle = '#B59BFF';
  ctx.font = `700 26px ${texto}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('MEU AÇAÍ, CAMADA POR CAMADA', 72, 232);
  ctx.fillStyle = '#FFA6CF';
  ctx.font = `800 88px ${titulo}`;
  const palavras = nome.split(' ');
  const linhas: string[] = [];
  let linha = '';
  for (const p of palavras) {
    const teste = linha ? `${linha} ${p}` : p;
    if (ctx.measureText(teste).width > 940 && linha) { linhas.push(linha); linha = p; } else linha = teste;
  }
  linhas.push(linha);
  linhas.slice(0, 2).forEach((l, i) => ctx.fillText(l, 68, 320 + i * 86));

  // camadas, de cima pra baixo (como se vê no copo)
  const x0 = 600;
  let y = 470 + (linhas.length > 1 ? 70 : 0);
  ctx.font = `700 24px ${texto}`;
  ctx.fillStyle = 'rgba(255, 243, 236, .7)';
  ctx.fillText(`${tamanho.nome.toUpperCase()} · ${estado.camadas.length} CAMADAS`, x0, y);
  y += 54;
  const lista = [...estado.camadas].reverse().slice(0, 12);
  for (const id of lista) {
    const item = itemPorId(id);
    if (!item) continue;
    const cor = corDoItem(item);
    ctx.fillStyle = cor.startsWith('conic') ? '#E63946' : cor;
    ctx.beginPath();
    ctx.arc(x0 + 14, y - 9, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 243, 236, .5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FFF3EC';
    ctx.font = `700 34px ${texto}`;
    ctx.fillText(item.nome, x0 + 44, y);
    y += 52;
  }
  if (estado.camadas.length > 12) {
    ctx.fillStyle = 'rgba(255, 243, 236, .6)';
    ctx.fillText(`+ ${estado.camadas.length - 12} camadas`, x0 + 44, y);
  }

  // rodapé: preço e onde pedir
  ctx.fillStyle = '#12051C';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.roundRect(x0 - 10, A - 260, L - x0 - 50, 170, 36);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#FFA6CF';
  ctx.font = `900 64px ${titulo}`;
  ctx.fillText(brl(precoDe(estado).total), x0 + 22, A - 182);
  ctx.fillStyle = '#FFF3EC';
  ctx.font = `700 26px ${texto}`;
  ctx.fillText(`Monte o seu · @${LOJA.instagram}`, x0 + 24, A - 128);
  return c;
}

/** compartilha (celular) ou baixa (computador); devolve o que aconteceu */
export async function compartilharCopo(estado: Estado, nome: string): Promise<'compartilhou' | 'baixou' | 'cancelou'> {
  const canvas = await cartaoDoCopo(estado, nome);
  const blob = await new Promise<Blob | null>((pronto) => canvas.toBlob(pronto, 'image/png'));
  if (!blob) throw new Error('não deu pra gerar a imagem');
  const arquivo = new File([blob], 'meu-acai-ceu-roxo.png', { type: 'image/png' });
  const dados = { files: [arquivo], title: nome, text: `${nome}: o meu açaí na ${LOJA.nome}` };
  // compartilhar do sistema só no celular (no computador o Windows abre um painel estranho: lá baixa)
  const celular = window.matchMedia('(pointer: coarse)').matches;
  if (celular && navigator.canShare?.(dados)) {
    try {
      await navigator.share(dados);
      return 'compartilhou';
    } catch (erro) {
      if ((erro as Error).name === 'AbortError') return 'cancelou';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = arquivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'baixou';
}
