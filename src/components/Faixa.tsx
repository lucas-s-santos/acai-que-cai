import { Fragment } from 'react';
import { Icone } from './Icones';

const PALAVRAS = ['Açaí puro', 'Cupuaçu', 'Granola', 'Leite Ninho', 'Nutella', 'Morango', 'Delivery'];

// Faixa corrida entre o montador e os combos (duas voltas iguais: a coreografia anda -50% em loop)
export function Faixa() {
  return (
    <div className="faixa" aria-hidden="true">
      <div className="faixa__trilho" data-faixa>
        {[0, 1].map((volta) => PALAVRAS.map((p) => (
          <Fragment key={`${volta}-${p}`}><span>{p}</span><Icone nome="gota" /></Fragment>
        )))}
      </div>
    </div>
  );
}
