# Prova técnica 3D de O REI

**Estado: prototype. MIN-3D-01..04 e ENT-02 não foram aceitos.** A cena está acessível pelo centro de treino e por uma final datada elegível na carreira. Nesse caso, o gesto físico resolve o fixture por um adaptador validado; outras intervenções continuam usando os 13 minijogos normais. Uma partida marcada `requiresPlayable` não recebe vitória automática.

## Fontes e decisão técnica

- `INSTRUCOES-IA-JOGO-COMPLETO-V2.md`, Parte A §5.1–5.5: contrato de produto e portão de aceite. A Parte C é exemplo de configuração.
- [Guia V2 publicado](https://guia-production-d2e9.up.railway.app/#prototipo): direção de apresentação e hierarquia, explicitamente uma demonstração; nenhum código ou recurso do guia foi copiado.
- Código existente em `components/minigame-arena.tsx`, `game/minigame-engine.ts`, `game/minigame-context.ts`, `app/page.tsx`, `game/types.ts`, `game/engine.ts` e `game/persistence.ts` define o estado real da carreira v8.

O renderizador escolhido é **Three.js 0.187 / WebGL2** por funcionar com o React 19, Next 16 e Vite 8 já presentes, ter controle direto sobre câmera, geometria, materiais e timestep, e não impor outra arquitetura de UI. Licença [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE). `React.lazy` carrega `components/special3d-scene.tsx` somente ao abrir a cena. Sem WebGL2 há incompatibilidade explícita; não aparece opção de simular sucesso.

## O que a prova realmente executa

- Campo, baliza de 7,32 × 2,44 m, bola de raio 0,11 m, atletas com hierarquia de ossos e materiais definidos por `AvatarSpec`, câmera em perspectiva, luz e sombras na qualidade alta.
- Passe e chute por arrasto iniciado na bola, com câmera congelada durante o gesto; direção convertida por raio da câmera até o plano de alvo, força pelo comprimento e curva pelo desvio. Controles de direção/força e teclado executam o mesmo motor. A força é limitada.
- Passo físico fixo de 1/120 s com render interpolado, gravidade, quique, atrito e efeito. Defensor e bloqueador têm trajetórias curtas determinísticas. Recepção/interceptação, bloqueio, goleiro com reação e deslocamento finitos, trave, gol e fora têm causas geométricas testáveis. O jogo não escolhe o resultado após o gesto.
- No máximo duas tentativas, com placar/minuto congelados. A semente do lance usa domínio `special3d`, temporada e ID estável, sem consumir a sequência aleatória da loja ou de eventos. `MatchMomentResult` v1 inclui `momentId`, `fixtureId`, tentativas, ações, variação de placar, autor do gol quando aplicável, desfecho e data. Checkpoint v1 salvo durante voo e nas transições; recarga pausa antes de continuar. Replay reproduz até 2 s de quadros físicos recentes e tem botão para pular; após recarregar durante o replay, a jogada permanece salva, mas os quadros visuais anteriores não são reconstruídos.
- Pausa na perda de foco, aba oculta, rotação e `pointercancel`. Qualidade baixa mantém a cena 3D, reduz sombras, torcida e resolução. Texto comunica os desfechos e o áudio permanece opcional/não implementado.
- Existe também um fluxo experimental próprio para goleiro, com reposição e defesa. Ele ainda precisa de calibração visual e teste físico antes de ser considerado concluído.

### Atualização: modelo, bola e laboratório

- O modelo aprovado e os clipes escolhidos são usados na cena; os dois clipes de domínio foram retirados temporariamente da cena a pedido do usuário, mas continuam disponíveis no laboratório. `public/models/bola-futebol.glb` é a bola com painéis. Os 13 GLBs de animação e a bola somam 2.960.304 bytes em disco, sem compressão de transporte. A bola foi criada para o projeto; os movimentos Mixamo foram fornecidos pelo usuário. As condições de uso e distribuição dos recursos Mixamo ainda devem ser verificadas antes de publicação; não se presume uma licença específica.
- O laboratório `preview/laboratorio-animacoes.html` permite examinar os movimentos com trajetórias visuais da bola; essas trajetórias são demonstrações e não substituem a física da partida.
- A cena espera as animações carregarem antes de iniciar ou retomar a jogada. As matrizes do esqueleto são atualizadas antes de calcular o contato com o chão; treze clipes são amostrados em posições e rotações de partida. No passe, chute e cabeceio, a bola aguarda o ponto de contato medido no clipe antes de seguir o motor físico; o intervalo sobrevive ao checkpoint. A precisão visual do contato com pés, cabeça e mãos ainda requer revisão do usuário.
- O checkpoint da cena é armazenado no navegador separado do envelope da carreira. A exportação e a sincronização manual de conta incluem o checkpoint da partida ou estreia pendente; a importação valida o vínculo com a carreira e restaura o lance. Um backup portátil anterior à troca fica recuperável no jogo. A validação da sincronização foi realizada com endpoint simulado, sem acesso a produção.
- Na atualização, o teste automatizado de navegador percorreu as quatro famílias em 1365×900 e 390×844 emulado, sem erros de página ou rolagem horizontal. O primeiro canvas levou 4,0 s e 2,6 s respectivamente; feedback de teclado: 38 ms e 35 ms. Os recursos de desenvolvimento totalizaram 9.873.893 bytes no teste, que também alternou qualidade. São resultados de Chrome headless, não medições em celular físico nem revisão visual final do usuário. O build local gerou chunk 3D de 664,71 kB (169,44 kB gzip), sem contar os modelos.
- Os demais números da tabela abaixo são registros anteriores.

## Limites que impedem o aceite

1. A cena carrega o modelo cartoon aprovado pelo usuário, com esqueleto Mixamo e clipes em `public/models/animacoes/`. As cores acompanham atleta e times. Corrida, passe, dois chutes, cabeceio, três comemorações e movimentos de goleiro estão ligados às fases; os domínios estão temporariamente desativados por decisão do usuário. A posição continua controlada pela partida. A sincronização fina de pés e bola, personalização integral e revisão visual do usuário ainda estão pendentes.
2. O diretor e o motor distinguem quatro famílias — passe e chute, triangulação, chute com bloqueio e cruzamento com cabeceio — selecionadas de modo determinístico para novos lances elegíveis da carreira; lances antigos preservam a cena original. A cena e suas transições ainda precisam de revisão visual e calibração de produto em cada família. As trajetórias dos adversários são mínimas; a rede ainda não reage visualmente à bola. A existência de um template testado no domínio não constitui aceite da cena final.
3. Uma final datada elegível já pode receber o resultado 3D no fixture e no placar, com validação do ID, data, desfecho e número de tentativas. A carreira ainda persiste no envelope v8, enquanto o redutor vNext permanece paralelo; falta uma fonte transacional única para todas as partidas, estatísticas e recompensas.
4. Não há áudio, modo assistido de ritmo, contagem regressiva de 3 s na retomada, câmera de replay de produção nem sequência de 20–35 s calibrada. O HUD e o atleta são provisórios; a cena final requer revisão visual do sócio.
5. As medições abaixo vêm de Chrome headless com SwiftShader. Não demonstram 60/30 FPS estáveis em desktop de referência nem memória de GPU. Por decisão do usuário, o teste em celular físico foi adiado para o port. A revisão visual e o portão MIN-3D continuam pendentes.

## Medições e validação

| Medida | Desktop 1365×900 | Viewport móvel 390×844 | Limite da leitura |
|---|---:|---:|---|
| Canvas disponível desde o início do teste de página | 2,6–3,5 s | 2,6–3,5 s | Faixa observada nas quatro famílias; inclui criar carreira e abrir treino |
| Feedback de entrada pelo teclado/toque emulado | 25–38 ms | 25–38 ms | Playwright/SwiftShader headless; repetir em aparelhos reais |
| FPS mostrado na cena | 180 | 180 | rAF do ambiente headless; **não** comprova desempenho real |
| Recursos transferidos no teste de desenvolvimento | até 6,7 MB | até 6,7 MB | Inclui troca de qualidade e recursos Vite; não é o payload crítico comprimido de produção |
| Chunk 3D de produção | 572,73 kB minificado; 145,02 kB gzip | igual | Inclui Three.js; carregado sob demanda |
| CSS 3D de produção | 2,97 kB; 1,08 kB gzip | igual | Sem modelos, animações ou áudio externos |

Os assets incluem o GLB cartoon aprovado, clipes Mixamo fornecidos pelo usuário, geometria de cenário, materiais e números gerados em canvas; não há áudio de produção. Medir novamente o pacote e o desempenho em aparelho físico antes de qualquer aceite.

`npm run typecheck`, `npm test`, `npm run build:local` e lint passaram. `scripts/verify-special3d.mjs` cobre determinismo, templates, checkpoint, limites, dois erros e desfechos causais. `scripts/browser-special3d.mjs` percorreu as quatro famílias de treino até o resultado nos dois viewports; o móvel usou toque emulado. `scripts/browser-career-special3d.mjs` validou abertura por final datada, recarga, gesto e aplicação única ao fixture. Não houve erro de página nem rolagem horizontal. Capturas ficam no diretório temporário `o-rei-special3d`, fora do repositório.

Para repetir o teste visual: iniciar `npm run dev:local` em um terminal e executar `node scripts/browser-special3d.mjs` em outro. Ele usa o Chrome instalado; `O_REI_CHROME_PATH` pode apontar para outro executável Chromium. O script não integra o `npm test` porque exige navegador e localhost.

## Próximo portão

Antes de classificar qualquer MIN-3D como `accepted`: produzir um avatar humano final com animações e contatos completos; revisar e calibrar visualmente as quatro famílias; refinar adversários/rede/replay; unificar a transação de fixture, estatísticas e recompensa no vNext; validar mouse, toque e teclado em dispositivos reais; medir FPS, latência, memória e payload final; obter revisão visual do sócio sobre a cena finalizada. Nenhum desses itens é inferido como concluído pela presença de WebGL2.
