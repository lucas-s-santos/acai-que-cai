import Image from 'next/image';
import { Dividido } from './Dividido';
import { ConteudoBotao, Icone } from './Icones';

// 4 telas. Com JS, viram camadas sobrepostas num palco preso (sticky) e o scroll coreografa a troca em
// sincronia com o pote 3D (lib/coreografia.ts + lib/3d/pote.js). Sem JS, são 4 telas normais.
export function Hero() {
  return (
    <section className="hero" id="topo" aria-label="Açaí que cai do céu" data-anima>
      <div className="hero__palco">
        <div className="hero__fundo" aria-hidden="true">
          <div className="hero__estrelas" />
          <div className="hero__brilho" />
          <div className="hero__nuvens" />
          <div className="hero__nuvens-altas" />
          <div className="hero__vinheta" />
        </div>

        {/* Reserva quando não tem WebGL / o pote não carrega: render do pote no lugar do 3D */}
        <figure className="pote-reserva">
          <Image src="/midia/pote-fechado.png" alt="Pote de açaí Céu Roxo" width={836} height={784} sizes="(max-width: 900px) 50vh, 34vw" />
        </figure>

        {/* Tela 1 */}
        <div className="tela tela--1">
          <div className="tela__conteudo">
            {/* caixa só pra saída da tela 1 (rolagem): a legenda em si é da entrada. Duas animações no
                mesmo elemento brigavam e a legenda sumia de vez ao voltar pro topo */}
            <div className="hero__legenda-caixa">
              <p className="hero__legenda" data-intro>Açaí puro do Pará <span className="ponto" aria-hidden="true" /> Delivery em Belém</p>
            </div>
            <h1 className="hero__titulo">
              <Dividido className="hero__grande" data-split="letras" letras partes={['Açaí que cai']} />
              <span className="hero__rota">
                <span className="rota__ponta" data-intro>direto</span>
                <span className="rota__linha" aria-hidden="true" />
                <span className="rota__ponta" data-intro>do céu</span>
              </span>
            </h1>
            <div className="hero__rodape">
              <div className="hero__chamada" data-intro>
                <p>Polpa grossa do Pará, batida na hora e montada camada por camada, do seu jeito. Você empilha, a gente leva gelado até você.</p>
                <a className="botao botao--rosa" href="#monte"><ConteudoBotao texto="Montar meu açaí" /></a>
              </div>
              <p className="hero__rolar" data-intro aria-hidden="true"><span>Role</span><span className="hero__rolar-linha" /></p>
            </div>
          </div>
        </div>

        {/* Tela 2: pote à direita, texto à esquerda */}
        <div className="tela tela--2">
          <div className="tela__conteudo tela__lado">
            <p className="rotulo rotulo--claro">01 — Origem</p>
            <Dividido como="h2" className="titulo-tela" data-acende mascarar={false} partes={['Nasce a 20 metros.']} />
            <Dividido
              como="p" className="hero__manifesto" data-acende mascarar={false}
              partes={['No Pará, o açaí mora no topo de palmeiras altíssimas. O peconheiro sobe, escolhe o cacho e desce com ele nos braços. Pra gente, é açaí que cai do céu.']}
            />
          </div>
        </div>

        {/* Tela 3: pote no centro, título texturizado em cima, 3 ícones embaixo */}
        <div className="tela tela--3">
          <div className="tela__conteudo">
            <p className="rotulo rotulo--claro tela3__rotulo">02 — Na hora</p>
            <Dividido como="h2" className="titulo-tela titulo-textura" data-split="letras" letras partes={['Batido no ponto.']} />
            <p className="tela3__texto">Polpa pura, sem xarope, batida na hora em que você pede. Grosso e roxo, do jeito que Belém toma.</p>
            <ul className="icones-circulo">
              <li className="icone-circulo"><span className="icone-circulo__disco"><Icone nome="folha" /></span><span><strong>Polpa pura</strong>Sem xarope nem corante</span></li>
              <li className="icone-circulo"><span className="icone-circulo__disco"><Icone nome="floco" /></span><span><strong>−18&nbsp;°C</strong>Até a hora de bater</span></li>
              <li className="icone-circulo"><span className="icone-circulo__disco"><Icone nome="moto" /></span><span><strong>Chega gelado</strong>Em 30 a 45 min</span></li>
            </ul>
          </div>
        </div>

        {/* Tela 4: fica presa enquanto o açaí escorre do pote (e cai no copo do montador, logo abaixo) */}
        <div className="tela tela--4">
          <div className="tela__conteudo tela__lado">
            <p className="rotulo rotulo--claro">03 — A queda</p>
            <Dividido
              como="h2" className="titulo-tela titulo-tela--menor" data-split
              partes={['Agora é com você. ', { texto: 'Monta o seu.', className: 'destaque-palmeira' }]}
            />
            <p className="tela4__texto">Açaí, leite condensado, açaí de novo, Ninho, fruta por cima: cada camada cai do céu direto no copo, na ordem que você quiser. Ficou do seu jeito, é só pedir.</p>
            <a className="botao botao--nuvem" href="#monte"><ConteudoBotao texto="Começar" /></a>
          </div>
        </div>
      </div>
    </section>
  );
}
