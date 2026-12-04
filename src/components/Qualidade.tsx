import Image from 'next/image';
import { Dividido } from './Dividido';
import { Icone } from './Icones';

export function Qualidade() {
  return (
    <section className="qualidade secao-sobe" id="jeito">
      <div className="qualidade__topo">
        <div className="qualidade__titulo">
          <p className="rotulo rotulo--claro">Do jeito certo</p>
          <Dividido
            como="h2" className="titulo-xl" data-split
            partes={['Açaí de verdade. ', { texto: 'Sem enrolação.', className: 'destaque-rosa' }]}
          />
          <p className="lead" data-revela>A polpa vem do Pará, chega congelada e só é batida quando o seu pedido entra. Nada de açaí aguado esperando no balcão.</p>
        </div>
        <div className="qualidade__selos" data-anima>
          <Image className="selo selo--colheita" src="/midia/marca/selo-colheita.png" alt="Selo Colhido no dia" width={450} height={610} sizes="200px" data-gira="balanca" />
          <Image className="selo selo--puro" src="/midia/marca/selo-puro.png" alt="Selo 100% polpa de açaí, sem xarope e sem conservante" width={600} height={600} sizes="300px" data-gira="40" />
        </div>
      </div>

      <ol className="pilares">
        <li className="pilar" data-revela>
          <span className="pilar__icone"><Icone nome="folha" /></span>
          <h3>Polpa pura do Pará</h3>
          <p>Sem xarope de guaraná, sem corante, sem água a mais. Só a fruta, grossa do jeito que tem que ser.</p>
        </li>
        <li className="pilar" data-revela>
          <span className="pilar__icone"><Icone nome="termometro" /></span>
          <h3>Frio a −18&nbsp;°C</h3>
          <p>A polpa fica congelada até a hora de bater. Por isso a cor e o sabor chegam intactos no seu copo.</p>
        </li>
        <li className="pilar" data-revela>
          <span className="pilar__icone"><Icone nome="moto" /></span>
          <h3>Chega gelado</h3>
          <p>Embalagem térmica e entrega rápida, pra ele não virar suco no caminho.</p>
        </li>
      </ol>
    </section>
  );
}
