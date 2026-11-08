# Arena arcade dos minijogos

A apresentação compartilhada está em `components/minigame-arena.tsx` e `components/minigame-arcade.css`. O treino, o laboratório e as decisões da carreira montam esse mesmo componente. As regras, sementes, dificuldade, tempos e resultados permanecem no motor existente. O visual usa campo verde escuro, linhas de jogo, ouro para decisões e sinais de erro legíveis também em texto.

| Jogo | Leitura visual |
| --- | --- |
| Código da prancheta | Quadro tático, código grande e etapa no cabeçalho |
| Copos embaralhados | Cones de treino, bola destacada e revelação do cone escolhido |
| Marca vermelha | Linha de chute e marcador com posição final no resultado |
| Labirinto | Rota de gramado até o gol, grade ajustável à largura |
| Jogo da Velha | Duelo verde/vermelho e linha vencedora iluminada |
| Pareamento rápido | Cartas de equipamentos com nomes acessíveis e chances restantes |
| Quebra-cabeça | Peças sobre prancheta verde com números legíveis |
| Duelo com o goleiro | Boca do gol, três cantos e pista do goleiro preservada |
| Escolha da chuteira | Armários, escolha destacada, revelação vazia e ações distintas |
| Passe entre linhas | Campo, corredor livre, atacante, defensores e tentativas |
| Mapa de pressão | Grade de fases rumo à taça e quadrado de conclusão |
| Zona de ouro | Janela dourada de decisão, distinta da marca vermelha |
| Rastrear a bola | Jogadores em campo e posse destacada |

Assets PixelLab locais: `public/minigames/arcade-ball.png` (bola compartilhada), `arcade-cone.png` (cones), `arcade-boot.png` (chuteira), `arcade-goal.png` (gol do labirinto, goleiro e cartas), `arcade-glove.png`, `arcade-star.png`, `arcade-trophy.png`, `arcade-target.png` (cartas), `arcade-keeper.png`, `arcade-player-green.png` e `arcade-player-red.png`. A imagem de O REI nas cartas usa `public/o-rei-logo.png`, já existente no projeto. As marcações de campo, cores da grade, brilhos e a animação da bola sob o cone foram feitas em CSS. Todos os assets usados pelo jogo são locais.

Segunda revisão: cartas esportivas ilustradas, goleiro e atletas próprios, gol maior, bola puxada para baixo do cone, X verde, mapa multicolorido, tabuleiro do labirinto com gol ilustrado e controle de passe mais alto na tela pequena. Os efeitos de brilho são curtos e respeitam movimento reduzido. Nenhuma regra, dificuldade, tempo ou probabilidade foi alterada.

Terceira revisão após avaliação do laboratório: removida a linha sob os cones; cartas de luva e bullseye substituídas por `arcade-glove-v2.png` e `arcade-target-v3.png`; peças do Quebra-cabeça voltaram ao preto com borda verde; Duelo com o goleiro voltou ao gol reto construído em CSS e recebeu `arcade-keeper-v2.png`. Passe entre linhas usa `arcade-jersey-red.png` e `arcade-jersey-green-v4.png`, bustos gerados no PixelLab. O número de cada camisa é texto HTML escolhido de forma determinística pela semente e pelo índice do atleta. Os sprites anteriores permanecem no diretório apenas como histórico local e não são carregados nessas arenas.

Quarta revisão: Rastrear a bola recuperou os jogadores esquemáticos anteriores aos sprites; a mecânica e a sequência de posse foram preservadas. Pareamento rápido usa a estrela limpa `arcade-star-v2.png` e o alvo concêntrico `arcade-target-v3.png`, ambos gerados no PixelLab. Passe entre linhas continua com os bustos e números variáveis.

Validação: `npm run typecheck`, `npm test` e `npm run build:local` passaram. `scripts/browser-arcade-review.mjs` percorre tutorial, arena e pausa dos 13 jogos em desktop e tela de 390 × 700 px, verificando ausência de rolagem horizontal. `scripts/browser-arcade-results.mjs` concluiu uma tentativa de cada um dos 13 jogos no navegador, verificando o resultado e a ausência de “0 erros” contraditório. `scripts/browser-cups.mjs` confirma embaralhamento e conclusão com mouse e toque. `scripts/browser-arcade-visual.mjs` confere carregamento dos assets, oito cores distintas no mapa e visibilidade da ação de passe em celular. As regras e os limites de cada modalidade são verificados por `scripts/verify-minigame-system.mjs`.

Integração na carreira verificada no navegador: `scripts/browser-worlds.mjs` concluiu oito partidas de Copa do Mundo e sete de Super Mundial; `scripts/browser-career.mjs` concluiu 22 temporadas, 68 interações com minijogos, recarga de save e aposentadoria sem erro de página.

O resultado de uma decisão sem acerto mostra “Tentativa sem acerto” em vez de “0 erros”. As tentativas existentes e o save da carreira continuam usando o mesmo formato.
