import { forwardRef, type CSSProperties } from 'react';

// A Nuvinha, mascote da Céu Roxo (public/midia/marca/nuvinha.svg sem as gotas): no montador ela fica
// em cima do copo e é dela que cada camada cai. Chovendo, fecha os olhos e a barriga pega a cor do
// ingrediente.
export const Nuvinha = forwardRef<HTMLDivElement, { chovendo: boolean; cor?: string; className?: string }>(
  function Nuvinha({ chovendo, cor, className = '' }, ref) {
    return (
      <div ref={ref} className={`nuvinha${chovendo ? ' nuvinha--chove' : ''} ${className}`} style={{ '--barriga': cor } as CSSProperties} aria-hidden="true">
        <svg viewBox="40 20 450 310">
          <defs>
            <linearGradient id="nuvinha-corpo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FFFFFF" /><stop offset=".62" stopColor="#FFF3EC" /><stop offset="1" stopColor="#E3D3FF" />
            </linearGradient>
          </defs>
          <ellipse cx="262" cy="316" rx="196" ry="14" fill="#12051C" opacity=".18" />
          <g fill="url(#nuvinha-corpo)">
            <circle cx="170" cy="196" r="98" /><circle cx="292" cy="158" r="124" /><circle cx="408" cy="226" r="84" /><circle cx="98" cy="254" r="66" />
            <rect x="98" y="214" width="352" height="104" rx="52" />
          </g>
          <ellipse className="nuvinha__barriga" cx="270" cy="300" rx="150" ry="20" />
          <g transform="translate(262 236)">
            <g className="nuvinha__olhos-abertos">
              <ellipse cx="-44" cy="0" rx="15" ry="21" fill="#12051C" /><ellipse cx="44" cy="0" rx="15" ry="21" fill="#12051C" />
              <circle cx="-39" cy="-8" r="5.5" fill="#fff" /><circle cx="49" cy="-8" r="5.5" fill="#fff" />
            </g>
            <g className="nuvinha__olhos-fechados" fill="none" stroke="#12051C" strokeWidth="9" strokeLinecap="round">
              <path d="M-60 2Q-44 -16 -28 2" /><path d="M28 2Q44 -16 60 2" />
            </g>
            <ellipse cx="-82" cy="30" rx="24" ry="13" fill="#FFA6CF" opacity=".85" /><ellipse cx="82" cy="30" rx="24" ry="13" fill="#FFA6CF" opacity=".85" />
            <path className="nuvinha__boca" d="M-22 30Q0 52 22 30" fill="none" stroke="#12051C" strokeWidth="9" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    );
  },
);
