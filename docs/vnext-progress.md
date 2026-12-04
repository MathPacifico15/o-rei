# O REI v2 — estado de execução

Atualizado em 20/11/2026 na branch `rea-maggio-games-n-features`. Fonte de verdade: código e testes, não a demonstração Railway. Consulte também `vnext-traceability.md` e `special3d-proof.md`.

## Etapa atual

- Em 20/11/2026, o usuário considerou o passo 1 encerrado e autorizou iniciar o passo 2. A revisão em celular físico permanece adiada para o port; isso não altera por si só os estados técnicos da matriz MIN-3D.
- No passo 2, o calendário mantém a sequência de comandos ao retomar saves antigos. Placar, campanhas e estatísticas usam os gols da prorrogação, com pênaltis separados. Conclusões repetidas reaproveitam o resultado gravado. O Prompt 08 liga as intervenções às partidas da edição: até oito na Copa e sete no Super Mundial. Veja a [Copa no calendário datado](world-cup-moment-budget.md).
- A gravação da carreira e do lance 3D usa bloqueio entre abas quando o navegador oferece Web Locks. A comparação com a versão lida também detecta gravações anteriores, mas navegadores sem Web Locks não garantem atomicidade entre abas.
- A carreira jogável continua no envelope v8. Calendário datado, fixtures, social, família e estreia foram adicionados incrementalmente ao fluxo principal.
- `game/vnext.ts` e seu envelope v9 são uma arquitetura paralela com migração e comandos testados. A tela principal ainda não despacha seus comandos, portanto o v9 não está aceito como fonte única.
- Treze minijogos normais permanecem jogáveis; as quatro famílias especiais WebGL2 estão disponíveis na carreira para novos lances elegíveis. Continuam protótipo até a revisão visual e os demais critérios de produto. O usuário adiou o teste em celular físico para o port.
- A sincronização manual de conta transporta o checkpoint 3D pendente; a validação foi feita com serviço simulado e não altera produção. A condução em andamento também é persistida.

## Decisões vigentes

- Preservar marca O REI, catálogo de clubes, posições ATA/MEI/GOL, importação/exportação, conta/sync, PWA, Copa de 48 e Super Mundial de 32.
- Uma partida `requiresPlayable` só se resolve por controle jogável. O resultado é vinculado ao fixture e deve ser aplicado uma vez.
- Seeds são separadas por domínio e IDs estáveis impedem ressorteio após recarga.
- Saves antigos conservam contratos, propostas e histórico. Campos sem dados históricos suficientes recebem `legacyUnknown` no v9.
- Não classificar a prova 3D como produto final sem revisão visual do sócio. O teste em celular físico ficará para o port, por decisão posterior do usuário.

## Áreas e arquivos tocados neste checkpoint

- `game/calendar-career.ts`, `game/calendar-fixtures.ts`, `game/world-tournaments.ts`, `game/engine.ts`, `app/page.tsx`: calendário, Copa/Super Mundial, decisão esportiva e fluxo.
- `game/social-life.ts`, `game/relationships.ts`, `game/family-life.ts`, `components/social-scene.tsx`, `components/life-panel.tsx`: pessoas, relações e família.
- `game/persistence.ts`, `game/vnext.ts`: migração, backup e reentrada.
- `game/special3d.ts`, `components/special3d-scene.tsx`: prova 3D jogável e checkpoint.
- `scripts/verify-*.mjs`, `scripts/browser-*.mjs`: regressão de domínio e navegador.

## Validação já executada

- `npm run typecheck`, `npm test`, `npm run build:local` e `npm run lint -- --quiet` passaram antes da revisão final deste checkpoint; repetir após qualquer edição posterior.
- `scripts/browser-calendar.mjs`: temporada, recarga, importação/exportação e manifesto PWA em 1365 e 390 px.
- `scripts/browser-arcade-results.mjs`: 13 minijogos até resultado nos dois tamanhos.
- `scripts/browser-salary.mjs`: onze limites de OVR e salários não arredondados.
- `scripts/browser-special3d.mjs`: prova em desktop e viewport móvel emulado; FPS do Chrome headless não representa celular físico.

## Questões abertas e próximo trabalho

1. Tornar os comandos v9 a fonte única da carreira, por fatias, sem trocar placares ou resultados históricos.
2. Completar quatro famílias esportivas 3D, avatar humano final e integração de resultados a fixtures, com revisão visual e medição em aparelhos reais.
3. Expandir continuações sociais urgentes, variedade de arcos e consequências familiares persistentes.
4. Revalidar sincronização remota, fluxo de mercado completo e carreira longa em dispositivos reais.

## Como retomar

Ler `AGENTS.md` aplicável, `git status`, a linha da matriz relacionada à tarefa e apenas os módulos citados nessa linha. Antes de alterar o fluxo, executar os testes de domínio correspondentes. Depois, validar typecheck, testes, build e um percurso no navegador, atualizar esta nota e registrar precisamente o que permanece protótipo.
