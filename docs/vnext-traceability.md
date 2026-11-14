# O REI vNext — rastreabilidade em 13/11/2026

Fonte de requisitos: `INSTRUCOES-IA-JOGO-COMPLETO-V2.md`, Parte A. A Parte C contém exemplos e parâmetros propostos. O guia Railway é referência de experiência demonstrativa. Esta matriz foi conferida contra a branch `rea-maggio-games-n-features` em `e3af8e0` mais as mudanças locais deste checkpoint. `accepted` significa que há regra executada e teste aplicável; `integrated` significa que há fluxo no jogo, mas falta aceite v2; `prototype` significa contrato ou demonstração parcial; `not_started` significa que não há implementação verificada. Nenhuma linha `prototype` deve ser exibida como funcionalidade pronta.

| ID | Estado | Código atual / evidência | Lacuna e dependências | Caso de teste de aceite |
|---|---|---|---|---|
| REV-02 | prototype | `app/page.tsx`, `components/minigame-arena.tsx` | Redesenho moderno e 3D real ausentes; depende de UI e prova 3D | Career completa no novo visual, com especial 3D jogável |
| INI-01 | prototype | `app/page.tsx` criação, `game/types.ts` | Avatar editável, peneira e base separada; depende de avatar, save | Dois desempenhos de peneira promovem, com histórias e bônus distintos |
| INI-02 | not_started | `app/page.tsx` começa no clube | Estreia 3D; depende de INI-01 e MIN-3D | Erro na estreia não interrompe carreira nem gera gol |
| CAL-01 | prototype | `game/engine.ts` simula temporada inteira, `SeasonResult.calendar` | Datas, fixtures e pausa mensal; depende de TEC-01/02 | Mês e competições corretos após salvar/recarregar |
| CAL-02 | not_started | `game/career-events.ts` eventos por temporada | Orçamento de cena social/dilemas/momentos; depende de CAL-01 e SOC-01 | 1 social, 0–2 dilemas, 0–3 esportivos por temporada comum |
| ESP-01 | integrated | `game/engine.ts`, `game/competition-rules.ts` | Fixture datado e contribuição por partida; depende de CAL-01 | Mesma seed gera tabela e placares estáveis |
| ESP-02 | prototype | `game/engine.ts` finais elegíveis | Decisão ligada a partida e data, sem final artificial; depende de ESP-01 | Eliminado antes da final não recebe desafio final |
| ESP-03 | prototype | `app/page.tsx` resolução de final; `game/vnext.ts` contrato | Aplicar resultado ao placar de fixture antes da taça; depende de ESP-01 e TEC-02 | Gol de empate altera placar, não concede título imediato |
| MIN-01 | integrated | `game/minigames.ts`, `components/minigame-arena.tsx` | Seleção/contexto curto e retorno ao fixture; depende de ESP-03 | Controle real e desfecho único em treino e carreira |
| MIN-3D-01 | prototype | `components/special3d-scene.tsx`, `app/page.tsx`; cena WebGL2 de treino, sem efeito na carreira | Fluxo jogável existe em prova técnica; falta produção visual e entrada em finais/estreia | Cena especial é aberta por fixture elegível e volta ao evento correto |
| MIN-3D-02 | prototype | `game/special3d.ts`, `components/special3d-scene.tsx` | Uma família, avatar geométrico provisório, adversários simples e sem animações finais; falta diretor de quatro cenas | Avatar reconhecível, quatro famílias e resultado aplicado ao placar da partida |
| MIN-3D-03 | prototype | `game/special3d.ts`, `scripts/verify-special3d.mjs` | Snapshot, duas tentativas e checkpoint de prova; falta comando idempotente de fixture e save exportável | Recarregar não troca seed nem concede tentativa/recompensa extra à carreira |
| MIN-3D-04 | prototype | `components/special3d-scene.css`, `scripts/browser-special3d.mjs` | Qualidade baixa e controles existem na prova; faltam áudio, aparelhos reais, memória e revisão visual | Mobile de referência mantém 3D, ≥30 FPS e entrada ≤100 ms medidos |
| SOC-01 | not_started | `game/career-events.ts` tem eventos leves | NPC persistente, cena anual, memória; depende de CAL-01 e TEC-01 | Pessoa reaparece com mesmo ID/nome e histórico |
| SOC-02 | not_started | Sem relação persistente em `CareerState` | Estágios/acordos; depende de SOC-01 | Relação muda por regras e mantém memória entre temporadas |
| SOC-03 | not_started | Loja tem item `familia`, sem filhos | Filhos, guarda, presença e cronologia; depende de SOC-02 | Término preserva filhos e obrigações |
| MEN-01 | not_started | `Player.form` é métrica esportiva | Felicidade separada e recuperação mensal; depende de CAL-01 | Taças no mesmo mês respeitam teto sem duplicar |
| MEN-02 | not_started | `game/vnext.ts` reserva `emotionalEffects` | Prioridade e validade de moods; depende de MEN-01 | Mood de maior prioridade expira e revela o anterior |
| MEN-03 | not_started | `game/overall.ts` atributos base | Modificadores temporários sem alterar base; depende de MEN-02 | Bônus soma uma vez e não modifica resistência indevidamente |
| MID-01 | not_started | Fame existe, personalidade não | Eixos e rótulos; depende de SOC-01 | Escolha altera no máximo eixos previstos, persiste |
| MID-02 | prototype | `Player.fame`; `game/vnext.ts` reserva imagem | Seguidores e confiança separados; depende de MID-01 | Fama e seguidores podem divergir sem alterar OVR |
| MID-03 | not_started | Eventos de imprensa leves | Incidentes, respostas e consequências persistentes; depende de MID-02 e SOC-02 | Incidente volta depois sem reemitir recompensa |
| OPT-01 | prototype | `game/vnext.ts` reserva comando `PLACE_BET` | Atividades opcionais, limites, conteúdo por idade e UI; depende de economia/calendário | Aposta fictícia usa carteira e resolve uma vez |
| COP-01 | integrated | `game/world-tournaments.ts`, `game/engine.ts` Copa de 48 | Adaptação ao calendário v2 e momentos 3D; depende de ESP-03/CAL-01 | Convocação, eliminação e retorno ao clube sem duplicar título |
| LOJ-01 | integrated | `game/economy.ts`, `components/career-shop.tsx` | Cobranças mensais, estados emocionais e compra atômica; depende de TEC-02/MEN | Compra e recorrência aparecem uma vez no extrato |
| LEG-01 | integrated | `components/career-retrospective.tsx` | História pessoal e base, derivados de dados reais; depende de SOC/INI | Legado após aposentadoria preserva passagens e família |
| LEG-02 | not_started | Sem catálogo verificado de comparação real | Referências com fonte/data/escopo; depende de LEG-01 | Referência sem fonte não exibe número real |
| UI-01 | prototype | `app/page.tsx`, CSS do jogo | Hub moderno integrado com calendário, Vida, Loja e Legado; depende de domínio mensal | Navegação mobile/teclado sem sair da carreira |
| TEC-01 | prototype | `game/types.ts`, `game/vnext.ts` novo contrato | Integrar modelo vNext ao fluxo; depende de migração e fixtures | Runtime rejeita IDs duplicados e estado inválido |
| TEC-02 | prototype | `game/persistence.ts`, `game/vnext.ts` | Reduzir comandos de UI e persistir antes da animação; depende de TEC-01 | Clique duplo/reload aplica um resultado e um crédito |
| CAR-01 | integrated | `game/engine.ts`, `game/salary.ts`, `game/career-history.ts` | Mercado por data e segmentos de clube; depende de CAL-01 | Oferta travada após reload, transferência registra passagem |
| CAR-02 | integrated | `Player.clubIdolatry`, `game/career-history.ts` | Eventos sociais/esportivos e legado pessoal integrados; depende de SOC | Permanência e título elevam idolatria uma vez |
| CAR-03 | prototype | `Player.injuries`, `game/engine.ts` | Disponibilidade por fixture, suspensão e recuperação datada; depende de ESP-01/CAL-01 | Lesionado não recebe momento elegível |
| CAR-04 | integrated | `game/engine.ts`, `components/career-retrospective.tsx` | Pontuação v2 e história pessoal separadas; depende de SOC/LEG | Só título registrado entra na pontuação |
| CAR-05 | integrated | `shouldRetire`, tela legacy em `app/page.tsx` | Despedida datada e encerramento do comando; depende de CAL/LEG | Carreira aposentada bloqueia avanço e conserva save |
| ENT-02 | prototype | Testes atuais, `scripts/verify-vnext-foundation.mjs`, `scripts/verify-special3d.mjs`, `docs/special3d-proof.md` | Validação integral da carreira v2 e especial 3D aceito; depende de todos os sistemas | Carreira inteira sem mocks de vitória, sem placeholders obrigatórios |

## Evidência do checkpoint

- `npm run typecheck`, `npm test` e `npm run build:local` passaram antes de editar.
- O teste v8 percorre 18.556 verificações; os regulamentos cobrem 33 países; há 13 minijogos com 3.358 verificações específicas e 720 trajetórias de OVR.
- `game/vnext.ts` e `game/persistence.ts` agora fornecem uma arquitetura paralela com validação, IDs, seed por domínio, comando idempotente, checksum e backup. Isto **não** torna o vNext integrado à UI.
- O teste de navegador `scripts/browser-career.mjs` concluiu uma carreira v8 até a aposentadoria: 26 temporadas, 80 interações com minijogos, duas transferências, recarga de save, compra, exportação PNG e nenhum erro de página. Saídas ficaram na pasta temporária, fora do repositório.
- `app/page.tsx` ainda usa o fluxo anual v8. O vNext só avança para `integrated` quando essa tela usar os comandos persistidos e fixtures reais.

## Ordem sugerida de commits pequenos, sem criar commits neste checkpoint

1. Contratos, matriz e teste de migração v8 → vNext.
2. Fixtures e calendário datados com save vNext ativo.
3. Redutores de evento/momento ligados à UI e recompensa única.
4. Economia mensal, loja e mercado ligados ao ledger.
5. Sistemas sociais e mentais com migrações posteriores.
6. Prova 3D isolada, depois fatia vertical 3D integrada.

Cada etapa deve fechar com testes, inspeção no navegador e atualização desta matriz. O rastreamento de execução pode ficar em `docs/vnext-progress.md`, com etapa atual, decisão, arquivos, testes, riscos e próximo comando; criar esse arquivo quando iniciar a próxima etapa.
