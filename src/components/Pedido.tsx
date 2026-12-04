'use client';

// Estado compartilhado da loja na página: a sacola (salva no navegador), o aviso "na sacola" e a
// ponte entre os combos e o montador (abrir um combo no copo).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { normalizarEstado, type Combo, type Estado } from '@/lib/loja';

const CHAVE_SACOLA = 'ceu-roxo:sacola';

export interface ItemSacola { id: string; estado: Estado; nome: string; qtd: number }
export interface PonteMontador { carregar(combo: Combo): void }

interface ContextoPedido {
  itens: ItemSacola[];
  quantidade: number;
  adicionar(estado: Estado, nome?: string): void;
  mudarQtd(id: string, delta: number): void;
  sacolaAberta: boolean;
  abrirSacola(): void;
  fecharSacola(): void;
  aviso: { texto: string; ver: boolean };
  avisar(texto: string): void;
  registrarMontador(ponte: PonteMontador | null): void;
  abrirNoMontador(combo: Combo): void;
}

const Contexto = createContext<ContextoPedido | null>(null);

export function usePedido() {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('usePedido fora do <ProvedorPedido>');
  return ctx;
}

export function ProvedorPedido({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ItemSacola[]>([]);
  const carregou = useRef(false);
  const [sacolaAberta, setSacolaAberta] = useState(false);
  const [aviso, setAviso] = useState({ texto: '', ver: false });
  const relogioAviso = useRef<number>(0);
  const ponte = useRef<PonteMontador | null>(null);

  // localStorage só existe no navegador: lê depois de montar (o HTML do servidor sai com a sacola vazia)
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_SACOLA) ?? 'null');
      // a sacola pode ser da versão antiga do montador (base + itens): vira camadas
      const lidos = Array.isArray(salvo)
        ? salvo.flatMap((i: Partial<ItemSacola>) => {
          const estado = normalizarEstado(i?.estado);
          return estado && estado.camadas.length && i.id ? [{ id: i.id, estado, nome: i.nome ?? '', qtd: Math.max(1, Number(i.qtd) || 1) }] : [];
        })
        : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do navegador
      setItens(lidos);
    } catch { /* sacola corrompida: começa vazia */ }
    carregou.current = true;
  }, []);
  useEffect(() => {
    if (!carregou.current) return;
    try { localStorage.setItem(CHAVE_SACOLA, JSON.stringify(itens)); } catch { /* aba anônima: fica só na memória */ }
  }, [itens]);

  const adicionar = useCallback((estado: Estado, nome = '') => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    setItens((lista) => [...lista, { id, estado: { tamanho: estado.tamanho, camadas: [...estado.camadas] }, nome, qtd: 1 }]);
  }, []);
  const mudarQtd = useCallback((id: string, delta: number) => {
    setItens((lista) => lista.map((i) => (i.id === id ? { ...i, qtd: i.qtd + delta } : i)).filter((i) => i.qtd > 0));
  }, []);
  const avisar = useCallback((texto: string) => {
    setAviso({ texto, ver: true });
    window.clearTimeout(relogioAviso.current);
    relogioAviso.current = window.setTimeout(() => setAviso((a) => ({ ...a, ver: false })), 3200);
  }, []);

  const valor = useMemo<ContextoPedido>(() => ({
    itens,
    quantidade: itens.reduce((s, i) => s + i.qtd, 0),
    adicionar,
    mudarQtd,
    sacolaAberta,
    abrirSacola: () => setSacolaAberta(true),
    fecharSacola: () => setSacolaAberta(false),
    aviso,
    avisar,
    registrarMontador: (p) => { ponte.current = p; },
    abrirNoMontador: (combo) => ponte.current?.carregar(combo),
  }), [itens, adicionar, mudarQtd, sacolaAberta, aviso, avisar]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
