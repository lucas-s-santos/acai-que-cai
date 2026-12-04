'use client';

import { linkWhats } from '@/lib/loja';
import { Icone } from './Icones';
import { usePedido } from './Pedido';

// Botões flutuantes: sempre à mão, com texto (não só ícone)
export function Flutuantes() {
  const { quantidade, abrirSacola } = usePedido();
  return (
    <div className="flutuantes">
      <a className="flutuante flutuante--whats" href={linkWhats()} target="_blank" rel="noopener">
        <Icone nome="whats" /><span>WhatsApp</span>
      </a>
      <a className="flutuante flutuante--pedido" href="#sacola" data-abrir-sacola onClick={(e) => { e.preventDefault(); abrirSacola(); }}>
        <Icone nome="pote" /><span>Sacola</span><b className="contador" hidden={quantidade === 0}>{quantidade}</b>
      </a>
    </div>
  );
}
