# Regras do início de carreira

O módulo puro `game/onboarding.ts` aplica a Parte A §2.1 do documento V2 às carreiras **novas**. Saves antigos não recebem resultados presumidos de peneira ou taças da base.

## Três provas

A peneira possui passe, chute/defesa e domínio/encaixe. O catálogo de rótulos em `trialRules` muda o objetivo por posição: atacante encontra corredor, finaliza e domina; meia distribui, chega à área e orienta o primeiro toque; goleiro repõe, defende e encaixa. O resultado de cada prova é 0–100. As fórmulas de qualidade de cada ação são **originais de O REI**: penalizam distância de faixa/setor e de timing; chute de linha também considera força. A qualidade de goleiro na segunda prova vem de direção e reação de defesa, sem usar potência de chute.

O agregado segue a especificação: `S = round(0,30 × passe + 0,45 × chute + 0,25 × domínio)`. `promotionBand` implementa exatamente as faixas 0–39, 40–69, 70–89 e 90–100. Todos chegam ao profissional. `TrialState` guarda a tarefa, as qualidades, IDs das ações e no máximo duas tentativas. A segunda é opcional e `bestTrial` mantém a maior nota, com desempate a favor da primeira. O mesmo `actionId` não pontua de novo. `parseTrialState` rejeita estado importado corrompido.

O domínio não impõe relógio nem marca resultado sozinho: a UI apresenta tutorial sem tempo, treino livre e controles reais; o alvo de 35–45 s é de experiência e deve ser medido no navegador. O estado serializado é a fonte da retomada.

## Atributos e perfis

Os 12 atributos e o cálculo de OVR por posição em `game/overall.ts` continuam sendo a regra jogável. A fórmula de quatro eixos do atacante do documento fica disponível como `proposedAttackerTechnicalOvr` para comparação, sem substituir silenciosamente o OVR atual. O mapeamento de Potência v2 para `forca` é uma aproximação explícita; `fisico` continua condição/resistência e não recebe o bônus técnico da peneira. Passe, drible, cabeçada e os demais atributos existentes permanecem no modelo.

| Posição | Núcleo inicial | Bônus técnico da faixa | Perfis |
|---|---|---|---|
| ATA | Finalização 52, Velocidade 55, Força 50, Liderança 40, Físico 60 | Finalização, Velocidade, Força, Liderança | Equilibrado; Matador +4 Finalização/−2 Velocidade; Arrancador +4 Velocidade/−2 Força; Coletivo +4 Liderança/−2 Finalização |
| MEI | Passe 54, Drible 53, Velocidade 55, Liderança 43, Físico 60 | Passe, Drible, Velocidade, Liderança | Equilibrado; Armador +4 Passe/−2 Finalização; Condutor +4 Drible/−2 Liderança; Organizador +4 Liderança/−2 Velocidade |
| GOL | Reflexo 54, Elasticidade 55, Posicionamento 53, Saída 51, Liderança 40, Físico 60 | Reflexo, Elasticidade, Posicionamento, Saída | Equilibrado; Reflexos +4 Reflexo/−2 Saída; Antecipador +4 Posicionamento/−2 Elasticidade; Comandante +4 Liderança/−2 Reflexo |

Para Craque Geracional, a base existente é preservada como piso antes do bônus e do perfil. Atributos terminam sempre entre 1 e 99. Os valores de MEI/GOL e seus perfis são decisões originais de O REI para evitar aplicar a fórmula de atacante a outras posições.

## História juvenil

`buildYouthRecord` registra idade de promoção, `idade − 14` temporadas juvenis, gols juvenis e taças em uma estrutura separada. As taças usam `clamp(floor(S/35) + (u < potencialBase/200 ? 1 : 0), 0, 3)` com seed do domínio `youth-trophies`. Só candidatos marcados elegíveis entram, e IDs repetidos não criam dois títulos. O clube fornece `clubPotential` de 0–100 e catálogo de competições juvenis; torneio continental só é elegível se cadastrado para aquele clube.

Gols da base são uma simulação original, determinística e separada: para GOL, zero; para ATA/MEI, dependem de temporadas, nota S e draw exclusivo de `youth-goals`. Eles não entram em `Player.goals`, títulos profissionais, seleção ou ranking. Fama inicial é `min(14, 5 + bônus da faixa + taças efetivas)`. Uma base sem taças mostra a trajetória sem inventar conquistas.

O catálogo `youthTrophyCandidates(club)` em `game/catalog.ts` contém uma competição Sub-20 para a liga exata do clube e duas copas juvenis do país. São competições fictícias do universo O REI, identificadas como tal na apresentação, e não afirmações sobre conquistas históricas do clube real. A função rejeita combinações de país e liga não catalogadas; não concede participação continental juvenil por inferência.

## Validação

`node scripts/verify-onboarding.mjs` cobre as oito fronteiras de S, três posições, perfis, limites 1–99, melhor repetição, ações duplicadas, corrupção de save, zero a três taças, elegibilidade, IDs únicos e isolamento de seed.

## Integração entregue

`app/page.tsx` apresenta criação → peneira → base → estreia 3D → primeira carta. Só carreiras novas recebem `CareerState.onboarding`; saves v6/v7/v8 sem o campo seguem diretamente como profissionais. `game/persistence.ts` valida avatar, peneira, base e resultado da estreia antes de aceitar importação ou salvar, preservando o backup anterior. O cliente de sincronização online usa a mesma validação. A camisa escolhida não é substituída pela posição.

O avatar persiste aparência e uniforme estilizado em `Player.avatar`; nome, nacionalidade, posição, clube e número permanecem nos campos já existentes de `Player`. A composição alimenta a prévia de frente/perfil, os cartões de treino, as finais, o legado e a cena 3D. Após os 18 anos, a edição de barba é liberada. O uniforme é uma opção estilizada de O REI, não uma reprodução licenciada da camisa real do clube.

A estreia usa `momentId` e `fixtureId` estáveis, checkpoint próprio, duas tentativas no máximo e ajuda de tolerância na segunda. GOL recebe reposição/encaixe, com resultado distinto de atacante e meia. Sair antes do resultado conserva a jogada; a conclusão só ocorre com resultado de controles do jogo. O resultado é registrado uma vez em `CareerState.onboarding.debut`, ocupa um dos três espaços previstos para momentos esportivos e libera a carta. A carreira não termina após erro, nem contabiliza gol profissional automaticamente.

`node scripts/browser-onboarding.mjs` percorreu ATA em 1365 px, MEI em 768 px e GOL em 390 px: criação, três provas, recarga após a primeira, base, estreia 3D, ausência de reinício e carta posterior. O percurso de MEI também recarregou durante a estreia e na tela de resultado; a jogada retomou pausada e a recompensa só foi aplicada ao voltar à carreira. Não houve erro de página nem rolagem horizontal nesses percursos. A cena 3D ainda é o rig geométrico do marco técnico anterior; a aprovação visual do modelo final permanece pendente, conforme `docs/special3d-proof.md`.
