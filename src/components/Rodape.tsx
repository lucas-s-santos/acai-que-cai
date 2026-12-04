import Image from 'next/image';
import { LOJA, linkInstagram, linkWhats } from '@/lib/loja';
import { Icone } from './Icones';

export function Rodape() {
  return (
    <footer className="rodape secao-sobe">
      <div className="rodape__grade">
        <div className="rodape__marca">
          <Image src="/midia/marca/logo-nuvem.png" alt={LOJA.nome} width={1020} height={354} sizes="230px" />
          <p>Açaí que cai do céu.<br />Batido na hora, montado do seu jeito.</p>
        </div>
        <nav className="rodape__nav" aria-label="Rodapé">
          <p className="rodape__titulo">Explore</p>
          <a href="#monte">Monte o seu</a>
          <a href="#queridinhos">Queridinhos</a>
          <a href="#jeito">Do jeito certo</a>
          <a href="#onde">Onde estamos</a>
        </nav>
        <div className="rodape__contato">
          <p className="rodape__titulo">Contato</p>
          <a href={linkWhats()} target="_blank" rel="noopener">WhatsApp</a>
          <p>{LOJA.endereco}</p>
        </div>
        <div className="rodape__social">
          <p className="rodape__titulo">Siga</p>
          <a href={linkInstagram()} target="_blank" rel="noopener"><Icone nome="insta" />Instagram</a>
        </div>
      </div>
      <div className="rodape__gigante" aria-hidden="true">
        <Image src="/midia/marca/logo-nuvem.png" alt="" width={1020} height={354} sizes="100vw" />
      </div>
      <div className="rodape__base">
        <p>© 2026 {LOJA.nome} · Marca fictícia, projeto de portfólio</p>
        <a className="rodape__credito" href="https://github.com/lucas-s-santos" target="_blank" rel="noopener">Desenvolvido por <strong>Lucas Silva</strong></a>
        <a href="#topo">Voltar ao topo ↑</a>
      </div>
    </footer>
  );
}
