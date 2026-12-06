/* =========================================================================
   Céu Roxo · coreografia
   Lenis (rolagem suave) + GSAP/ScrollTrigger + interações da página
   + orquestra o pote 3D (lib/3d/pote.js, carregado sob demanda).
   O montador, os combos e a sacola são componentes React (components/).

   Princípios:
   - O HTML já vem completo e visível. Todo estado escondido nasce aqui.
     Se algo quebrar, a gente desfaz e a página fica como está.
   - Entrada usa sempre expo.out; o que é preso à rolagem usa ease 'none'.
   - fromTo + immediateRender:false onde o mesmo elemento entra e sai,
     pra rolar de volta não "gravar" um valor do meio (armadilha conhecida).
   - Tudo que é criado aqui é desfeito pela função que iniciarCoreografia() devolve
     (o React chama ela ao desmontar; no modo dev ele monta duas vezes).
   ========================================================================= */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { usarRolagem } from './rolagem';

interface Pote {
  progresso(p: number): void;
  saida?(p: number): void;
  pausar?(sim: boolean): void;
  ponteiro?(x: number, y: number): void;
  destruir?(): void;
}
interface Hero { el: HTMLElement; aoRolar(lenis: Lenis): void; entrada(): void }
declare global {
  interface Window {
    __siteRodou?: boolean;
    __videoPronto?: boolean;
    __videoFim?: boolean;
    __gravar?: () => void;
    __ceuroxo?: unknown;
  }
}

const raiz = () => document.documentElement;
const params = () => new URLSearchParams(window.location.search);

// pedaços já quebrados no servidor pelo <Dividido> (palavras e letras)
const pedacos = (el: Element | null) => ({
  palavras: el ? [...el.querySelectorAll<HTMLElement>('.palavra')] : [],
  letras: el ? [...el.querySelectorAll<HTMLElement>('.letra')] : [],
});

// Textura dentro da letra: cada letra recebe o fundo deslocado pra estampa parecer contínua
function alinharTextura(titulo: HTMLElement) {
  titulo.querySelectorAll<HTMLElement>('.letra').forEach((letra) => {
    // offsetLeft/Top ignoram transform: mede a posição de descanso, não a do meio da animação
    let x = 0;
    let y = 0;
    let no: HTMLElement | null = letra;
    while (no && no !== titulo.offsetParent) {
      x += no.offsetLeft;
      y += no.offsetTop;
      no = no.offsetParent as HTMLElement | null;
    }
    letra.style.backgroundPosition = `${-(x - titulo.offsetLeft)}px ${-(y - titulo.offsetTop)}px`;
  });
}

export function iniciarCoreografia(): () => void {
  const html = raiz();
  // avisa a rede de segurança do <head> que a coreografia chegou (senão ela desliga tudo em 8 s)
  window.__siteRodou = true;
  const movimentoReduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const limpezas: (() => void)[] = [];
  const ouvir = (alvo: Window | Document | HTMLElement, tipo: string, fn: EventListener, opcoes?: AddEventListenerOptions) => {
    alvo.addEventListener(tipo, fn, opcoes);
    limpezas.push(() => alvo.removeEventListener(tipo, fn, opcoes));
  };
  const estadoPote: { pote: Pote | null; gatilhoHero: ScrollTrigger | null; desistiu: boolean } = { pote: null, gatilhoHero: null, desistiu: false };
  let lenis: Lenis | null = null;

  gsap.registerPlugin(ScrollTrigger);
  gsap.defaults({ ease: 'expo.out', duration: 1.3 });
  const ctx = gsap.context(() => {});

  /* -------------------------------------------------------------------------
     Rolagem suave
     ------------------------------------------------------------------------- */
  function iniciarLenis() {
    const l = new Lenis({ duration: 1.15, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
    // O relógio do GSAP move o Lenis: um loop só, sem briga de frame
    const passo = (tempo: number) => l.raf(tempo * 1000);
    gsap.ticker.add(passo);
    limpezas.push(() => { gsap.ticker.remove(passo); l.destroy(); });
    return l;
  }

  function iniciarAncoras() {
    const cabecalho = document.querySelector<HTMLElement>('[data-cabecalho]');
    ouvir(document, 'click', (evento) => {
      const link = (evento.target as Element).closest?.('a[href^="#"]');
      if (!link) return;
      const id = link.getAttribute('href')!;
      if (id.length < 2) return; // "#" sozinho quebraria o getElementById
      const alvo = document.getElementById(id.slice(1));
      if (!alvo) return;
      // botões que abrem a sacola cuidam do próprio clique
      if (link.hasAttribute('data-abrir-sacola')) return;
      evento.preventDefault();
      // Seção inteira encosta no topo (o cabeçalho some ao descer, e as seções já têm respiro em cima).
      // Qualquer outro alvo desconta a altura do cabeçalho: o lenis ignora scroll-margin-top.
      const offset = alvo.matches('section, footer') ? 0 : -(cabecalho?.offsetHeight ?? 0);
      if (lenis) lenis.scrollTo(alvo, { offset, duration: 1.6 });
      else alvo.scrollIntoView({ behavior: 'smooth' });
      // Leva o foco junto, pra quem navega por teclado continuar dali
      if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
      alvo.focus({ preventScroll: true });
      history.replaceState(null, '', id);
    });
  }

  /* -------------------------------------------------------------------------
     Cabeçalho: some ao descer, volta ao subir
     ------------------------------------------------------------------------- */
  function iniciarCabecalho() {
    const cabecalho = document.querySelector<HTMLElement>('[data-cabecalho]');
    if (!cabecalho) return;
    if (!movimentoReduzido) {
      ScrollTrigger.create({
        start: 0,
        end: 'max',
        onUpdate: (self) => {
          const descendo = self.direction === 1 && self.scroll() > 160;
          cabecalho.classList.toggle('cabecalho--escondido', descendo);
        },
      });
      // Quem navega por teclado nunca fica com o menu escondido
      ouvir(cabecalho, 'focusin', () => cabecalho.classList.remove('cabecalho--escondido'));
    }
    limpezas.push(() => cabecalho.classList.remove('cabecalho--escondido'));
  }

  /* -------------------------------------------------------------------------
     Botões flutuantes (WhatsApp / Sacola)
     ------------------------------------------------------------------------- */
  function iniciarFlutuantes() {
    const flutuantes = document.querySelector<HTMLElement>('.flutuantes');
    if (!flutuantes) return;
    // Do "onde estamos" pra baixo eles saem: ali já tem os botões, e no rodapé eles cobriam o logo
    ScrollTrigger.create({
      trigger: '#onde',
      start: 'top 85%',
      onEnter: () => flutuantes.classList.add('flutuantes--fora'),
      onLeaveBack: () => flutuantes.classList.remove('flutuantes--fora'),
    });
    // No montador eles saem: a barra de baixo já tem o "Pôr na sacola"
    ScrollTrigger.create({
      trigger: '#monte',
      start: 'top 70%',
      end: 'bottom 60%',
      onToggle: (self) => flutuantes.classList.toggle('flutuantes--licenca', self.isActive),
    });
    // Sobre seção clara a "Sacola" inverte (rosa sobre rosa sumia). A linha de referência é a altura dos botões
    const ativas = new Set<Element>();
    document.querySelectorAll('[data-tema="claro"]').forEach((secao) => {
      ScrollTrigger.create({
        trigger: secao,
        start: 'top bottom-=62px',
        end: 'bottom bottom-=62px',
        onToggle: (self) => {
          if (self.isActive) ativas.add(secao);
          else ativas.delete(secao);
          flutuantes.classList.toggle('flutuantes--claro', ativas.size > 0);
        },
      });
    });
    limpezas.push(() => flutuantes.classList.remove('flutuantes--fora', 'flutuantes--licenca', 'flutuantes--claro'));
  }

  /* -------------------------------------------------------------------------
     HERO: 4 telas em camadas, coreografadas pelo progresso p (0..1) do hero.
     O caminho na tela segue o do pote (ROTEIRO do pote.js):
       p 0–.15 centro · .25–.42 direita (x +.45) · .50–.665 centro · .77–1 direita (x +.40)
     ------------------------------------------------------------------------- */
  function iniciarHero(): Hero | null {
    const hero = document.querySelector<HTMLElement>('.hero');
    if (!hero) return null;
    const q = (s: string) => hero.querySelector<HTMLElement>(s);
    const qa = (s: string) => [...hero.querySelectorAll<HTMLElement>(s)];
    const vh = () => window.innerHeight;
    const vw = () => window.innerWidth;

    const tela1 = q('.tela--1 .tela__conteudo');
    const tela2 = q('.tela--2');
    const tela3 = q('.tela--3');
    const tela4 = q('.tela--4');

    // ---- Entrada da primeira tela (toca uma vez, ao abrir) ----
    // A entrada mexe nas LETRAS e na legenda; a saída presa à rolagem mexe nas PALAVRAS e na caixa da
    // legenda. Nunca o mesmo elemento nas duas: a saída grava o valor que encontra na 1ª vez que roda.
    const grande = q('.hero__grande');
    const { palavras: palavrasH1, letras: letrasH1 } = pedacos(grande);
    const intro = gsap.timeline({ delay: 0.15, paused: true, defaults: { ease: 'expo.out', duration: 1.6 } });
    intro
      .fromTo(letrasH1, { yPercent: 118 }, { yPercent: 0, stagger: 0.032 }, 0)
      .fromTo(q('.hero__legenda'), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0 }, 0.25)
      .fromTo(q('.rota__linha'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 2.2 }, 0.55)
      .fromTo(qa('.rota__ponta'), { autoAlpha: 0, y: 34 }, { autoAlpha: 1, y: 0, stagger: 0.12 }, 0.5)
      .fromTo(qa('.hero__chamada, .hero__rolar'), { autoAlpha: 0, y: 34 }, { autoAlpha: 1, y: 0, stagger: 0.12 }, 0.85);
    // Só anima se a tela 1 ainda não apareceu (o <head> segura ela por no máx. 1,8 s) e a página abriu no
    // topo. Chegou tarde, recarregou no meio ou veio por link com #: fica parada, inteira.
    const animarEntrada = html.classList.contains('intro-espera') && window.scrollY < 2 && !window.location.hash;
    html.classList.remove('intro-espera'); // daqui em diante quem esconde é o GSAP (estado inicial do fromTo)
    // Modo vídeo: a entrada fica guardada até a tomada começar (ver iniciarModoVideo)
    const entrada = () => { intro.play(0); };
    if (params().has('video')) {
      // nada: quem chama entrada() é o modo vídeo
    } else if (animarEntrada) {
      // Espera a fonte do título (em 4G ela chegava no meio da entrada e o título "pulava" de largura).
      // O teto de 1,8 s conta da abertura da página, pra não somar com o tempo que o JS levou pra chegar.
      const familia = grande ? getComputedStyle(grande).fontFamily : 'serif';
      const fonteTitulo = document.fonts?.load ? document.fonts.load(`800 100px ${familia}`) : Promise.resolve();
      const teto = new Promise((pronto) => setTimeout(pronto, Math.max(0, 1800 - performance.now())));
      Promise.race([fonteTitulo, teto])
        .catch(() => {})
        .then(() => { if (intro.progress() < 1) intro.play(); });
    } else {
      intro.progress(1);
    }
    // Pulo pra longe (menu, link) com a entrada no meio: ela termina na hora
    const terminarIntro = () => { if (intro.progress() < 1) intro.progress(1); };

    // ---- Linha do tempo presa à rolagem do hero ----
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: hero,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          // reserva pra rolagem sem o Lenis (barra de rolagem, teclado): já passou do começo da saída
          if (self.progress > 0.06) terminarIntro();
          estadoPote.pote?.progresso(self.progress);
        },
      },
    });
    tl.set({}, {}, 1); // duração exata 1: posição na linha do tempo = p
    estadoPote.gatilhoHero = tl.scrollTrigger ?? null;
    // Com o Lenis: olha pro DESTINO da rolagem (não pra posição atual), então um clique no menu termina a
    // entrada antes do primeiro quadro da viagem
    const aoRolar = (l: Lenis) => {
      const st = tl.scrollTrigger!;
      if (l.targetScroll > st.start + 0.06 * (st.end - st.start)) terminarIntro();
    };

    // Quem segue o pote: a foto reserva (sem WebGL) e o brilho lilás atrás dele.
    // Mesmas chaves do pote.js (x, y normalizados: −1..1, y pra cima), pra tudo andar junto:
    // CAMINHO_X = ROTEIRO.x; CAMINHO_Y = [p, ROTEIRO.y, RETRATO.y]. Mudou lá, muda aqui.
    const seguidores = [q('.pote-reserva'), q('.hero__brilho')].filter(Boolean) as HTMLElement[];
    const CAMINHO_X = [[0, 0], [0.15, 0], [0.25, 0.45], [0.42, 0.45], [0.5, 0], [0.665, 0], [0.77, 0.4], [1, 0.4]];
    const CAMINHO_Y = [[0, -0.13, 0.03], [0.15, -0.13, 0.03], [0.25, -0.02, 0.48], [0.42, -0.02, 0.48],
      [0.5, -0.05, 0.21], [0.665, -0.05, 0.21], [0.77, 0.12, -0.42], [1, 0.12, -0.42]];
    // Celular em pé: o pote não vai pros lados e procura outra altura (pote.js, RETRATO); o brilho vai junto.
    const fatorLado = () => {
      const t = Math.min(1, Math.max(0, (vw() / vh() - 0.7) / 0.25));
      return t * t * (3 - 2 * t);
    };
    const seguir = (chaves: number[][], prop: 'x' | 'y', paraPx: (chave: number[]) => number) => {
      for (let i = 0; i < chaves.length - 1; i++) {
        const de = chaves[i];
        const para = chaves[i + 1];
        // trecho parado é pulado, menos o primeiro: é ele que põe o seguidor no lugar certo antes da 1ª rolagem
        if (i > 0 && de.every((v, j) => j === 0 || v === para[j])) continue;
        tl.fromTo(seguidores, { [prop]: () => paraPx(de) }, {
          [prop]: () => paraPx(para), duration: para[0] - de[0], ease: 'sine.inOut', immediateRender: i === 0,
        }, de[0]);
      }
    };
    seguir(CAMINHO_X, 'x', ([, v]) => (v * fatorLado() * vw()) / 2);
    // o CSS já posiciona os dois no y −0.13 da abertura no desktop; aqui só o deslocamento a partir dele
    seguir(CAMINHO_Y, 'y', ([, deitado, retrato]) => {
      const f = fatorLado();
      return (-(deitado * f + retrato * (1 - f) + 0.13) * vh()) / 2;
    });

    // Céu em camadas, cada uma numa velocidade: estrelas quase paradas (longe), nuvens soltas no meio e
    // as nuvens do horizonte subindo mais rápido (perto). Profundidade sem custo.
    tl.fromTo(q('.hero__estrelas'), { y: 0 }, { y: () => -vh() * 0.06, duration: 1 }, 0);
    tl.fromTo(q('.hero__nuvens-altas'), { y: 0 }, { y: () => -vh() * 0.3, duration: 1 }, 0);
    tl.fromTo(q('.hero__nuvens'), { y: 0 }, { y: () => -vh() * 0.42, duration: 1 }, 0);

    // Tela 1 sai pra cima enquanto o pote começa a ir pra direita. As letras saem pela mesma máscara por
    // onde entraram e o resto some rápido (palavras e caixas, não as letras e a legenda da entrada)
    tl.fromTo(tela1, { y: 0 }, { y: () => -vh() * 0.28, duration: 0.1, immediateRender: false }, 0.06);
    tl.fromTo(palavrasH1, { yPercent: 0 }, { yPercent: -118, duration: 0.06, stagger: 0.012, immediateRender: false }, 0.06);
    tl.fromTo(qa('.hero__legenda-caixa, .hero__rota, .hero__rodape'), { autoAlpha: 1, y: 0 }, {
      autoAlpha: 0, y: -40, duration: 0.025, immediateRender: false,
    }, 0.06);

    // Tela 2 (pote à direita, .25–.42): entra, as palavras acendem uma a uma, sai
    const acesas = qa('.tela--2 [data-acende]').flatMap((el) => pedacos(el).palavras);
    tl.fromTo(tela2, { autoAlpha: 0, y: () => vh() * 0.22 }, { autoAlpha: 1, y: 0, duration: 0.06 }, 0.17);
    tl.fromTo(acesas, { opacity: 0.16 }, {
      opacity: 1, duration: 0.03, stagger: (0.39 - 0.23 - 0.03) / Math.max(1, acesas.length - 1),
    }, 0.23);
    // sai subindo; a opacidade cai bem mais rápido que o movimento (menos quadro meio apagado)
    tl.fromTo(tela2, { y: 0 }, { y: () => -vh() * 0.22, duration: 0.045, immediateRender: false }, 0.405);
    tl.fromTo(tela2, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.02, immediateRender: false }, 0.405);

    // Tela 3 (pote no centro, .50–.665): letras texturizadas sobem, texto aparece, ícones entram girando
    const titulo3 = q('.titulo-textura');
    const letras3 = pedacos(titulo3).letras;
    if (titulo3) alinharTextura(titulo3);
    const itens3 = qa('.icone-circulo');
    const discos3 = qa('.icone-circulo__disco');
    // As letras só sobem depois que o pote termina de passar de ponta-cabeça por cima delas (pote.js, tomba .45–.525)
    tl.fromTo(tela3, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.015 }, 0.48);
    tl.fromTo(letras3, { yPercent: 118 }, { yPercent: 0, duration: 0.035, stagger: 0.0015 }, 0.495);
    tl.fromTo(qa('.tela3__rotulo, .tela3__texto'), { autoAlpha: 0, y: 36 }, { autoAlpha: 1, y: 0, duration: 0.04, stagger: 0.012 }, 0.49);
    tl.fromTo(itens3, { x: -250, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.05, stagger: 0.012 }, 0.5);
    tl.fromTo(discos3, { rotation: 50 }, { rotation: 0, duration: 0.05, stagger: 0.012 }, 0.5);
    // Sai ANTES da tampa saltar (pote.js: TAMPA_INI .595): o palco fica limpo pra ela
    tl.fromTo(letras3, { yPercent: 0 }, { yPercent: -118, duration: 0.024, stagger: 0.001, immediateRender: false }, 0.585);
    tl.fromTo(qa('.tela3__rotulo, .tela3__texto, .icone-circulo'), { autoAlpha: 1 }, {
      autoAlpha: 0, duration: 0.018, immediateRender: false,
    }, 0.585);
    tl.fromTo(tela3, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.01, immediateRender: false }, 0.65);

    // Tela 4 (pote à direita derramando, .77–1): fica presa até o fim do hero
    const palavras4 = pedacos(q('.tela--4 [data-split]')).palavras;
    tl.fromTo(tela4, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.015 }, 0.7);
    tl.fromTo(palavras4, { yPercent: 118 }, { yPercent: 0, duration: 0.05, stagger: 0.009 }, 0.705);
    tl.fromTo(qa('.tela--4 .rotulo, .tela4__texto, .tela--4 .botao'), { autoAlpha: 0, y: 40 }, {
      autoAlpha: 1, y: 0, duration: 0.05, stagger: 0.012,
    }, 0.735);

    // estados iniciais aplicados: libera as telas que o CSS segurava desde o <head>
    html.classList.add('hero-pronto');
    return { el: hero, aoRolar, entrada };
  }

  /* -------------------------------------------------------------------------
     Pote 3D: import dinâmico. Qualquer falha (sem WebGL, arquivo faltando) cai na foto reserva.
     ------------------------------------------------------------------------- */
  async function carregarPote(hero: HTMLElement) {
    // o canvas mora fora do hero (depois do <main>) pra poder passar por cima do montador
    const canvas = document.querySelector<HTMLCanvasElement>('.pote-palco');
    const proxima = document.getElementById('monte');
    if (!canvas || !proxima) return;

    let relogio = 0;
    const limite = new Promise<never>((_, rejeita) => {
      relogio = window.setTimeout(() => { estadoPote.desistiu = true; rejeita(new Error('o pote demorou demais pra carregar')); }, 25000);
    });
    limite.catch(() => {}); // perder a corrida não é erro

    let pote: Pote;
    try {
      // ?sem-pote na URL simula aparelho sem WebGL (pra conferir a reserva sem desligar nada)
      if (params().has('sem-pote')) throw new Error('reserva forçada pela URL');
      const carregando = import('./3d/pote.js').then((m) => (m.criarPote as (o: { canvas: HTMLCanvasElement; pasta: string }) => Promise<Pote>)({ canvas, pasta: '/midia/pote/' }));
      // se chegar depois do tempo limite (ou da página desmontar), libera a GPU
      carregando.then((p) => { if (estadoPote.desistiu) p?.destruir?.(); }, () => {});
      pote = await Promise.race([carregando, limite]);
      window.clearTimeout(relogio);
      if (!pote || typeof pote.progresso !== 'function') throw new Error('pote.js sem a API esperada');
    } catch (erro) {
      window.clearTimeout(relogio);
      if (estadoPote.desistiu) return;
      console.warn('[pote] usando a imagem reserva:', (erro as Error)?.message || erro);
      html.classList.add('sem-pote');
      return;
    }
    if (estadoPote.desistiu || !html.classList.contains('coreografia')) { pote.destruir?.(); return; }
    estadoPote.pote = pote;
    pote.progresso(estadoPote.gatilhoHero ? estadoPote.gatilhoHero.progress : 0);
    html.classList.add('pote-ok');

    ctx.add(() => {
      // Saída: na entrada do montador o pote encolhe e some (o açaí dele cai no copo); depois o canvas sai do caminho
      const saida = ScrollTrigger.create({
        trigger: proxima,
        start: 'top bottom',
        end: 'top 25%',
        scrub: true,
        onUpdate: (self) => {
          pote.saida?.(self.progress);
          canvas.classList.toggle('pote-palco--fora', self.progress >= 0.999);
        },
      });
      pote.saida?.(saida.progress);
      canvas.classList.toggle('pote-palco--fora', saida.progress >= 0.999);

      // Só renderiza enquanto o hero (ou a saída) está na tela e a aba está visível
      let visivel = true;
      const atualizarPausa = () => pote.pausar?.(document.hidden || !visivel);
      const janela = ScrollTrigger.create({
        trigger: hero,
        start: 'top bottom',
        endTrigger: proxima,
        end: 'top 25%',
        onToggle: (self) => { visivel = self.isActive; atualizarPausa(); },
      });
      visivel = janela.isActive;
      atualizarPausa();
      ouvir(document, 'visibilitychange', atualizarPausa);
    });

    // Mouse inclina o pote de leve. y positivo = em cima (mesma convenção do caminho do pote)
    let px = 0;
    let py = 0;
    let agendado = false;
    ouvir(window, 'pointermove', ((e: PointerEvent) => {
      px = (e.clientX / window.innerWidth) * 2 - 1;
      py = -((e.clientY / window.innerHeight) * 2 - 1);
      if (agendado) return;
      agendado = true;
      requestAnimationFrame(() => { agendado = false; pote.ponteiro?.(px, py); });
    }) as EventListener, { passive: true });
  }

  /* -------------------------------------------------------------------------
     Textos: data-split (sobe por trás da máscara), data-acende (acende no scrub),
     data-revela (sobe e aparece). O hero cuida dos dele na própria linha do tempo.
     ------------------------------------------------------------------------- */
  const foraDoHero = (seletor: string) => [...document.querySelectorAll<HTMLElement>(seletor)].filter((el) => !el.closest('.hero'));

  function iniciarTextos() {
    foraDoHero('[data-split]').forEach((el) => {
      const porLetra = el.dataset.split === 'letras';
      const { palavras, letras } = pedacos(el);
      gsap.fromTo(porLetra ? letras : palavras, { yPercent: 118 }, {
        yPercent: 0,
        duration: 1.5,
        stagger: porLetra ? 0.022 : 0.075,
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      });
    });

    foraDoHero('[data-acende]').forEach((el) => {
      const { palavras } = pedacos(el);
      gsap.fromTo(palavras, { opacity: 0.16 }, {
        opacity: 1,
        ease: 'none',
        stagger: 0.1,
        scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 45%', scrub: true },
      });
    });

    // Só opacidade (não autoAlpha): com visibility:hidden o bloco sumia da árvore de acessibilidade e da
    // ordem do Tab até ser rolado na tela
    const revelar = foraDoHero('[data-revela]');
    gsap.set(revelar, { opacity: 0, y: 56 });
    // Em lote: o que entra junto na tela entra em cascata
    ScrollTrigger.batch(revelar, {
      start: 'top 92%',
      once: true,
      onEnter: (lote) => gsap.to(lote, { opacity: 1, y: 0, duration: 1.4, stagger: 0.1, overwrite: true }),
    });
    // Quem chega pelo teclado vê o bloco na hora em que o foco cai nele
    ouvir(document, 'focusin', (evento) => {
      const bloco = (evento.target as Element).closest?.('[data-revela]');
      if (bloco && !bloco.closest('.hero')) gsap.to(bloco, { opacity: 1, y: 0, duration: 0.4, overwrite: true });
    });
  }

  /* -------------------------------------------------------------------------
     Movimentos genéricos marcados no HTML
     ------------------------------------------------------------------------- */
  function iniciarMovimentos() {
    // data-escorre: as gotas de purê crescem da borda do montador junto com a saída do pote.
    // Começa um pouco depois dele e nasce transparente (gotas achatadas viravam pontinhos sujos).
    document.querySelectorAll<SVGElement>('[data-escorre]').forEach((el) => {
      gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { trigger: el.parentElement, start: 'top 90%', end: 'top 25%', scrub: true },
      })
        .fromTo(el, { scaleY: 0 }, { scaleY: 1, duration: 1 }, 0)
        .fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.15 }, 0);
    });

    // Rota nos pilares (do jeito certo): a linha pontilhada se desenha enquanto a seção entra
    const pilares = document.querySelector('.pilares');
    if (pilares) {
      gsap.fromTo(pilares, { '--rota': 0 }, {
        '--rota': 1, ease: 'none',
        scrollTrigger: { trigger: pilares, start: 'top 88%', end: 'top 45%', scrub: true },
      });
    }

    // Logo gigante do rodapé sobe de trás de uma máscara: o último quadro da página também se mexe
    const gigante = document.querySelector<HTMLElement>('.rodape__gigante img');
    if (gigante) {
      gsap.fromTo(gigante, { clipPath: 'inset(100% 0% 0% 0%)', yPercent: 12 }, {
        clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0, ease: 'none',
        scrollTrigger: { trigger: gigante.parentElement, start: 'top bottom', end: 'bottom bottom', scrub: true },
      });
    }

    // data-gira: rotação contínua (selos). "balanca" = vai e volta, pra selo com fita.
    // data-faixa: letreiro corrido. Os dois aceleram com a velocidade da rolagem.
    const loops: [gsap.core.Tween, Element][] = [];
    const giratorios: gsap.core.Tween[] = [];
    document.querySelectorAll<HTMLElement>('[data-gira]').forEach((el) => {
      if (el.dataset.gira === 'balanca') {
        loops.push([gsap.fromTo(el, { rotation: -6 }, { rotation: 6, duration: 2.8, ease: 'sine.inOut', yoyo: true, repeat: -1 }), el]);
        return;
      }
      const giro = gsap.to(el, {
        rotation: 360, duration: parseFloat(el.dataset.gira ?? '') || 18, ease: 'none', repeat: -1, transformOrigin: '50% 50%',
      });
      giratorios.push(giro);
      loops.push([giro, el]);
    });
    document.querySelectorAll('[data-faixa]').forEach((el) => {
      const faixa = gsap.to(el, { xPercent: -50, duration: 32, ease: 'none', repeat: -1 });
      giratorios.push(faixa);
      loops.push([faixa, el]);
    });

    // Loop infinito só roda com a seção dele na tela: fora dela é trabalho de quadro (e bateria) à toa
    loops.forEach(([anim, el]) => {
      const st = ScrollTrigger.create({
        trigger: el.closest('section, .faixa') || el,
        start: 'top bottom',
        end: 'bottom top',
        onToggle: (self) => (self.isActive ? anim.play() : anim.pause()),
      });
      if (!st.isActive) anim.pause();
    });

    if (lenis && giratorios.length) {
      let alvo = 1;
      let atual = 1;
      lenis.on('scroll', ({ velocity }: Lenis) => { alvo = 1 + Math.min(Math.abs(velocity) * 0.35, 6); });
      const acelera = () => {
        alvo += (1 - alvo) * 0.06; // volta sozinho ao normal quando a rolagem para
        atual += (alvo - atual) * 0.12;
        giratorios.forEach((anim) => anim.timeScale(atual));
      };
      gsap.ticker.add(acelera);
      limpezas.push(() => gsap.ticker.remove(acelera));
    }
  }

  /* -------------------------------------------------------------------------
     Modo vídeo (?video): a página rola sozinha, num ritmo de câmera, pra gravar Reels e o vídeo do
     portfólio. O hero anda e PARA um pouco em cada tela (o pote termina a pose dele); depois:
       ?video=reels      desce pro montador e monta um açaí na frente da câmera (o Reel de venda)
       ?video=vitrine    o site inteiro, ligeiro (~48 s): hero, um açaí montado e até o rodapé (a tela do Reel do portfólio)
       ?video=hero       só o hero (Reel curto)
       ?video            a página inteira, em velocidade constante (&vel=650 px/s)
       &limpo            sem o cabeçalho também
       &auto             começa sozinho assim que o pote carrega (sem esperar o Espaço)
     A tomada só começa com ESPAÇO (dá tempo de ligar o gravador de tela). R recomeça, Esc para.
     O ferramentas/gravar-video.mjs usa window.__videoPronto / __gravar() / __videoFim.
     ------------------------------------------------------------------------- */
  function iniciarModoVideo(entrada?: () => void) {
    const p = params();
    if (!lenis || !p.has('video')) return;
    const l: Lenis = lenis;
    html.classList.add('modo-video');
    if (p.has('limpo')) html.classList.add('modo-video--limpo');
    const modo = p.get('video') || 'inteiro';
    const vel = Math.max(100, parseFloat(p.get('vel') ?? '') || 650);
    let parado = false;
    let comecou = false;

    const aviso = document.createElement('p');
    aviso.className = 'video-aviso';
    aviso.textContent = 'Carregando o pote…';
    if (!p.has('gravador')) document.body.append(aviso);
    limpezas.push(() => aviso.remove());

    const espera = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms));
    const rolarAte = (y: number, duracao: number) => new Promise<void>((pronto) => {
      if (parado) return;
      l.scrollTo(y, { duration: duracao, easing: (t) => t, lock: true, force: true, onComplete: () => pronto() });
    });
    // posição de rolagem de um ponto p (0..1) da jornada do hero: mesma régua do pote.js
    const noHero = (q: number) => {
      const st = estadoPote.gatilhoHero!;
      return st.start + q * (st.end - st.start);
    };

    async function rodar() {
      if (comecou || !window.__videoPronto) return;
      comecou = true;
      aviso.remove();
      l.scrollTo(0, { immediate: true, force: true });
      entrada?.();
      const ligeiro = modo === 'vitrine';
      await espera(ligeiro ? 2600 : 3400);                 // entrada do título inteira
      // [até onde, em quantos s, pausa em s]: tela 2 · tela 3 · tampa e nuvens · derrame
      const paradas = ligeiro
        ? [[0.33, 2.6, 0.5], [0.58, 2.3, 0.4], [0.79, 2.2, 0.3], [1, 2.0, 0.9]]
        : [[0.33, 4.2, 1.2], [0.58, 3.6, 0.9], [0.79, 3.4, 0.5], [1, 3.0, 1.8]];
      for (const [q, duracao, pausa] of paradas) {
        await rolarAte(noHero(q), duracao);
        await espera(pausa * 1000);
      }
      if (modo === 'hero') {
        // só o hero: termina com o pote saindo e as gotas escorrendo na borda do montador
        await rolarAte(noHero(1) + window.innerHeight * 0.85, 2.6);
      } else if (modo === 'reels' || ligeiro) {
        await demonstrarMontador(ligeiro);
      } else {
        const fim = document.documentElement.scrollHeight - window.innerHeight;
        await rolarAte(fim, (fim - noHero(1)) / vel);
      }
      await espera(1200);
      window.__videoFim = true;
    }
    window.__gravar = rodar;

    // O açaí do pote cai no copo: desce pro montador e monta um açaí em camadas na frente da câmera
    // (açaí, leite condensado, açaí, Ninho, açaí e morango por cima), põe na sacola e mostra os combos.
    async function demonstrarMontador(ligeiro = false) {
      const estudio = document.querySelector('.estudio');
      if (!estudio) return;
      const topo = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
      // no desktop o estúdio cabe inteiro na tela: centraliza; no celular encosta no topo
      const folga = Math.max(12, (window.innerHeight - estudio.getBoundingClientRect().height) / 2);
      await rolarAte(topo(estudio) - folga, ligeiro ? 1.8 : 2.6);
      await espera(ligeiro ? 600 : 900);
      // [aba, ingrediente]: troca de aba quando precisa e toca no ingrediente (a Nuvinha derrama a camada)
      const passos = [['acai', 'puro'], ['caldas', 'leite-condensado'], ['acai', 'puro'], ['cremes', 'leite-em-po'], ['acai', 'puro'], ['frutas', 'morango']];
      for (const [aba, id] of passos) {
        const botaoAba = document.querySelector<HTMLElement>(`[data-aba="${aba}"]`);
        if (botaoAba && botaoAba.getAttribute('aria-selected') !== 'true') { botaoAba.click(); await espera(ligeiro ? 450 : 550); }
        document.querySelector<HTMLElement>(`[data-item="${id}"]`)?.click();
        await espera(ligeiro ? 1400 : 1650);
      }
      await espera(ligeiro ? 900 : 1400);
      document.querySelector<HTMLElement>('[data-montador-adicionar]')?.click();
      await espera(ligeiro ? 1300 : 1800);
      if (ligeiro) { await percorrerResto(); return; }
      const combos = document.querySelector('#queridinhos');
      if (combos) { await rolarAte(topo(combos) + window.innerHeight * 0.2, 2.4); await espera(2400); }
    }

    // Vitrine: do montador até o rodapé, parando um pouco em cada parte (o Reel mostra o site inteiro)
    async function percorrerResto() {
      const topo = (sel: string) => {
        const el = document.querySelector(sel);
        return el ? el.getBoundingClientRect().top + window.scrollY : null;
      };
      const vh = window.innerHeight;
      // [onde parar, em quantos s, pausa em ms]
      const paradas: [number | null, number, number][] = [
        [topo('#queridinhos') && topo('#queridinhos')! + vh * 0.19, 1.8, 900],   // o título dos combos
        [topo('.combos') && topo('.combos')! - vh * 0.13, 1.1, 1300],             // os cartões inteiros
        [topo('#jeito'), 1.8, 1300],                                              // "Açaí de verdade" e os selos
        [topo('.pilares') && topo('.pilares')! - vh * 0.3, 1.3, 1000],            // os três pilares
        [topo('#onde'), 1.5, 1300],                                               // endereço, horário, contato
        [document.documentElement.scrollHeight - vh, 1.8, 1600],                  // o rodapé
      ];
      for (const [y, duracao, pausa] of paradas) {
        if (y == null) continue;
        await rolarAte(y, duracao);
        await espera(pausa);
      }
    }

    ouvir(window, 'keydown', ((e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); rodar(); }
      if (e.key === 'r' || e.key === 'R') window.location.reload();
      if (e.key === 'Escape') { parado = true; l.scrollTo(l.scroll, { immediate: true, force: true }); }
    }) as EventListener);
    // espera o pote 3D (até 8 s): gravar o hero sem ele estraga a tomada
    const inicio = performance.now();
    const aguardarPote = () => {
      const pronto = html.classList.contains('pote-ok') || html.classList.contains('sem-pote');
      if (!pronto && performance.now() - inicio < 8000) { setTimeout(aguardarPote, 150); return; }
      window.__videoPronto = true;
      aviso.textContent = 'Espaço começa a tomada · R recomeça · Esc para';
      if (p.has('auto')) rodar();
    };
    aguardarPote();
  }

  /* -------------------------------------------------------------------------
     Partida
     ------------------------------------------------------------------------- */
  function iniciar() {
    if (movimentoReduzido) {
      // Nada de rolagem suave nem coreografia: hero vira 4 telas normais com a foto reserva
      html.classList.add('sem-pote');
      ctx.add(() => { iniciarCabecalho(); iniciarFlutuantes(); });
      return;
    }
    html.classList.add('coreografia');
    lenis = iniciarLenis();
    usarRolagem(lenis);
    iniciarAncoras();
    let hero: Hero | null = null;
    ctx.add(() => {
      iniciarCabecalho();
      iniciarFlutuantes();
      hero = iniciarHero();
      iniciarTextos();
      iniciarMovimentos();
    });
    if (lenis) {
      // Ordem importa: primeiro a entrada do título termina (se for um pulo longe), depois o ScrollTrigger
      // desenha o quadro. Ao contrário, a saída da tela 1 rodava com a entrada pela metade.
      const h = hero as Hero | null;
      if (h) lenis.on('scroll', h.aoRolar);
      lenis.on('scroll', ScrollTrigger.update);
    }
    // ?debug na URL expõe o estado pra conferência automática (prints com a aba escondida)
    if (params().has('debug')) window.__ceuroxo = { lenis, estadoPote };
    const h = hero as Hero | null;
    if (h) carregarPote(h.el);
    iniciarModoVideo(h?.entrada);

    // Fonte web e redimensionamento mudam a largura das letras: a textura se realinha a cada remedida
    const realinhar = () => document.querySelectorAll<HTMLElement>('.titulo-textura.dividido').forEach(alinharTextura);
    ScrollTrigger.addEventListener('refresh', realinhar);
    limpezas.push(() => ScrollTrigger.removeEventListener('refresh', realinhar));
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    ouvir(window, 'load', () => ScrollTrigger.refresh());
  }

  // tira tudo: ScrollTriggers e estilos do GSAP, Lenis, ouvintes, pote e as classes do <html>
  function desfazer() {
    estadoPote.desistiu = true;
    ctx.revert();
    limpezas.splice(0).reverse().forEach((f) => { try { f(); } catch { /* já saiu */ } });
    usarRolagem(null);
    estadoPote.pote?.destruir?.();
    estadoPote.pote = null;
    html.classList.remove('hero-pronto', 'pote-ok', 'sem-pote', 'modo-video', 'modo-video--limpo');
  }

  try {
    iniciar();
  } catch (erro) {
    // Rede de segurança: se algo quebrar no meio, desfaz a coreografia e devolve a página estática
    console.error('[coreografia] animações desligadas por erro:', erro);
    desfazer();
    html.classList.remove('coreografia', 'intro-espera');
    html.classList.add('sem-pote');
    document.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      if (el.closest('svg')) return;
      ['opacity', 'visibility', 'transform', 'clip-path', '--rota'].forEach((prop) => el.style.removeProperty(prop));
    });
    return () => {};
  }
  return desfazer;
}

