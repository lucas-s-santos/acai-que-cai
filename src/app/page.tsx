import { Cabecalho } from '@/components/Cabecalho';
import { Combos } from '@/components/Combos';
import { Coreografia } from '@/components/Coreografia';
import { Faixa } from '@/components/Faixa';
import { Flutuantes } from '@/components/Flutuantes';
import { Hero } from '@/components/Hero';
import { SpriteIcones } from '@/components/Icones';
import { Montador } from '@/components/Montador';
import { Onde } from '@/components/Onde';
import { ProvedorPedido } from '@/components/Pedido';
import { Qualidade } from '@/components/Qualidade';
import { Rodape } from '@/components/Rodape';
import { AvisoSacola, Sacola } from '@/components/Sacola';

export default function Pagina() {
  return (
    <ProvedorPedido>
      <SpriteIcones />
      <a className="pular" href="#monte">Pular para o montador</a>
      <Cabecalho />
      <Flutuantes />
      <main>
        <Hero />
        <Montador />
        <Faixa />
        <Combos />
        <Qualidade />
        <Onde />
      </main>
      <Coreografia />
      <Sacola />
      <AvisoSacola />
      <Rodape />
    </ProvedorPedido>
  );
}
