# Etapas dos ajustes relatados em teste

Estas etapas registram os problemas relatados pelo jogador; não indicam que já foram corrigidos.

## Passo 3 — Vínculos e vida social

Investigar opções de vínculos, relacionamentos e vida social que não podem ser selecionadas. Diferenciar bloqueios previstos nas regras de controles quebrados; testar mouse, toque, teclado e retomada do save.

A cena anual atualiza as opções de vínculo após a resposta e permite descansar em casa. O painel da carreira permite consultar os vínculos durante o avanço do calendário e editar quando o calendário está pausado e a cena pendente foi concluída. A idade, o progresso do vínculo e o saldo determinam as opções disponíveis. Uma cena pendente no calendário volta ao continuar a carreira, mesmo quando o fluxo de tela não trouxe o evento.

Validação local com `node scripts/browser-social.mjs`: mouse, toque emulado, teclado, saldo insuficiente para casamento, amizade na adolescência, vínculo e planejamento familiar persistidos após recarga.

## Passo 4 — Zebras e resultados de mata-mata

Investigar a força das equipes, os confrontos e as eliminações improváveis, incluindo Santos contra Confiança. Verificar se o placar, a classificação e as regras da edição são coerentes, sem impedir que uma zebra aconteça.

Nas novas edições de mata-mata de clubes, a diferença de força tem mais peso na probabilidade de gols, com o mesmo modelo na partida simulada e no trecho de um lance jogável. O save guarda o modelo da edição para que a recarga o preserve. Edições já abertas mantêm o modelo anterior. O calendário identifica a competição, o adversário e como ocorreu a eliminação. Na retrospectiva, o resultado nos pênaltis aparece separado dos gols da partida.

Em 5.000 confrontos simulados com as forças de catálogo (74 e 66) e Santos mandante, a classificação do Confiança caiu de 32,8% para 23,4%. Com Santos visitante, foi 47,4% em outra amostra de 5.000 confrontos. Esse teste isola força e mando, com a mesma política de desempate do jogo. A elegibilidade do Confiança segue a divisão na carreira. Após `npm run build:local`, o teste `node scripts/browser-knockout.mjs` valida a vitória do favorito e a zebra nos pênaltis, com placar e campanha consistentes após reabrir o save.

## Passo 5 — Clubes e divisões reais

Investigar a composição inicial da Série A e a progressão entre divisões, inclusive Independência-AC, Brusque, Manaus, Ferroviária e Confiança. Preservar os clubes e conferir a temporada e as promoções registradas no save antes de corrigir qualquer escalação.

## Passo 6 — Travamento da carreira

Reproduzir a interrupção do jogo a partir do save e identificar a etapa, o calendário e eventuais erros. Corrigir a causa preservando o progresso e testar a continuação após recarga.

O servidor local registrou uma exceção `apelido inválido` ao renderizar a prévia do atleta. Ela deve ser investigada como possível causa de parada; ainda não há prova de que explique todas as interrupções relatadas.
