# O REI · Movimento e mídia

## Movimento

Os valores estão em `app/sports-tokens.css`. `app/motion.css` define os keyframes. `app/interaction-motion.css` liga os efeitos aos componentes existentes. `app/performance-accessibility.css` trata movimento reduzido e aba oculta.

| Gatilho | Alvo | Propriedade e duração | Interrupção e estado final |
|---|---|---|---|
| Pressão de botão | CTA e controles compartilhados, inclusive Avançar calendário | `scale: .98` com transição de 120 ms | O handler usa o evento normal. Soltar ou arrastar para fora restaura a escala. Aba oculta cancela o efeito. |
| Abrir painel ou receber aviso | Formulário, loja, menu, cartas e avisos | Opacidade e deslocamento de 4 px, 220 ms | Controles já estão disponíveis. Fechar desmonta o painel e encerra o efeito. |
| Apresentar fase ou desfecho | Decisão, resumo e resultados de arena e 3D | Opacidade de .88 a 1, 300 ms | A tela mostra o estado presente. Sair, pular ou abrir outro estado substitui a apresentação. |
| Valor confirmado do placar | `ConfirmedScore` no briefing 2D e no HUD 3D | Borda amarela em pseudoelemento, opacidade em 150 ms | O texto vem da prop atual. Outra pontuação troca o texto e o realce no mesmo render. O placar não depende de evento de fim da animação. |
| Título ou acesso confirmado | Troféu na tela `Celebration` | Opacidade e deslocamento de 6 px, 900 ms | Continuar funciona desde a abertura. A janela automática preexistente de 4 s permanece, e botão e timer compartilham uma única saída. |

Em movimento reduzido, esses efeitos ficam suprimidos. Valor, instrução, foco e seleção permanecem. A aba oculta pausa as animações cosméticas e restaura a escala dos botões. O calendário, os cronômetros, a física e o replay mantêm seus controles de domínio.

## Mídia

| Arquivo | Origem e licença | Dimensões e peso em disco | Recorte e prioridade | Alternativa |
|---|---|---|---|---|
| `public/home/stadium-wide.webp` | Estádio ficcional gerado com ImageGen para O REI. Sem marcas ou imagens de terceiros incorporadas. | 1280 × 720, 72.316 B | Horizontal. Estádio com gol e refletores do centro para a direita. A imagem prioriza a home e o gradiente protege a coluna de texto. | Decorativa, `alt=""`. O fundo reservado em CSS permanece se houver falha. |
| `public/home/stadium-portrait.webp` | Segundo recorte da mesma arte. | 640 × 800, 51.358 B | Vertical, com o gol e as arquibancadas centrais. `picture` seleciona o recorte para telas de até 690 px, mantendo o texto em HTML na metade inferior. | Mesmo conteúdo e CTA no fallback. |
| `public/home/orei-wordmark.svg` | Vetor desenhado para o projeto, com lettering e bola coroada próprios. | Caixa de 352 × 176, 742 B | 2:1 na marca e nas cartas do Pareamento Rápido. | Nome e descrição do logotipo no atributo `alt` do cabeçalho. |
| `public/home/orei-mark.svg` e `orei-icon-{192,512}.png` | Símbolo de autoria do projeto, rasterizado com Sharp para o manifesto e ícone da aplicação. | 450 B no SVG. PNGs de 192 × 192 e 512 × 512, 4.318 B e 15.562 B. | Símbolo central com margem para máscara. | O manifesto mantém o nome O REI em texto. |
| `public/shop/*.webp` | Iconografia gerada com ImageGen para O REI e recortada com Sharp a partir de uma prancha de 4 × 5. | 19 WebPs de 288 × 192, 68.260 B ao todo. | Objeto central 3:2, com `loading="lazy"` e `decoding="async"` quando a Loja monta o catálogo. | `alt=""` ao lado do texto do produto. A proporção e o ícone de fallback permanecem em falha. |
| `public/home/debut-tunnel.webp` | Túnel ficcional gerado com ImageGen para O REI. | 1200 × 675, 27.084 B | Gol central e luz baixa, com gradiente sob o texto. Requisitado pela abertura da estreia 3D. | Fundo azul-escuro, objetivo e ação em HTML. |
| `public/home/trophy.webp` | Troféu ficcional recortado da prancha de ícones gerada para O REI. | 240 × 240, 6.760 B | Bola dourada com louros centralizada. Requisitada na celebração de título confirmado. | Ícone de taça com falha de imagem. Título e competição permanecem em texto. Acesso usa uma seta. |
| `NarrativePortrait` em `components/narrative-person.tsx` | Desenho vetorial do projeto. Tons de pele, cortes e roupas vêm do avatar salvo do NPC. | SVG inline de 40 × 40 px, sem requisição de imagem. | Retrato central dentro de caixa de 44 px nas cenas e nos vínculos. | Iniciais para avatar ausente ou desconhecido. Nome e ocupação ficam em texto. |
| `public/fonts/Anton-Regular.ttf` | Anton, SIL OFL 1.1. Licença em `public/fonts/Anton-OFL.txt`. | 170.812 B | Carregada quando a manchete é usada. `font-display: swap`, seguida de Arial Narrow e sem serifa no fallback. | Manchete continua sendo texto. |

A home só requisita o recorte escolhido. O estádio tem prioridade alta e não é pré-carregado nas outras entradas. As versões WebP foram recortadas e codificadas com o Sharp já disponível entre as dependências do projeto. Nenhuma biblioteca de execução foi adicionada.

## Origem da arte

As instruções de geração pediram um túnel noturno vazio em perspectiva central, com luz âmbar baixa, e uma prancha de símbolos dourados isolados sobre azul-escuro para o catálogo e o troféu. Ambas pediram composições ficcionais, sem marcas, clubes reais, letreiros ou fotos fornecidas por terceiros.

Os derivados usados anteriormente para marca e catálogo ficam no histórico do projeto, com origem anterior sem comprovação localizada. As telas e o manifesto usam agora as referências desta tabela.
