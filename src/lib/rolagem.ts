// A rolagem suave (Lenis) é criada pela coreografia; quem mais precisa rolar (combos → montador,
// sacola que trava a página) pega daqui. Sem Lenis (movimento reduzido), cai no scroll nativo.
import type Lenis from 'lenis';

let atual: Lenis | null = null;

export const usarRolagem = (lenis: Lenis | null) => { atual = lenis; };
export const rolagem = () => atual;

export function rolarAte(el: HTMLElement | null) {
  if (!el) return;
  if (atual) atual.scrollTo(el, { offset: -20, duration: 1.4 });
  else el.scrollIntoView({ behavior: 'smooth' });
}
