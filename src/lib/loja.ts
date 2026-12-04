// =============================================================================
// Dados da açaiteria. É ESTE arquivo que muda de uma loja pra outra: nome, WhatsApp, horário,
// tamanhos, ingredientes, preços e combos. O montador, a sacola e a mensagem do WhatsApp leem
// tudo daqui (os textos fixos da página ficam nos componentes).
//
// O açaí é montado em CAMADAS, de baixo pra cima: cada toque num ingrediente derrama uma camada por
// cima do que já está no copo (açaí, leite condensado, açaí de novo, Ninho, fruta…). Cada ingrediente
// ocupa uma "medida" de altura e cada tamanho tem a sua capacidade: copo cheio, o site oferece o maior.
//
// Preço: o tamanho já vem com o açaí. Cada ingrediente conta UMA vez, mesmo repetido em várias
// camadas (a arrumação é por conta da casa). Inclusos e extra valem por grupo; grupo sem "extra"
// cobra o preço de cada item.
//
// "visual" diz como a camada aparece no copo:
//   acai   purê (açaí, cupuaçu…)          creme   creme grosso (creme de Ninho…)
//   calda  escorre pela parede            po      pó (leite Ninho, whey…)
//   banana · morango · kiwi · manga · granola · pacoca · amendoim · flocos · confete · coco   (peças)
// Purê, creme, calda e pó usam "cor". As peças são fotos do Blender (npm run blender -- camadas).
// A foto do botão de cada ingrediente também: public/midia/ingredientes/<id>.webp (npm run blender).
// Item novo sem foto aparece com uma bolinha da cor dele, nada quebra.
// =============================================================================

export type Peca =
  | 'banana' | 'morango' | 'kiwi' | 'manga' | 'granola' | 'pacoca' | 'amendoim' | 'flocos' | 'confete' | 'coco';
export type Visual = 'acai' | 'creme' | 'calda' | 'po' | Peca;

export interface Tamanho {
  id: string;
  nome: string;
  curto: string;
  preco: number;
  recipiente: 'copo' | 'tigela';
  /** o que vem impresso no copo */
  ml: number;
  /** quantas medidas de camada cabem (açaí = 3, fruta = 2,5, calda = 1…) */
  capacidade: number;
  /** quantos complementos vêm no preço */
  inclusos: number;
}

export interface Item {
  id: string;
  nome: string;
  visual: Visual;
  cor?: string;
  aba?: string;
  /** linha de baixo do botão (senão mostra o preço) */
  descricao?: string;
  /** preço próprio (grupos sem "extra") */
  preco?: number;
  /** altura da camada; sem isso vale a do visual (MEDIDA) */
  medida?: number;
}

export interface Grupo {
  id: string;
  titulo: string;
  aba?: string;
  /** número fixo, ou 'tamanho' (usa o "inclusos" do tamanho escolhido) */
  inclusos: number | 'tamanho';
  /** preço de cada um além dos inclusos */
  extra?: number;
  itens: Item[];
}

export interface Combo {
  id: string;
  nome: string;
  descricao: string;
  tamanho: string;
  /** de baixo pra cima */
  camadas: string[];
}

/** [abre, fecha]; null = fechado */
export type Turno = [string, string] | null;

export interface Loja {
  nome: string;
  cidade: string;
  whatsapp: string;
  /** o @ que aparece no site */
  instagram: string;
  /** pra onde o link do Instagram leva (sem isso, o perfil do @ acima) */
  instagramLink?: string;
  endereco: string;
  mapa: string;
  horario: Record<0 | 1 | 2 | 3 | 4 | 5 | 6, Turno>;
  entrega: { taxa: number; gratisAcima: number; tempo: string };
  pagamentos: string[];
  tamanhos: Tamanho[];
  grupos: Grupo[];
  combos: Combo[];
}

/** Um açaí montado: o tamanho e as camadas, de baixo pra cima (ids dos itens, podem repetir) */
export interface Estado {
  tamanho: string;
  camadas: string[];
}

export const LOJA: Loja = {
  nome: 'Céu Roxo',
  cidade: 'Belém',
  // Vitrine do portfólio: o pedido e o "fale com a gente" caem no WhatsApp do Lucas, e o Instagram da
  // marca (fictícia) leva pro perfil dele. Numa loja de verdade: o WhatsApp dela e tira o instagramLink.
  whatsapp: '5535988862172',            // só números, com 55 + DDD
  instagram: 'ceuroxo.acai',
  instagramLink: 'https://www.instagram.com/dev.lucassilva.ss/',
  endereco: 'Rua das Palmeiras, 120 · Umarizal, Belém',
  mapa: 'https://www.google.com/maps/search/?api=1&query=Umarizal%2C%20Bel%C3%A9m',

  // [abre, fecha] por dia da semana (0 = domingo). null = fechado. Fecha depois da meia-noite? Use "01:00".
  horario: {
    0: ['13:00', '23:00'], 1: null, 2: ['14:00', '23:00'], 3: ['14:00', '23:00'],
    4: ['14:00', '23:00'], 5: ['14:00', '00:30'], 6: ['13:00', '00:30'],
  },

  entrega: { taxa: 5, gratisAcima: 60, tempo: '30 a 45 min' },
  pagamentos: ['Pix', 'Cartão na entrega', 'Dinheiro'],

  tamanhos: [
    { id: '300', nome: 'Copo 300 ml', curto: '300 ml', preco: 14, recipiente: 'copo', ml: 300, capacidade: 11, inclusos: 2 },
    { id: '500', nome: 'Copo 500 ml', curto: '500 ml', preco: 19, recipiente: 'copo', ml: 500, capacidade: 15, inclusos: 3 },
    { id: '700', nome: 'Copo 700 ml', curto: '700 ml', preco: 24, recipiente: 'copo', ml: 700, capacidade: 19, inclusos: 4 },
    { id: 'tigela', nome: 'Tigela 1 L', curto: 'Tigela', preco: 34, recipiente: 'tigela', ml: 1000, capacidade: 13, inclusos: 5 },
  ],

  grupos: [
    {
      // o açaí já vem no preço do tamanho: repete à vontade. Só a base com preço soma (uma vez)
      id: 'acai', titulo: 'Açaí', aba: 'Açaí', inclusos: 0,
      itens: [
        { id: 'puro', nome: 'Açaí puro', descricao: 'Grosso, sem xarope', visual: 'acai', cor: '#3E1A4F' },
        { id: 'guarana', nome: 'Açaí com guaraná', descricao: 'Mais docinho', visual: 'acai', cor: '#4C1F49' },
        { id: 'zero', nome: 'Açaí zero açúcar', visual: 'acai', cor: '#362152', preco: 2 },
        { id: 'cupuacu', nome: 'Cupuaçu', descricao: 'O outro tesouro do Pará', visual: 'acai', cor: '#EBD7AE' },
      ],
    },
    {
      id: 'coberturas', titulo: 'Caldas', aba: 'Caldas', inclusos: 1, extra: 2,
      itens: [
        { id: 'leite-condensado', nome: 'Leite condensado', visual: 'calda', cor: '#FBEBC8' },
        { id: 'mel', nome: 'Mel', visual: 'calda', cor: '#E8961E' },
        { id: 'chocolate', nome: 'Calda de chocolate', visual: 'calda', cor: '#3B1D10' },
        { id: 'calda-morango', nome: 'Calda de morango', visual: 'calda', cor: '#C81F3A' },
      ],
    },
    {
      id: 'complementos', titulo: 'Complementos', inclusos: 'tamanho', extra: 2.5,
      itens: [
        { id: 'leite-em-po', nome: 'Leite Ninho', visual: 'po', cor: '#FFF7EA', aba: 'Cremes' },
        { id: 'banana', nome: 'Banana', visual: 'banana', aba: 'Frutas' },
        { id: 'morango', nome: 'Morango', visual: 'morango', aba: 'Frutas' },
        { id: 'kiwi', nome: 'Kiwi', visual: 'kiwi', aba: 'Frutas' },
        { id: 'manga', nome: 'Manga', visual: 'manga', aba: 'Frutas' },
        { id: 'granola', nome: 'Granola', visual: 'granola', aba: 'Crocantes' },
        { id: 'pacoca', nome: 'Paçoca', visual: 'pacoca', aba: 'Crocantes' },
        { id: 'amendoim', nome: 'Amendoim', visual: 'amendoim', aba: 'Crocantes' },
        { id: 'flocos', nome: 'Flocos de arroz', visual: 'flocos', aba: 'Crocantes' },
        { id: 'confete', nome: 'Confete', visual: 'confete', aba: 'Crocantes' },
        { id: 'coco', nome: 'Coco ralado', visual: 'coco', aba: 'Crocantes' },
      ],
    },
    {
      id: 'adicionais', titulo: 'Adicionais', inclusos: 0,
      itens: [
        { id: 'nutella', nome: 'Nutella', visual: 'calda', cor: '#4A2410', preco: 6, medida: 1.5, aba: 'Caldas' },
        { id: 'creme-ninho', nome: 'Creme de Ninho', visual: 'creme', cor: '#FFF4E0', preco: 5, aba: 'Cremes' },
        { id: 'whey', nome: 'Whey', visual: 'po', cor: '#EAD6B0', preco: 5, aba: 'Cremes' },
      ],
    },
  ],

  // Combos da casa (a foto do cartão é o próprio copo desenhado, camada por camada)
  combos: [
    { id: 'ninho', nome: 'Nuvem de Ninho', descricao: 'Açaí, leite condensado, açaí, Ninho, açaí e morango por cima. O mais pedido.', tamanho: '500', camadas: ['puro', 'leite-condensado', 'puro', 'leite-em-po', 'puro', 'morango'] },
    { id: 'belem', nome: 'Clássico de Belém', descricao: 'Do jeito que a beira do rio toma: banana no meio, granola e mel em cima.', tamanho: '500', camadas: ['puro', 'banana', 'puro', 'granola', 'mel'] },
    { id: 'tropical', nome: 'Tropical', descricao: 'Manga e kiwi entre as camadas, morango e leite condensado no topo.', tamanho: '500', camadas: ['puro', 'manga', 'puro', 'kiwi', 'morango', 'leite-condensado'] },
    { id: 'treino', nome: 'Pós-treino', descricao: 'Açaí com guaraná, banana, whey, amendoim e granola.', tamanho: '700', camadas: ['guarana', 'banana', 'guarana', 'whey', 'amendoim', 'guarana', 'granola'] },
  ],
};

// ---------------------------------------------------------------------------------------------
// Contas (iguais pro montador, pros combos e pra sacola)
// ---------------------------------------------------------------------------------------------
export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export type ItemComGrupo = Item & { grupo: Grupo };

export const tamanhoPorId = (id: string) => LOJA.tamanhos.find((t) => t.id === id) ?? LOJA.tamanhos[0];
const ITENS = new Map<string, ItemComGrupo>(LOJA.grupos.flatMap((g) => g.itens.map((i) => [i.id, { ...i, grupo: g }] as const)));
export const itemPorId = (id: string) => ITENS.get(id);
export const todosOsItens = () => [...ITENS.values()];

// altura de cada camada, em medidas (o copo de 500 ml tem 15)
const MEDIDA: Record<Visual, number> = {
  acai: 3, creme: 2, calda: 1, po: 1,
  banana: 2.5, morango: 2.5, kiwi: 2.5, manga: 2, granola: 1.5, pacoca: 1.5, amendoim: 1.5, flocos: 1.5, confete: 1.5, coco: 1,
};
export const medidaDe = (item: Item) => item.medida ?? MEDIDA[item.visual];
export const ocupado = (camadas: string[]) => camadas.reduce((s, id) => {
  const item = itemPorId(id);
  return s + (item ? medidaDe(item) : 0);
}, 0);
/** o menor tamanho maior que o atual (mesmo recipiente) onde cabem as camadas + a medida nova */
export function tamanhoQueCabe(estado: Estado, extra = 0) {
  const atual = tamanhoPorId(estado.tamanho);
  const precisa = ocupado(estado.camadas) + extra;
  return LOJA.tamanhos
    .filter((t) => t.recipiente === atual.recipiente && t.capacidade > atual.capacidade && t.capacidade >= precisa)
    .sort((a, b) => a.capacidade - b.capacidade)[0];
}

export const estadoPadrao = (): Estado => ({ tamanho: LOJA.tamanhos[1]?.id ?? LOJA.tamanhos[0].id, camadas: [] });

// a sacola salva no navegador pode ser da versão antiga ({ tamanho, base, itens }): vira camadas
export function normalizarEstado(e: unknown): Estado | null {
  if (!e || typeof e !== 'object') return null;
  const o = e as { tamanho?: unknown; camadas?: unknown; base?: unknown; itens?: unknown };
  const tamanho = typeof o.tamanho === 'string' ? tamanhoPorId(o.tamanho).id : estadoPadrao().tamanho;
  const lista: unknown[] = Array.isArray(o.camadas) ? o.camadas : [o.base, ...(Array.isArray(o.itens) ? o.itens : [])];
  return { tamanho, camadas: lista.filter((id): id is string => typeof id === 'string' && !!itemPorId(id)) };
}

export interface LinhaGrupo { grupo: Grupo; escolhidos: string[]; inclusos: number; extras: number; valor: number }

// Preço de um açaí montado: { tamanho, camadas } → { total, linhas por grupo }. Ingrediente repetido conta uma vez.
export function precoDe(estado: Estado) {
  const tamanho = tamanhoPorId(estado.tamanho);
  const distintos = [...new Set(estado.camadas)];
  let total = tamanho.preco;
  const grupos: LinhaGrupo[] = LOJA.grupos.map((g) => {
    const escolhidos = distintos.filter((id) => itemPorId(id)?.grupo.id === g.id);
    const inclusos = g.inclusos === 'tamanho' ? tamanho.inclusos : g.inclusos || 0;
    const extras = g.extra != null ? Math.max(0, escolhidos.length - inclusos) : 0;
    const valor = g.extra != null
      ? extras * g.extra
      : escolhidos.reduce((s, id) => s + (itemPorId(id)?.preco || 0), 0);
    total += valor;
    return { grupo: g, escolhidos, inclusos, extras, valor };
  });
  return { total, tamanho, grupos };
}

// quanto mais uma camada desse ingrediente custa agora: 'no copo' (repetir é grátis), 'incluso', '+ R$ 2,50'…
export function precoDoItem(id: string, estado: Estado) {
  const item = itemPorId(id);
  if (!item) return '';
  if (estado.camadas.includes(id)) return 'no copo';
  const g = item.grupo;
  if (g.extra == null) return item.preco ? `+ ${brl(item.preco)}` : item.descricao ?? 'no preço';
  const linha = precoDe(estado).grupos.find((x) => x.grupo.id === g.id)!;
  return linha.escolhidos.length < linha.inclusos ? 'incluso' : `+ ${brl(g.extra)}`;
}

/** nomes das camadas, de baixo pra cima */
export const nomesDasCamadas = (estado: Estado) => estado.camadas.map((id) => itemPorId(id)?.nome).filter((n): n is string => !!n);

// descrição curta de um açaí montado: "6 camadas: Açaí puro, leite condensado, …"
export function resumo(estado: Estado) {
  const nomes = nomesDasCamadas(estado);
  if (!nomes.length) return 'Copo vazio';
  return `${nomes.length} ${nomes.length === 1 ? 'camada' : 'camadas'}: ${nomes.map((n, i) => (i ? n.toLowerCase() : n)).join(', ')}`;
}

// nome de brincadeira pro copo montado (vai na sacola e no cartão de compartilhar): o tempo fecha
// conforme a pilha sobe (Garoa, Nuvem, Temporal…) e o sobrenome é o ingrediente mais de cima que não é açaí
export function nomeDoCopo(estado: Estado) {
  const n = estado.camadas.length;
  if (!n) return 'Copo vazio';
  const estrela = [...estado.camadas].reverse().map(itemPorId).find((i) => i && i.visual !== 'acai');
  const clima = n <= 2 ? 'Garoa' : n <= 4 ? 'Nuvem' : n <= 6 ? 'Temporal' : 'Céu inteiro';
  return `${clima} de ${estrela ? estrela.nome.replace(/^Calda de /, '') : 'açaí'}`;
}

// faixas de cor do copo (de baixo pra cima, na proporção da altura de cada camada): o copinho listrado da sacola
export function listrasDoCopo(estado: Estado) {
  const total = Math.max(ocupado(estado.camadas), tamanhoPorId(estado.tamanho).capacidade);
  let y = 0;
  const paradas: string[] = [];
  for (const id of estado.camadas) {
    const item = itemPorId(id);
    if (!item) continue;
    const cor = corDoItem(item).startsWith('conic') ? '#E63946' : corDoItem(item);
    const h = (medidaDe(item) / total) * 100;
    paradas.push(`${cor} ${y.toFixed(1)}% ${(y + h).toFixed(1)}%`);
    y += h;
  }
  paradas.push(`transparent ${y.toFixed(1)}%`);
  return `linear-gradient(to top, ${paradas.join(', ')})`;
}

// Aberto agora? → { aberto, texto } pro selo do cabeçalho
export function situacao(agora = new Date()) {
  const min = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const turno = (d: number) => LOJA.horario[d as keyof Loja['horario']];
  const dia = agora.getDay();
  const minutos = agora.getHours() * 60 + agora.getMinutes();
  // turno de ontem que passou da meia-noite
  const ontem = turno((dia + 6) % 7);
  if (ontem && min(ontem[1]) < min(ontem[0]) && minutos < min(ontem[1])) return { aberto: true, texto: `Aberto até ${ontem[1]}` };
  const hoje = turno(dia);
  if (hoje) {
    const abre = min(hoje[0]), fecha = min(hoje[1]);
    const viraDia = fecha <= abre;
    if (minutos >= abre && (viraDia || minutos < fecha)) return { aberto: true, texto: `Aberto até ${hoje[1]}` };
    if (minutos < abre) return { aberto: false, texto: `Abre hoje às ${hoje[0]}` };
  }
  for (let i = 1; i <= 7; i++) {
    const h = turno((dia + i) % 7);
    if (h) return { aberto: false, texto: i === 1 ? `Abre amanhã às ${h[0]}` : `Fechado · abre ${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][(dia + i) % 7]} às ${h[0]}` };
  }
  return { aberto: false, texto: 'Fechado' };
}

// ---------------------------------------------------------------------------------------------
// Links e imagens
// ---------------------------------------------------------------------------------------------
export const linkWhats = (texto = `Olá, ${LOJA.nome}!`) => `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(texto)}`;
export const linkInstagram = () => LOJA.instagramLink ?? `https://www.instagram.com/${LOJA.instagram}/`;
export const textoEntrega = () =>
  `Entrega em ${LOJA.entrega.tempo} · taxa ${brl(LOJA.entrega.taxa)}${LOJA.entrega.gratisAcima ? `, grátis acima de ${brl(LOJA.entrega.gratisAcima)}` : ''}`;

// render do Blender (npm run blender): um por ingrediente
export const fotoDoItem = (id: string) => `/midia/ingredientes/${id}.webp`;

// cor da bolinha de cada ingrediente (reserva quando não tem foto, e nas etiquetas das camadas)
const CORES_VISUAL: Partial<Record<Visual, string>> = {
  banana: '#F1E19C', morango: '#D9233A', kiwi: '#7DBE3A', manga: '#FFB21C', granola: '#C98E45', pacoca: '#D9B98C',
  amendoim: '#C58D57', flocos: '#E9B44C', coco: '#FFFBF2',
  confete: 'conic-gradient(#E63946 0 25%, #3A86FF 0 50%, #FFD60A 0 75%, #2A9D8F 0)',
};
export const corDoItem = (item: Item) => item.cor || CORES_VISUAL[item.visual] || '#B59BFF';
