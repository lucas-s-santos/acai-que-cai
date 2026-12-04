'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LOJA, brl, listrasDoCopo, nomesDasCamadas, precoDe, resumo } from '@/lib/loja';
import { rolagem } from '@/lib/rolagem';
import { ConteudoBotao, Icone } from './Icones';
import { usePedido } from './Pedido';

// A sacola: lista, entrega ou retirada, pagamento e o pedido pronto numa mensagem de WhatsApp
export function Sacola() {
  const { itens, mudarQtd, sacolaAberta, fecharSacola } = usePedido();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [modo, setModo] = useState<'entrega' | 'retirada'>('entrega');
  const [pagamento, setPagamento] = useState(LOJA.pagamentos[0]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (sacolaAberta && !d.open) { d.showModal(); rolagem()?.stop(); }
    if (!sacolaAberta && d.open) d.close();
  }, [sacolaAberta]);

  const entrega = modo === 'entrega';
  const subtotal = itens.reduce((s, i) => s + precoDe(i.estado).total * i.qtd, 0);
  const taxa = !entrega ? 0 : LOJA.entrega.gratisAcima && subtotal >= LOJA.entrega.gratisAcima ? 0 : LOJA.entrega.taxa;
  const faltaGratis = entrega && LOJA.entrega.gratisAcima && subtotal < LOJA.entrega.gratisAcima ? LOJA.entrega.gratisAcima - subtotal : 0;

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!itens.length || !form.reportValidity()) return;
    const f = new FormData(form);
    const campo = (nome: string) => String(f.get(nome) ?? '').trim();
    const linhas = [`Olá, ${LOJA.nome}! Quero fazer um pedido:`, ''];
    itens.forEach((i) => {
      const p = precoDe(i.estado);
      linhas.push(`*${i.qtd}× ${i.nome ? `${i.nome} · ` : ''}${p.tamanho.nome}* (${brl(p.total * i.qtd)})`);
      // a loja monta de baixo pra cima, na ordem que o cliente escolheu
      linhas.push('   Camadas, de baixo pra cima:');
      nomesDasCamadas(i.estado).forEach((n, k) => linhas.push(`   ${k + 1}. ${n}`));
    });
    linhas.push('', `*Subtotal:* ${brl(subtotal)}`);
    if (entrega) linhas.push(`*Entrega:* ${taxa ? brl(taxa) : 'grátis'}`, `*Endereço:* ${campo('endereco')}`);
    else linhas.push('*Retirada na loja*');
    const troco = pagamento === 'Dinheiro' && campo('troco') ? ` (troco pra ${campo('troco')})` : '';
    linhas.push(`*Total:* ${brl(subtotal + taxa)}`, `*Pagamento:* ${pagamento}${troco}`);
    linhas.push(`*Nome:* ${campo('nome')}`);
    if (campo('obs')) linhas.push(`*Obs.:* ${campo('obs')}`);
    const url = `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(linhas.join('\n'))}`;
    // navegador de dentro do Instagram costuma ignorar o window.open: aí vai na mesma aba
    const aba = window.open(url, '_blank');
    if (aba) aba.opener = null; else window.location.assign(url);
  }

  return (
    <dialog
      className="sacola" ref={dialogo} aria-labelledby="sacola-titulo" data-lenis-prevent data-sacola
      onClose={() => { fecharSacola(); rolagem()?.start(); }}
      onClick={(e) => { if (e.target === e.currentTarget) fecharSacola(); }}
    >
      <div className="sacola__cabeca">
        <h2 id="sacola-titulo">Sua sacola</h2>
        <button className="sacola__fechar" type="button" aria-label="Fechar a sacola" onClick={fecharSacola}><Icone nome="fechar" /></button>
      </div>
      <ul className="sacola__lista">
        {itens.length ? itens.map((i) => {
          const p = precoDe(i.estado);
          return (
            <li className="sacola__item" key={i.id}>
              <i className="sacola__copinho" style={{ backgroundImage: listrasDoCopo(i.estado) }} aria-hidden="true" />
              <div><strong>{i.nome || p.tamanho.nome}</strong><span>{p.tamanho.nome}</span><span>{resumo(i.estado)}</span></div>
              <div className="sacola__qtd">
                <button type="button" aria-label="Tirar um" onClick={() => mudarQtd(i.id, -1)}>−</button>
                <b>{i.qtd}</b>
                <button type="button" aria-label="Mais um" onClick={() => mudarQtd(i.id, 1)}>+</button>
              </div>
              <span className="sacola__preco">{brl(p.total * i.qtd)}</span>
            </li>
          );
        }) : <li className="sacola__vazia">Sua sacola está vazia. Monta um açaí aí em cima ou escolhe um dos queridinhos.</li>}
      </ul>
      <form className="sacola__form" onSubmit={enviar}>
        <fieldset className="campo opcoes">
          <legend>Como você quer receber?</legend>
          <label className="opcao"><input type="radio" name="modo" value="entrega" checked={entrega} onChange={() => setModo('entrega')} /><span>Entrega · <i>{LOJA.entrega.tempo}</i></span></label>
          <label className="opcao"><input type="radio" name="modo" value="retirada" checked={!entrega} onChange={() => setModo('retirada')} /><span>Retiro na loja</span></label>
        </fieldset>
        <div className="campo">
          <label htmlFor="s-nome">Seu nome</label>
          <input id="s-nome" name="nome" type="text" required autoComplete="name" placeholder="Pra gente chamar quando sair" />
        </div>
        <div className="campo" hidden={!entrega}>
          <label htmlFor="s-endereco">Endereço de entrega</label>
          <textarea id="s-endereco" name="endereco" rows={2} placeholder="Rua, número, bairro e um ponto de referência" />
        </div>
        <div className="campo">
          <label htmlFor="s-pagamento">Pagamento</label>
          <select id="s-pagamento" name="pagamento" value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            {LOJA.pagamentos.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
        <div className="campo" hidden={pagamento !== 'Dinheiro'}>
          <label htmlFor="s-troco">Troco pra quanto?</label>
          <input id="s-troco" name="troco" type="text" inputMode="decimal" placeholder="Ex.: R$ 50" />
        </div>
        <div className="campo">
          <label htmlFor="s-obs">Observação</label>
          <input id="s-obs" name="obs" type="text" placeholder="Sem colher, mais gelado, toca o interfone…" />
        </div>
        <dl className="sacola__contas">
          <div><dt>Subtotal</dt><dd>{brl(subtotal)}</dd></div>
          <div><dt>Entrega</dt><dd>{entrega ? (taxa ? brl(taxa) : 'Grátis') : 'Retirada'}</dd></div>
          <div className="sacola__total"><dt>Total</dt><dd>{brl(subtotal + taxa)}</dd></div>
        </dl>
        <p className="sacola__gratis">{faltaGratis ? `Faltam ${brl(faltaGratis)} pra entrega grátis` : ''}</p>
        <button className="botao botao--roxo sacola__enviar" type="submit" disabled={!itens.length}><ConteudoBotao texto="Enviar pedido no WhatsApp" icone="whats" /></button>
        <p className="sacola__nota">Abre o WhatsApp com o pedido escrito. É só apertar enviar.</p>
      </form>
    </dialog>
  );
}

// Aviso rápido ("na sacola"), sobe de baixo
export function AvisoSacola() {
  const { aviso, abrirSacola } = usePedido();
  return (
    <div className={`aviso-sacola${aviso.ver ? ' aviso-sacola--ver' : ''}`} role="status">
      <span>{aviso.texto}</span>
      <button type="button" onClick={abrirSacola} tabIndex={aviso.ver ? 0 : -1}>Ver sacola</button>
    </div>
  );
}
