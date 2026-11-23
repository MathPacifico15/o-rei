# Etapas dos ajustes relatados em teste

Estas etapas registram os problemas relatados pelo jogador; não indicam que já foram corrigidos.

## Passo 3 — Vínculos e vida social

Investigar opções de vínculos, relacionamentos e vida social que não podem ser selecionadas. Diferenciar bloqueios previstos nas regras de controles quebrados; testar mouse, toque, teclado e retomada do save.

A cena anual atualiza as opções de vínculo após a resposta e permite descansar em casa. O painel da carreira permite consultar os vínculos durante o avanço do calendário e editar quando o calendário está pausado e a cena pendente foi concluída. A idade, o progresso do vínculo e o saldo determinam as opções disponíveis. Uma cena pendente no calendário volta ao continuar a carreira, mesmo quando o fluxo de tela não trouxe o evento.

Validação local com `node scripts/browser-social.mjs`: mouse, toque emulado, teclado, saldo insuficiente para casamento, amizade na adolescência, vínculo e planejamento familiar persistidos após recarga.

## Passo 4 — Zebras e resultados de mata-mata

Investigar a força das equipes, os confrontos e as eliminações improváveis, incluindo Santos contra Confiança. Verificar se o placar, a classificação e as regras da edição são coerentes, sem impedir que uma zebra aconteça.

## Passo 5 — Clubes e divisões reais

Investigar a composição inicial da Série A e a progressão entre divisões, inclusive Independência-AC, Brusque, Manaus, Ferroviária e Confiança. Preservar os clubes e conferir a temporada e as promoções registradas no save antes de corrigir qualquer escalação.

## Passo 6 — Travamento da carreira

Reproduzir a interrupção do jogo a partir do save e identificar a etapa, o calendário e eventuais erros. Corrigir a causa preservando o progresso e testar a continuação após recarga.

O servidor local registrou uma exceção `apelido inválido` ao renderizar a prévia do atleta. Ela deve ser investigada como possível causa de parada; ainda não há prova de que explique todas as interrupções relatadas.
