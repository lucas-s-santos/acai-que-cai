import Image from 'next/image';
import { LOJA, linkInstagram, linkWhats, textoEntrega } from '@/lib/loja';
import { Dividido } from './Dividido';
import { ConteudoBotao, Icone } from './Icones';
import { Horario } from './Horario';
import { Situacao } from './Situacao';

// endereço, horário, entrega e pagamentos vêm do lib/loja.ts
export function Onde() {
  const cidade = LOJA.cidade.toUpperCase();
  return (
    <section className="contato secao-sobe" id="onde" data-tema="claro">
      <div className="onde">
        <p className="rotulo">Onde estamos</p>
        <Dividido como="h2" className="titulo-l" data-split partes={['Passa aqui ou pede em casa.']} />
        <ul className="onde__lista">
          <li><Icone nome="pin" /><div><strong>{LOJA.endereco}</strong><a href={LOJA.mapa} target="_blank" rel="noopener">Abrir no mapa</a></div></li>
          <li><Icone nome="moto" /><div><strong>{textoEntrega()}</strong><span>Ou retira no balcão, sem taxa</span></div></li>
          <li><Icone nome="cartao" /><div><strong>{LOJA.pagamentos.join(' · ')}</strong><span>Paga na entrega ou na retirada</span></div></li>
          <li><Icone nome="relogio" /><div><strong>Horário</strong><Horario /></div></li>
        </ul>
        <div className="onde__acoes">
          <a className="botao botao--roxo" href="#monte"><ConteudoBotao texto="Montar meu açaí" /></a>
          <a className="link-simples" href={linkWhats()} target="_blank" rel="noopener">Tirar dúvida no WhatsApp</a>
        </div>
      </div>

      <aside className="contato__lado" aria-label="Contato direto">
        <div className="selo-giro selo-giro--rosa contato__selo" aria-hidden="true">
          <svg className="selo-giro__anel" viewBox="0 0 200 200" data-gira="18">
            <defs><path id="circulo-delivery" d="M100 100m-76 0a76 76 0 1 1 152 0a76 76 0 1 1-152 0" /></defs>
            <text><textPath href="#circulo-delivery" textLength="474" lengthAdjust="spacing">{`DELIVERY · AÇAÍ · ${cidade} · DELIVERY · AÇAÍ · ${cidade} ·`}</textPath></text>
          </svg>
          <Image className="selo-giro__mascote" src="/midia/marca/nuvinha.svg" alt="" width={520} height={494} />
        </div>
        <Image
          className="contato__mascote" src="/midia/nuvinha-pote.webp" width={1100} height={1320} sizes="(max-width: 900px) 86vw, 470px" data-revela
          alt="A Nuvinha, mascote da Céu Roxo, uma nuvem sorridente chovendo açaí num pote"
        />
        <div className="cartao-contato">
          <p className="rotulo rotulo--claro">Fala com a gente</p>
          <p className="cartao-contato__nome"><Situacao className="" reserva={LOJA.nome} /></p>
          <ul className="cartao-contato__lista">
            <li><a href={linkWhats()} target="_blank" rel="noopener"><Icone nome="whats" />WhatsApp</a></li>
            <li><a href={linkInstagram()} target="_blank" rel="noopener"><Icone nome="insta" />@{LOJA.instagram}</a></li>
            <li><span><Icone nome="pin" /><span>{LOJA.endereco}</span></span></li>
          </ul>
        </div>
      </aside>
    </section>
  );
}
