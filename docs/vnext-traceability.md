# O REI vNext — rastreabilidade em 16/11/2026

Fonte de requisitos: `INSTRUCOES-IA-JOGO-COMPLETO-V2.md`, Parte A. A Parte C contém exemplos e parâmetros propostos. O guia Railway é referência de experiência demonstrativa. Esta matriz foi conferida contra o código local da branch `rea-maggio-games-n-features`; a interface ainda usa o envelope v8 como fonte de verdade. `accepted` exige regra executada e teste aplicável; `integrated` significa fluxo no jogo com lacuna de aceite v2; `prototype` significa contrato ou demonstração parcial; `not_started` significa ausência de implementação verificada. Nenhuma linha `prototype` deve ser exibida como funcionalidade pronta.

| ID | Estado | Código atual / evidência | Lacuna e dependências | Caso de teste de aceite |
|---|---|---|---|---|
| REV-02 | prototype | `app/page.tsx`, `components/minigame-arena.tsx` | Redesenho moderno e 3D real ausentes; depende de UI e prova 3D | Career completa no novo visual, com especial 3D jogável |
| INI-01 | integrated | `app/page.tsx`, `game/onboarding.ts`, `game/avatar.ts`, `game/types.ts` | Peneira, base e identidade persistem; falta avaliação visual final do avatar 3D | Dois desempenhos de peneira promovem, com histórias e bônus distintos |
| INI-02 | integrated | `app/page.tsx`, `components/special3d-scene.tsx` | Estreia jogável integrada; o avatar/cena ainda têm qualidade de protótipo | Erro na estreia não interrompe carreira nem gera gol |
| CAL-01 | integrated | `game/calendar-career.ts`, `game/calendar-fixtures.ts`, `components/season-calendar.tsx` | Datas, fixtures e pausa mensal funcionam no fluxo v8; ainda falta fonte de verdade v9 única | Mês e competições corretos após salvar/recarregar |
| CAL-02 | integrated | `game/calendar-budget.ts`, `game/calendar-career.ts` | Orçamento anual e evento social existem; faltam continuações urgentes completas | 1 social, 0–2 dilemas, 0–3 esportivos por temporada comum |
| ESP-01 | integrated | `game/engine.ts`, `game/competition-rules.ts` | Fixture datado e contribuição por partida; depende de CAL-01 | Mesma seed gera tabela e placares estáveis |
| ESP-02 | integrated | `game/calendar-career.ts`, `game/calendar-fixtures.ts` | Oportunidades ligadas a partidas datadas; falta cobertura visual de todas as competições | Eliminado antes da final não recebe desafio final |
| ESP-03 | integrated | `game/match-moments.ts`, `game/calendar-career.ts`, `app/page.tsx` | Resultado normal altera fixture antes da taça; falta fonte única v9 para todas as decisões legadas | Gol de empate altera placar, não concede título imediato |
| MIN-01 | integrated | `game/minigames.ts`, `components/minigame-arena.tsx` | Seleção/contexto curto e retorno ao fixture; depende de ESP-03 | Controle real e desfecho único em treino e carreira |
| MIN-3D-01 | integrated | `components/special3d-scene.tsx`, `app/page.tsx`, `game/calendar-career.ts` | Final datada elegível e estreia abrem cena WebGL2; falta acabamento visual, validação física em aparelho real e fluxo v9 único | Cena especial é aberta por fixture elegível e volta ao evento correto |
| MIN-3D-02 | prototype | `game/special3d.ts`, `components/special3d-scene.tsx` | Quatro templates têm regras próprias no diretor; avatar procedural e animações provisórias ainda exigem avaliação visual e acabamento | Avatar reconhecível, quatro famílias e resultado aplicado ao placar da partida |
| MIN-3D-03 | integrated | `game/special3d.ts`, `game/calendar-career.ts`, `scripts/verify-special3d.mjs` | Snapshot, duas tentativas, checkpoint e fixture datado; falta transação v9 única e validação de todas as saídas | Recarregar não troca seed nem concede tentativa/recompensa extra à carreira |
| MIN-3D-04 | prototype | `components/special3d-scene.css`, `scripts/browser-special3d.mjs` | Qualidade baixa e controles existem na prova; faltam áudio, aparelhos reais, memória e revisão visual | Mobile de referência mantém 3D, ≥30 FPS e entrada ≤100 ms medidos |
| SOC-01 | integrated | `game/social-life.ts`, `components/social-scene.tsx`, `game/calendar-career.ts` | NPC e cena anual persistem; variedade de templates e arcos ainda é limitada | Pessoa reaparece com mesmo ID/nome e histórico |
| SOC-02 | integrated | `game/relationships.ts`, `components/life-panel.tsx` | Estágios, acordos e histórico persistem; ampliar consequências de longo prazo | Relação muda por regras e mantém memória entre temporadas |
| SOC-03 | integrated | `game/family-life.ts`, `components/family-arrival.tsx`, `components/life-panel.tsx` | Filhos, planos datados, custos e legado existem; faltam arcos familiares completos | Término preserva filhos e obrigações |
| MEN-01 | integrated | `game/mental-public.ts`, `game/career-mental.ts`, calendário | Felicidade e recuperação mensal ligadas aos eventos de carreira | Duas taças no mês geram +16 uma vez, inclusive ao pular a comemoração e recarregar (`scripts/browser-mental-trophy.mjs`) |
| MEN-02 | integrated | `game/mental-public.ts`, `components/mental-public-panel.tsx` | Efeitos concorrentes, datas e mitigação visíveis | Pressão expira e revela euforia ainda ativa |
| MEN-03 | integrated | `game/career-mental.ts`, `game/special3d-backup.ts`, desafios normais e cena 3D | Quatro competências por posição, congeladas em campo e na estreia nova. Estreias salvas antes dessa mudança preservam os valores originais. | FIN80 → FIN83, resistência intacta e os mesmos valores após recarga e exportação/importação nas três posições; estreia aberta no Chrome com os valores da promoção |
| MID-01 | integrated | `game/mental-public.ts`, decisões datadas e painel | Quatro eixos, cinco escolhas e histerese | Duas alterações por escolha no máximo, sem efeito esportivo |
| MID-02 | integrated | `game/mental-public.ts`, fechamento mensal e painel | Fama, audiência e confiança separadas | Fama 70 → 74 e audiência 1.000.000 → 896.490 |
| MID-03 | integrated | `game/career-mental.ts`, mídia e extrato | Incidentes ficcionais e custo limitado ao compromisso prévio | Resposta, recarga e cobrança única dentro do teto |
| OPT-01 | prototype | `game/vnext.ts` reserva comando `PLACE_BET` | Atividades opcionais, limites, conteúdo por idade e UI; depende de economia/calendário | Aposta fictícia usa carteira e resolve uma vez |
| COP-01 | integrated | `game/world-tournaments.ts`, `game/engine.ts` Copa de 48 | Adaptação ao calendário v2 e momentos 3D; depende de ESP-03/CAL-01 | Convocação, eliminação e retorno ao clube sem duplicar título |
| LOJ-01 | integrated | `game/economy.ts`, `components/career-shop.tsx` | Cobranças mensais, estados emocionais e compra atômica; depende de TEC-02/MEN | Compra e recorrência aparecem uma vez no extrato |
| LEG-01 | integrated | `components/career-retrospective.tsx` | História pessoal e base, derivados de dados reais; depende de SOC/INI | Legado após aposentadoria preserva passagens e família |
| LEG-02 | not_started | Sem catálogo verificado de comparação real | Referências com fonte/data/escopo; depende de LEG-01 | Referência sem fonte não exibe número real |
| UI-01 | integrated | `app/page.tsx`, `components/season-calendar.tsx`, `components/life-panel.tsx`, CSS do jogo | Calendário, Vida, Loja e Legado estão no hub; revisão visual completa ainda pendente | Navegação mobile/teclado sem sair da carreira |
| TEC-01 | prototype | `game/types.ts`, `game/vnext.ts` novo contrato | Integrar modelo vNext ao fluxo; depende de migração e fixtures | Runtime rejeita IDs duplicados e estado inválido |
| TEC-02 | prototype | `game/persistence.ts`, `game/vnext.ts` | Reduzir comandos de UI e persistir antes da animação; depende de TEC-01 | Clique duplo/reload aplica um resultado e um crédito |
| CAR-01 | integrated | `game/engine.ts`, `game/salary.ts`, `game/career-history.ts` | Mercado por data e segmentos de clube; depende de CAL-01 | Oferta travada após reload, transferência registra passagem |
| CAR-02 | integrated | `Player.clubIdolatry`, `game/career-history.ts` | Eventos sociais/esportivos e legado pessoal integrados; depende de SOC | Permanência e título elevam idolatria uma vez |
| CAR-03 | integrated | `game/match-moments.ts`, `game/calendar-career.ts`, `game/engine.ts` | Minutos e lesão entram na elegibilidade por fixture; suspensão e recuperação datada completa ainda pendentes | Lesionado não recebe momento elegível |
| CAR-04 | integrated | `game/engine.ts`, `components/career-retrospective.tsx` | Pontuação v2 e história pessoal separadas; depende de SOC/LEG | Só título registrado entra na pontuação |
| CAR-05 | integrated | `shouldRetire`, tela legacy em `app/page.tsx` | Despedida datada e encerramento do comando; depende de CAL/LEG | Carreira aposentada bloqueia avanço e conserva save |
| ENT-02 | prototype | Testes atuais, `scripts/verify-vnext-foundation.mjs`, `scripts/verify-special3d.mjs`, `docs/special3d-proof.md` | Validação integral da carreira v2 e especial 3D aceito; depende de todos os sistemas | Carreira inteira sem mocks de vitória, sem placeholders obrigatórios |

## Evidência do checkpoint

- `npm run typecheck`, `npm test`, `npm run build:local` e lint passaram antes da revisão final deste checkpoint; repetir após as últimas edições.
- A suíte v8 percorre mais de 18 mil verificações; os regulamentos cobrem 33 países; há 13 minijogos com verificações específicas e 720 trajetórias de OVR.
- `game/vnext.ts` e `game/persistence.ts` agora fornecem uma arquitetura paralela com validação, IDs, seed por domínio, comando idempotente, checksum e backup. Isto **não** torna o vNext integrado à UI.
- O teste de navegador `scripts/browser-career.mjs` concluiu uma carreira v8 até a aposentadoria: 26 temporadas, 80 interações com minijogos, duas transferências, recarga de save, compra, exportação PNG e nenhum erro de página. Saídas ficaram na pasta temporária, fora do repositório.
- `app/page.tsx` agora usa o calendário datado e fixtures reais dentro do fluxo v8. O vNext só avança para `integrated` quando essa tela usar os comandos v9 persistidos como fonte única.

## Próximas fatias de implementação

1. Contratos, matriz e teste de migração v8 → vNext.
2. Tornar o calendário datado já integrado ao v8 fonte única no v9.
3. Ligar redutores de evento/momento à UI e garantir recompensa única.
4. Economia mensal, loja e mercado ligados ao ledger.
5. Sistemas sociais e mentais com migrações posteriores.
6. Concluir e validar as quatro famílias 3D, avatar final e integração por fixture.

Cada etapa deve fechar com testes, inspeção no navegador e atualização desta matriz. O rastreamento de execução pode ficar em `docs/vnext-progress.md`, com etapa atual, decisão, arquivos, testes, riscos e próximo comando; criar esse arquivo quando iniciar a próxima etapa.
