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
| `public/home/orei-wordmark.webp` | Derivado reduzido do logo já versionado de O REI. A origem anterior à inclusão em Git não possui licença separada localizada. | 352 × 176, 6.418 B | 2:1 declarado no cabeçalho de `Brand`. Carregamento padrão. O PNG anterior permanece nas referências do manifesto e ícones. | Nome e descrição do logotipo no atributo `alt`. |
| `public/shop/*.png` | Arte legada do catálogo, adicionada em `baa28e7`. Autoria e licença específica não foram localizadas. | 19 PNGs de 288 × 192, 166.615 B ao todo. | Recorte central 3:2, `loading="lazy"` e `decoding="async"`, quando a Loja monta o catálogo. | `alt=""` ao lado do nome e descrição do produto. O espaço mantém 3:2 e o fundo permanece se a imagem falhar. |
| `public/fonts/Anton-Regular.ttf` | Anton, SIL OFL 1.1. Licença em `public/fonts/Anton-OFL.txt`. | 170.812 B | Carregada quando a manchete é usada. `font-display: swap`, seguida de Arial Narrow e sem serifa no fallback. | Manchete continua sendo texto. |

A home só requisita o recorte escolhido. O estádio tem prioridade alta e não é pré-carregado nas outras entradas. As versões WebP foram recortadas e codificadas com o Sharp já disponível entre as dependências do projeto. Nenhuma biblioteca de execução foi adicionada.

## Próximas imagens

- **Túnel de estreia.** Usar a mesma direção de luz do estádio, espaço sem letreiros e bordas livres para o HUD. Carregar ao abrir a estreia. O campo continua sendo referência quando a arte faltar.
- **Retratos ficcionais.** Usar a identidade persistente dos personagens como referência. Reservar o contorno de rosto e o enquadramento para telas pequenas. Manter o nome ao lado do retrato e as iniciais como alternativa.
- **Loja.** Trabalhar na proporção 3:2, com objeto legível sobre fundo escuro. Registrar a origem de cada substituição antes de publicar.
- **Troféus.** Criar peças originais ligadas ao tipo de conquista, com espaço reservado. Nome, competição e ano continuam em texto e funcionam se a imagem não carregar.
