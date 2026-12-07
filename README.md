# Céu Roxo · monte seu açaí (Next.js)

Site de açaiteria pra vender pra lojas de verdade. O cliente **monta o açaí em camadas, na ordem que
quiser**: açaí, leite condensado, açaí de novo, Ninho, fruta por cima… Cada toque num ingrediente faz a
Nuvinha (a mascote) derramar uma camada no copo. Depois ele põe na sacola e manda o pedido pronto no
WhatsApp da loja, com as camadas numeradas de baixo pra cima.
A Céu Roxo é a marca de demonstração (fictícia).

Feito em **Next.js 16 (App Router) + TypeScript**, canvas 2D, three.js (só o pote do hero), GSAP e Lenis.
A página é estática (prerenderizada); a interação roda no navegador.

## O que tem na página

1. **Hero:** céu roxo com nuvens passando. Um pote 3D gira com a rolagem, a tampa salta, nuvens estouram de dentro dele e o açaí derrama na seção de baixo.
2. **Monte o seu (camada por camada):**
   - Escolhe o copo (300, 500, 700 ml ou tigela) e toca nos ingredientes (abas Açaí, Caldas, Cremes, Frutas e Crocantes). A foto voa até a Nuvinha e ela derrama: o açaí cai num fio, o Ninho cai em pó, as frutas caem em pedaços.
   - O copo é desenhado em canvas 2D, de lado: dá pra ver cada camada pelo plástico. Purê com textura, leite condensado escorrendo pela parede, Ninho fosco, morango cortado encostado no copo (fotos do Blender), e a camada de cima com montinho ou fio de calda.
   - Do lado do copo, uma etiqueta por camada: **arrasta pra trocar a ordem**, × pra tirar (no teclado: setas e Delete). Tem Desfazer, Esvaziar e **Me surpreenda** (monta um copo sorteado).
   - Cada copo tem capacidade: cheio, o site oferece o tamanho maior com a diferença de preço.
   - O copo ganha um nome de brincadeira (Garoa, Nuvem, Temporal… de Morango) e pode virar **imagem pra compartilhar** (1080×1350, pro Instagram; no celular abre o compartilhar do sistema).
   - Preço na hora: o açaí vem no tamanho, cada ingrediente conta uma vez (repetir em várias camadas é de graça) e cada tamanho tem os seus complementos inclusos.
   - Parado, o copo não gasta nada: só desenha enquanto alguma coisa se mexe.
3. **Queridinhos:** combos da casa. A foto de cada um é o próprio copo desenhado, com as camadas. Dá pra pedir direto ou abrir no montador (as camadas caem uma atrás da outra).
4. **Do jeito certo:** três argumentos da loja.
5. **Onde estamos:** endereço, entrega, pagamentos, horário da semana e o selo "Aberto até…/Fechado" no cabeçalho.
6. **Sacola:** fica salva no navegador (com o copinho listrado de cada pedido). Tem entrega ou retirada, taxa (grátis acima de um valor), pagamento e troco. O pedido sai escrito no WhatsApp, com as camadas numeradas.
7. **Menu:** no computador, uma barra com a seção da tela acesa; no celular, menu de tela cheia com horário, endereço e WhatsApp.

## Rodar

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start
```

## Publicar (Vercel)

O repositório está ligado na Vercel: cada `git push` na `main` publica sozinho. Projeto novo: em
vercel.com/new, importe o repositório do GitHub (a Vercel reconhece o Next.js, não precisa mudar nada).
Com domínio próprio, defina `NEXT_PUBLIC_SITE_URL` nas variáveis do projeto (sem ela, a prévia de
compartilhamento usa o domínio `.vercel.app`).

## Adaptar pra uma açaiteria

Quase tudo está em **`src/lib/loja.ts`**:

- nome, cidade, WhatsApp (só números, com 55 e o DDD), Instagram, endereço e link do mapa
- horário de cada dia da semana (`null` = fechado; fechar depois da meia-noite funciona)
- taxa de entrega, valor pra entrega grátis, tempo, formas de pagamento
- tamanhos (preço, ml, copo ou tigela, **capacidade** em medidas de camada, complementos inclusos)
- grupos de ingredientes (inclusos, preço do extra ou preço de cada um). As bases (açaí puro, com
  guaraná, zero, cupuaçu) são o grupo Açaí.
- combos (o tamanho e as camadas, de baixo pra cima)

Cada ingrediente diz como a camada aparece no copo (`visual`): `acai` (purê), `creme`, `calda` (escorre),
`po` (Ninho, whey…) ou uma peça: banana, morango, kiwi, manga, granola, paçoca, amendoim, flocos, confete,
coco. Purê, creme, calda e pó usam `cor`. `medida` muda a altura da camada (açaí 3, fruta 2,5, calda 1);
o copo de 500 ml tem capacidade 15. O campo `aba` diz em que aba o ingrediente aparece.

Depois de mexer nos ingredientes, rode **`npm run blender`** pra sair a foto dos novos.
Item sem foto aparece com uma bolinha da cor dele, então nada quebra enquanto isso.

O resto:
- **textos:** nos componentes de `src/components/` (Hero, Qualidade, Onde…)
- **logo:** troque `public/midia/marca/logo-nuvem.png` e `logo-roxo.png` (o copo do montador usa o `logo-nuvem.png` direto) e rode `npm run arte -- rotulo rotulo-2k tampa pote-fechado nuvinha-pote` pro pote do hero.
- **cores:** no começo do `src/app/globals.css` (`:root`) e nas páginas de `arte/`
- **domínio:** defina `NEXT_PUBLIC_SITE_URL` (o `og:image` do compartilhamento usa ele; na Vercel, sem ela, vale o `.vercel.app`)

## Estrutura

| Onde | O quê |
|---|---|
| `src/app/` | layout (fontes, metadados, script que liga a coreografia antes da 1ª pintura), página e CSS |
| `src/components/` | cada seção, o montador (`Montador.tsx`, `Nuvinha.tsx`), o menu (`Cabecalho.tsx`), a sacola e o estado compartilhado do pedido (`Pedido.tsx`) |
| `src/lib/loja.ts` | dados e contas da loja |
| `src/lib/copo/copo.ts` | o copo em camadas (canvas 2D): forma, texturas, derrame, etiquetas, foto estática |
| `src/lib/copo/cartao.ts` | a imagem de compartilhar |
| `src/lib/coreografia.ts` | Lenis + GSAP: o hero preso à rolagem, textos, cabeçalho, modo vídeo |
| `src/lib/3d/pote.js` | o pote 3D do hero (só desenha quando a rolagem ou o mouse mexem) |
| `blender/estudio.py` | modela os ingredientes, renderiza as fotos dos botões e as peças das camadas |
| `arte/` | páginas que viram as imagens da marca (logo, rótulo e tampa do pote, selos) |
| `ferramentas/` | os scripts abaixo |

## Ferramentas

| Comando | O que faz |
|---|---|
| `npm run blender` | Abre o Blender sem janela, modela cada ingrediente e renderiza no Cycles a foto de cada botão (`public/midia/ingredientes`) e as peças das camadas (`public/midia/camadas`: 8 fotos por peça, de frente e de cima). Aceita etapa (`ingredientes`, `camadas`), ids (`banana mel`) e `--rapido`. Confere em `blender/folha.png` e `blender/folha-pecas.png`. |
| `npm run medir` | Peso do site no celular (CPU 4× mais lenta): bytes, bloqueio da thread, fps da rolagem e CPU parado. `-- desktop` pro computador. |
| `npm run video` | Reel 1080×1920 a 30 fps: o hero e depois um açaí sendo montado. Sai em `videos/`. Use `-- hero`, `-- inteiro`, `-- desktop` ou `-- vitrine` (1440×900, ligeiro: a tela que entra no `npm run reel`). |
| `npm run reel` | O Reel do portfólio no formato de sempre (1080×1920): selfie com o comentário do cliente, o site numa janela de navegador no céu da marca (nome, progresso com a Nuvinha andando, logo, pilha de tecnologias) e o "E aí, gostaram?". Antes: `npm run video -- vitrine` (a gravação do site, ~5 min). Com a selfie: `npm run reel -- selfie=C:/caminho/clip.mov` (usa 7 s; `clip.mov:5.5` escolhe). Layout em `arte/reel.html`. Sai em `videos/ceu-roxo-reel.mp4`, sem música (põe no Instagram). |
| `npm run capa` | A capa do Reel no padrão dos outros projetos: a mesma tela do vídeo, parada, com o hero do site na janela, a Nuvinha no começo do trilho, o logo e a pilha de tecnologias (1080×1920). Sai em `videos/capa-reel.png`. |
| `npm run prints` | Prints de todas as cenas, no desktop e no celular, em `prints/`. |
| `npm run arte` | Gera logo, ícone, rótulo, tampa e fundo do pote 3D, selos e renders do pote. |

`prints` e `video` sobem o build de produção sozinhos (rode `npm run build` antes). Pra usar o `npm run dev`
que já está aberto: `SITE_URL=http://localhost:3000 npm run prints`.

O vídeo é gravado num relógio virtual: o script controla o tempo da página e tira um print por quadro,
então sai liso mesmo em máquina lenta. Pra gravar na mão (OBS ou Win+Alt+R), abra `/?video=reels&limpo`,
aperte Espaço pra começar a tomada e R pra recomeçar. Com `?debug` na URL, `window.__montador` mostra o
estado do montador no console.

Precisa de: Chrome ou Edge (prints, vídeo e medir), ffmpeg (vídeo) e Blender 4.2+ (fotos; testado no 5.2).

## Leveza

Medido com `npm run medir` (celular, CPU 4× mais lenta), antes e depois da versão em camadas:

| | antes | depois |
|---|---|---|
| baixado | 1,8 MB | 1,0 MB |
| rolagem | 26 fps, metade dos quadros travando | 54 fps, 1% |

O que pesava: as nuvens do hero eram SVG com desfoque (o navegador refazia o desfoque a cada quadro da
rolagem; agora são WEBP prontos), o pote 3D redesenhava a 60 fps mesmo parado (agora só quando algo mexe),
o copo 3D do montador e o GLB de 1 MB (agora canvas 2D), e animações infinitas fora da tela (agora pausam).

## Vitrine do portfólio

O site no ar é divulgação: o WhatsApp é o do Lucas (35 98886-2172) e o Instagram da marca leva pro perfil
dele (@dev.lucassilva.ss). O endereço e a cidade continuam de mentira. Pra uma loja de verdade, troque
`whatsapp`, `instagram`, `endereco` e `mapa` em `src/lib/loja.ts` e apague o `instagramLink`.
