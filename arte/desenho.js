// Peças de desenho chapado da marca (SVG em texto), usadas pelo rótulo, pela tampa e pelos selos.
// Tudo com semente fixa: renderizar de novo dá exatamente o mesmo desenho.

export function semente(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// <defs> com os gradientes que as peças abaixo usam
export const defs = `
  <linearGradient id="gNuvem" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#FFF3EC"/><stop offset="1" stop-color="#F2CFF0"/>
  </linearGradient>
  <linearGradient id="gNuvemSombra" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#C9A8F5"/><stop offset="1" stop-color="#E59AD0"/>
  </linearGradient>
  <radialGradient id="gBaga" cx=".36" cy=".32" r=".78">
    <stop offset="0" stop-color="#8E4BB4"/><stop offset=".45" stop-color="#4E1366"/><stop offset="1" stop-color="#22062E"/>
  </radialGradient>
  <radialGradient id="gGota" cx=".38" cy=".64" r=".72">
    <stop offset="0" stop-color="#8B3FA8"/><stop offset=".55" stop-color="#4E0B47"/><stop offset="1" stop-color="#2A0630"/>
  </radialGradient>
  <linearGradient id="gFolha" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4BE3A2"/><stop offset=".5" stop-color="#3DDC97"/><stop offset=".5" stop-color="#22B97A"/><stop offset="1" stop-color="#1C9E68"/>
  </linearGradient>`;

// Nuvem fofa: base (x, y) no meio de baixo, largura w. sombra = uma cópia lilás deslocada atrás.
export function nuvem(x, y, w, { sombra = true, cor = 'url(#gNuvem)' } = {}) {
  const h = w * 0.42;
  const forma = (dx, dy, fill) => `<g fill="${fill}" transform="translate(${dx} ${dy})">
    <rect x="${x - w / 2}" y="${y - h * 0.46}" width="${w}" height="${h * 0.46}" rx="${h * 0.23}"/>
    <circle cx="${x - w * 0.25}" cy="${y - h * 0.46}" r="${h * 0.4}"/>
    <circle cx="${x + w * 0.03}" cy="${y - h * 0.6}" r="${h * 0.56}"/>
    <circle cx="${x + w * 0.29}" cy="${y - h * 0.42}" r="${h * 0.36}"/>
  </g>`;
  return (sombra ? forma(w * 0.025, h * 0.1, 'url(#gNuvemSombra)') : '') + forma(0, 0, cor);
}

// Gota de açaí em pé (ponta pra cima), centro do bojo em (x, y), altura ~ 2.6r
export function gota(x, y, r, rot = 0) {
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <path d="M0 ${-r * 1.65}C0 ${-r * 1.65} ${r} ${-r * 0.45} ${r} ${r * 0.25}A${r} ${r} 0 0 1 ${-r} ${r * 0.25}C${-r} ${-r * 0.45} 0 ${-r * 1.65} 0 ${-r * 1.65}Z" fill="url(#gGota)"/>
    <ellipse cx="${-r * 0.36}" cy="${r * 0.12}" rx="${r * 0.18}" ry="${r * 0.32}" fill="#fff" opacity=".55"/>
  </g>`;
}

// Folha lanceolada (da palmeira), da base (x, y) apontando pro ângulo rot, comprimento l
export function folha(x, y, l, rot) {
  const w = l * 0.26;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <path d="M0 0Q${l * 0.45} ${-w} ${l} 0Q${l * 0.45} ${w} 0 0Z" fill="url(#gFolha)"/>
    <path d="M${l * 0.04} 0Q${l * 0.5} ${-w * 0.08} ${l * 0.94} 0" fill="none" stroke="#B9FFE0" stroke-width="${l * 0.018}" stroke-linecap="round" opacity=".8"/>
  </g>`;
}

// Baga de açaí: bola roxa com o "umbigo" (a coroinha escura) e um brilho
export function baga(x, y, r) {
  const c = r * 0.13;
  return `<g>
    <circle cx="${x}" cy="${y}" r="${r}" fill="url(#gBaga)"/>
    <ellipse cx="${x - r * 0.34}" cy="${y - r * 0.38}" rx="${r * 0.2}" ry="${r * 0.12}" fill="#fff" opacity=".35" transform="rotate(-30 ${x - r * 0.34} ${y - r * 0.38})"/>
    <path d="M${x + r * 0.3} ${y + r * 0.08 - c}l${c * 0.35} ${c * 0.65}l${c * 0.7} ${c * 0.1}l${-c * 0.5} ${c * 0.5}l${c * 0.12} ${c * 0.72}l${-c * 0.67} ${-c * 0.35}l${-c * 0.67} ${c * 0.35}l${c * 0.12} ${-c * 0.72}l${-c * 0.5} ${-c * 0.5}l${c * 0.7} ${-c * 0.1}z" fill="#12051C" opacity=".8"/>
  </g>`;
}

// Cacho: folhas atrás, bagas na frente (as de trás primeiro)
export function cacho(x, y, s = 1) {
  const f = [[-10, -40, 230, -150], [20, -40, 250, -112], [40, -20, 200, -60], [-20, 10, 190, 170]];
  const b = [[-62, 26, 74], [44, -24, 80], [-6, -58, 66], [78, 52, 64], [8, 62, 84]];
  return `<g transform="translate(${x} ${y}) scale(${s})">
    ${f.map(([fx, fy, l, r]) => folha(fx, fy, l, r)).join('')}
    ${b.map(([bx, by, r]) => baga(bx, by, r)).join('')}
  </g>`;
}

// Estrelas: pontinhos espalhados num retângulo, com uma ou outra de quatro pontas
export function estrelas(x0, y0, w, h, n, sem = 3) {
  const r = semente(sem);
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * w, y = y0 + r() * h, t = r();
    if (t > 0.93) {
      const k = 9 + r() * 8;
      s += `<path d="M${x} ${y - k}L${x + k * 0.22} ${y - k * 0.22}L${x + k} ${y}L${x + k * 0.22} ${y + k * 0.22}L${x} ${y + k}L${x - k * 0.22} ${y + k * 0.22}L${x - k} ${y}L${x - k * 0.22} ${y - k * 0.22}Z" fill="#FFF3EC" opacity=".9"/>`;
    } else {
      s += `<circle cx="${x}" cy="${y}" r="${1.4 + t * 3}" fill="#FFF3EC" opacity="${0.35 + t * 0.55}"/>`;
    }
  }
  return s;
}

// Faixa de nuvens de x0 a x1 com a base em y (tamanhos alternados, sempre o mesmo desenho)
export function faixaNuvens(x0, x1, y, w0, sem = 5) {
  const r = semente(sem);
  let s = '';
  for (let x = x0; x < x1;) {
    const w = w0 * (0.7 + r() * 0.6);
    s += nuvem(x + w / 2, y + r() * 30, w);
    x += w * (0.55 + r() * 0.2);
  }
  return s;
}
