'use client';

// Cabeçalho: uma barra só (logo, seções, horário, sacola). A seção em que a pessoa está fica acesa.
// No celular as seções vão pro menu de tela cheia (com horário, WhatsApp e endereço) e a barra fica
// só com o logo, a sacola e o botão do menu.
import Image from 'next/image';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { LOJA, linkInstagram, linkWhats } from '@/lib/loja';
import { rolagem } from '@/lib/rolagem';
import { Icone } from './Icones';
import { usePedido } from './Pedido';
import { Situacao } from './Situacao';

const SECOES = [
  { id: 'monte', nome: 'Monte o seu' },
  { id: 'queridinhos', nome: 'Queridinhos' },
  { id: 'jeito', nome: 'Do jeito certo' },
  { id: 'onde', nome: 'Onde estamos' },
];

export function Cabecalho() {
  const { quantidade, abrirSacola } = usePedido();
  const [ativa, setAtiva] = useState<string | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);

  // seção na tela: a que cruza a linha a 40% da altura
  useEffect(() => {
    const visiveis = new Set<string>();
    const io = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        if (e.isIntersecting) visiveis.add(e.target.id); else visiveis.delete(e.target.id);
      }
      setAtiva(SECOES.find((s) => visiveis.has(s.id))?.id ?? null);
    }, { rootMargin: '-40% 0px -59% 0px' });
    SECOES.forEach((s) => { const el = document.getElementById(s.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const d = menu.current;
    if (!d) return;
    if (menuAberto && !d.open) { d.showModal(); rolagem()?.stop(); }
    if (!menuAberto && d.open) d.close();
  }, [menuAberto]);

  // fecha antes do clique chegar na rolagem (a âncora só rola com a rolagem ligada)
  const fecharMenu = () => { setMenuAberto(false); menu.current?.close(); rolagem()?.start(); };

  return (
    <header className="cabecalho" data-cabecalho>
      <div className="cabecalho__barra">
        <a className="cabecalho__logo" href="#topo" aria-label={`${LOJA.nome}, voltar ao topo`}>
          <Image src="/midia/marca/logo-nuvem.png" alt={LOJA.nome} width={1020} height={354} priority sizes="120px" />
        </a>
        <nav className="cabecalho__nav" aria-label="Principal">
          {SECOES.map((s) => (
            <a key={s.id} href={`#${s.id}`} aria-current={ativa === s.id ? 'location' : undefined}>{s.nome}</a>
          ))}
        </nav>
        <div className="cabecalho__acoes">
          <Situacao className="situacao" reserva="Horário" />
          <a className="cabecalho__sacola" href="#sacola" data-abrir-sacola onClick={(e) => { e.preventDefault(); abrirSacola(); }}>
            <Icone nome="pote" /><span>Sacola</span><b className="contador" hidden={quantidade === 0}>{quantidade}</b>
          </a>
          <button className="cabecalho__menu" type="button" aria-haspopup="dialog" aria-expanded={menuAberto} onClick={() => setMenuAberto(true)}>
            <Icone nome="menu" /><span>Menu</span>
          </button>
        </div>
      </div>

      <dialog
        className="menu" ref={menu} aria-label="Menu" data-lenis-prevent
        onClose={() => { setMenuAberto(false); rolagem()?.start(); }}
      >
        <div className="menu__topo">
          <Image src="/midia/marca/logo-nuvem.png" alt={LOJA.nome} width={1020} height={354} sizes="130px" />
          <button className="menu__fechar" type="button" aria-label="Fechar o menu" onClick={fecharMenu}><Icone nome="fechar" /></button>
        </div>
        <nav className="menu__links" aria-label="Seções">
          {SECOES.map((s, i) => (
            <a key={s.id} href={`#${s.id}`} onClick={fecharMenu} aria-current={ativa === s.id ? 'location' : undefined} style={{ '--i': i } as CSSProperties}>
              <small>0{i + 1}</small>{s.nome}
            </a>
          ))}
        </nav>
        <div className="menu__rodape">
          <Situacao className="situacao" reserva="Horário" />
          <p>{LOJA.endereco}</p>
          <div className="menu__acoes">
            <a className="botao botao--rosa botao--pequeno" href={linkWhats()} target="_blank" rel="noopener">
              <span className="botao__texto">Pedir no WhatsApp</span><span className="botao__seta"><Icone nome="whats" /></span>
            </a>
            <a className="menu__insta" href={linkInstagram()} target="_blank" rel="noopener"><Icone nome="insta" />@{LOJA.instagram}</a>
          </div>
        </div>
      </dialog>
    </header>
  );
}
