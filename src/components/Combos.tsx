'use client';

import { useEffect, useRef } from 'react';
import { LOJA, brl, corDoItem, itemPorId, precoDe, resumo, tamanhoPorId, type Combo } from '@/lib/loja';
import { rolarAte } from '@/lib/rolagem';
import { Dividido } from './Dividido';
import { ConteudoBotao } from './Icones';
import { usePedido } from './Pedido';

// a foto do combo é o próprio copo desenhado (o mesmo do montador), feita quando o cartão chega perto da tela
function FotoCopo({ combo }: { combo: Combo }) {
  const lugar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = lugar.current;
    if (!el) return;
    let cancelado = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      try {
        const { fotoDoCopo } = await import('@/lib/copo/copo');
        const c = await fotoDoCopo(tamanhoPorId(combo.tamanho), combo.camadas, 520, 520, { caixa: { x: 70, y: 36, w: 380, h: 460 } });
        if (cancelado) return;
        c.setAttribute('aria-hidden', 'true');
        el.replaceChildren(c);
        el.classList.add('combo__copo--pronto');
      } catch (erro) {
        console.warn('[combos] sem foto:', erro);
      }
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => { cancelado = true; io.disconnect(); };
  }, [combo]);
  return <div className="combo__copo" ref={lugar} />;
}

export function Combos() {
  const { adicionar, avisar, abrirNoMontador } = usePedido();
  return (
    <section className="queridinhos" id="queridinhos">
      <div className="queridinhos__topo">
        <div>
          <p className="rotulo rotulo--claro">Os queridinhos</p>
          <Dividido como="h2" className="titulo-xl titulo-xl--rosa" data-split partes={['Já montados, só pedir']} />
        </div>
        <p className="lead" data-revela>As combinações que mais saem da casa. Pede do jeito que tá ou abre no montador e troca o que quiser.</p>
      </div>
      <ul className="combos">
        {LOJA.combos.map((c) => {
          const estado = { tamanho: c.tamanho, camadas: c.camadas };
          const destaques = [...new Set(c.camadas)].map(itemPorId).filter((i) => i && i.visual !== 'acai');
          return (
            <li className="combo" key={c.id} data-combo={c.id}>
              <figure className="combo__foto" role="img" aria-label={`${c.nome}: ${resumo(estado)}`}>
                <FotoCopo combo={c} />
              </figure>
              <div className="combo__corpo">
                <p className="combo__tamanho">{tamanhoPorId(c.tamanho).nome} · {c.camadas.length} camadas</p>
                <h3>{c.nome}</h3>
                <p>{c.descricao}</p>
                <ul className="combo__itens">
                  {destaques.map((item) => <li key={item!.id}><i style={{ background: corDoItem(item!) }} />{item!.nome}</li>)}
                </ul>
                <div className="combo__acoes">
                  <strong>{brl(precoDe(estado).total)}</strong>
                  <button
                    className="botao botao--rosa botao--pequeno" type="button" data-combo-pedir
                    onClick={() => { adicionar(estado, c.nome); avisar(`${c.nome} na sacola`); }}
                  >
                    <ConteudoBotao texto="Quero esse" icone="pote" />
                  </button>
                  <button
                    className="link-simples" type="button" data-combo-editar
                    onClick={() => { rolarAte(document.getElementById('monte')); abrirNoMontador(c); }}
                  >
                    Montar no copo e mudar alguma coisa
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
