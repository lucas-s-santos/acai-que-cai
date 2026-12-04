'use client';

import { useEffect } from 'react';

// Liga a coreografia (Lenis + GSAP + pote 3D) depois que a página hidrata; desliga tudo ao desmontar
export function Coreografia() {
  useEffect(() => {
    let desfazer: (() => void) | null = null;
    let cancelado = false;
    import('@/lib/coreografia').then(({ iniciarCoreografia }) => {
      if (!cancelado) desfazer = iniciarCoreografia();
    });
    return () => { cancelado = true; desfazer?.(); };
  }, []);
  // Animação CSS infinita fora da tela continua custando um recálculo de estilo por quadro (o anel dos
  // selos, lá embaixo, comia metade da CPU com a pessoa parada no hero): pausa quem não está à vista
  useEffect(() => {
    const io = new IntersectionObserver((entradas) => {
      for (const e of entradas) e.target.classList.toggle('anima-parada', !e.isIntersecting);
    }, { rootMargin: '120px' });
    document.querySelectorAll('[data-anima]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  // Palco do pote 3D: fixo, não bloqueia clique. Fica FORA do hero de propósito: dentro dele, o z-index
  // da seção prendia o pote atrás do montador. Cabeçalho (100) e flutuantes (90) continuam por cima.
  return <canvas className="pote-palco" aria-hidden="true" />;
}
