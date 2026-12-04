import type { Metadata, Viewport } from 'next';
import { Figtree, Fraunces } from 'next/font/google';
import 'lenis/dist/lenis.css';
import './globals.css';
import { ScriptEmLinha } from '@/components/ScriptEmLinha';

// Fraunces com os eixos SOFT (quinas macias) e WONK (letras tortas do título do hero)
const fraunces = Fraunces({
  subsets: ['latin'],
  axes: ['opsz', 'SOFT', 'WONK'],
  variable: '--font-fraunces',
  display: 'swap',
});
const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

// og:image e og:url viram absolutos com o metadataBase. Ordem: NEXT_PUBLIC_SITE_URL (domínio próprio),
// o domínio de produção que a Vercel passa no build, e localhost no computador
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')),
  title: 'Céu Roxo · Monte seu açaí',
  description: 'Açaí puro do Pará, batido na hora e montado camada por camada, do seu jeito. Empilhe açaí, caldas, Ninho e frutas no copo e peça pelo WhatsApp.',
  openGraph: {
    type: 'website',
    siteName: 'Céu Roxo',
    title: 'Céu Roxo · Açaí que cai do céu',
    description: 'Monte seu açaí em camadas: cada ingrediente cai no copo na ordem que você escolher. Pedido pelo WhatsApp.',
    images: ['/midia/pote-fechado.png'],
    url: '/',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#1F0833' };

// Liga a coreografia ANTES da primeira pintura: sem isso, em rede lenta aparece por um instante o layout
// sem JS (4 telas empilhadas) até o React hidratar.
// "intro-espera" guarda só a tela 1, e por no máximo 1,8 s contados da abertura da página: se a
// coreografia chegar nesse tempo, o título entra animado sem piscar; se não chegar (4G fraco), a tela 1
// aparece parada e a entrada não toca mais.
// Rede de segurança: se a coreografia não rodar em 8 s, devolve a página estática.
const COREOGRAFIA_ANTES_DA_PINTURA = `(function () {
  var html = document.documentElement;
  if (/[?&]video\\b/.test(location.search) && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  html.classList.add('coreografia', 'intro-espera');
  var agora = window.performance && performance.now ? performance.now() : 0;
  setTimeout(function () { html.classList.remove('intro-espera'); }, Math.max(0, 1800 - agora));
  setTimeout(function () { if (!window.__siteRodou) html.classList.remove('coreografia'); }, 8000);
})();`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // o script do <head> põe classes no <html> antes do React hidratar
    <html lang="pt-BR" className={`${fraunces.variable} ${figtree.variable}`} suppressHydrationWarning>
      <head>
        <ScriptEmLinha codigo={COREOGRAFIA_ANTES_DA_PINTURA} />
      </head>
      <body>{children}</body>
    </html>
  );
}
