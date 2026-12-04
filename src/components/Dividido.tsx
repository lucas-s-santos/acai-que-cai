import type { ElementType, ComponentPropsWithoutRef, ReactNode } from 'react';

// Texto já quebrado em palavras (e letras, se pedido) no servidor, pra coreografia só animar os pedaços.
// Leitor de tela lê a frase inteira numa cópia invisível; os pedaços ficam aria-hidden.
// Acento fica junto da letra (Intl.Segmenter). "mascarar": cada palavra numa caixa que corta o
// movimento (sobe por trás da máscara); o data-acende só mexe na opacidade e dispensa a máscara.
export type Parte = string | { texto: string; className: string };

const segmentador = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('pt', { granularity: 'grapheme' })
  : null;
const grafemas = (texto: string) => (segmentador ? Array.from(segmentador.segment(texto), (s) => s.segment) : Array.from(texto));

function quebrar(texto: string, letras: boolean, mascarar: boolean, chave: string): ReactNode[] {
  const saida: ReactNode[] = [];
  texto.split(/(\s+)/).forEach((parte, i) => {
    if (!parte) return;
    if (/^\s+$/.test(parte)) { saida.push(' '); return; }
    const palavra = (
      <span className="palavra" key={`${chave}-${i}`}>
        {letras ? grafemas(parte).map((g, j) => <span className="letra" key={j}>{g}</span>) : parte}
      </span>
    );
    saida.push(mascarar ? <span className="mascara" key={`${chave}-${i}`}>{palavra}</span> : palavra);
  });
  return saida;
}

type Props<T extends ElementType> = {
  como?: T;
  partes: Parte[];
  letras?: boolean;
  mascarar?: boolean;
} & Omit<ComponentPropsWithoutRef<T>, 'children'>;

export function Dividido<T extends ElementType = 'span'>({ como, partes, letras = false, mascarar = true, className, ...resto }: Props<T>) {
  const Tag = (como ?? 'span') as ElementType;
  const leitura = partes.map((p) => (typeof p === 'string' ? p : p.texto)).join('').replace(/\s+/g, ' ').trim();
  return (
    <Tag className={`${className ?? ''} dividido`.trim()} {...resto}>
      <span className="sr-only">{leitura}</span>
      <span className="split" aria-hidden="true">
        {partes.map((p, i) => (typeof p === 'string'
          ? quebrar(p, letras, mascarar, String(i))
          : <span className={p.className} key={i}>{quebrar(p.texto, letras, mascarar, String(i))}</span>))}
      </span>
    </Tag>
  );
}
