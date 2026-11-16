# O REI vNext — checkpoint de arquitetura

## Limite deste checkpoint

A interface principal ainda persiste a carreira no envelope v8. O calendário datado, as partidas, a vida social, a família e a estreia foram integrados à carreira existente, com dados adicionais no mesmo save. `game/vnext.ts` mantém o estado v9 **paralelo e validado**, mas seus comandos ainda não são a fonte de verdade da interface. A prova técnica WebGL2 está descrita em `docs/special3d-proof.md`; sua presença no jogo não equivale ao aceite visual ou funcional das quatro famílias de cenas. O guia Railway inspira hierarquia e navegação, sem fornecer regras nem motor final.

## Fonte de verdade

`CareerVNext` guarda `careerId`, versão, seed, data, edição da temporada, fase, jogador, temporadas, edições, partidas, momentos, relações, filhos, fila de eventos, lançamentos da carteira, efeitos emocionais, personalidade, imagem pública, passagens por clube, troféus, recompensas, contadores de sorteio e comandos processados. Campos ausentes no v8 são iniciados vazios e constam de `legacyUnknown`. O objeto `legacy` retém a carreira v8 e seu fluxo para preservar decisões pendentes, contratos, tabelas, mercado, resultados, 13 minijogos e formatos mundiais existentes. O v8 original continua no mesmo local de armazenamento, sem alteração de bytes durante a migração v9.

Saldo é fonte de verdade conferida com o último lançamento. OVR efetivo, idade, mood visível, valores formatados, linha do calendário, tabela ordenada e contagens exibidas deverão ser **derivados** de atributos, datas, efeitos, edições e resultados. O passado sem dados suficientes aparece como `legacyUnknown`; nunca se criam placares antigos, parentes, conquistas juvenis ou salário mensal histórico. Um resultado novo só poderá criar troféu após a edição ter campeão definido.

Os identificadores carregam a entidade e a edição: `season:<ano>`, `fixture:<edição>:<jogo>`, `moment:<fixture>:<ordem>`, `event:<temporada>:<template>:<instância>`, `reward:<origem>`. A migração usa identificadores estáveis para eventos e finais pendentes e mantém o `CareerFlow` v8 integral. Reentrada por `commandId` retorna o mesmo estado. Comando diferente tentando consumir entidade já resolvida é rejeitado.

## Fronteira de comandos

| Comando | Pré-condição e mudança transacional | Integração pendente |
|---|---|---|
| `ADVANCE_TO_NEXT_EVENT` | Rejeita data retroativa e decisão anterior pendente | Agenda mensal deve fornecer próxima data |
| `RESOLVE_EVENT` | Exige evento pendente e opção armazenada; grava `EventResult v1` | Templates devem produzir efeitos emocionais e sociais autorizados |
| `COMPLETE_MOMENT` | Exige momento pendente e `MatchMomentResult v1`; confere snapshot do placar; atualiza partida e recompensa congelada uma vez | Minigame deverá produzir resultado e motor de partida decidir deltas válidos |
| `BUY_ITEM` | Confere ID e preço do catálogo atual, posse e saldo; lança compra | Integrar efeitos/validade e catálogo v2 |
| `PAY_MONTH` | Um pagamento por `monthId`; usa salário do contrato e assinaturas armazenadas | Integrar vencimento/cancelamento de assinaturas e contratos novos |
| `TRANSFER` | Fecha passagem atual e abre outra com ID novo | Validar proposta/contrato existente e janela de mercado |
| `PLACE_BET` | Congela seed, debita, resolve e grava resultado uma vez | Aplicar limite por idade, aposta, carteira e temporada antes de expor na UI |
| `CLOSE_SEASON` | Rejeita pendências e temporada duplicada; inicia próxima edição | Vincular tabela, títulos, calendário e resumo reais |

Os comandos são funções puras e não tocam no navegador. `dispatchVNext` executa validação → redução → validação de invariantes → escrita de um envelope completo → animação futura na UI. O checksum detecta corrupção acidental; cópia anterior e diagnóstico preservam o original. `localStorage.setItem` substitui o envelope principal numa operação; a cópia anterior é gravada antes. Quando a interface usar v9, a escrita automática v8 deverá ser desativada naquele fluxo para impedir estados divergentes. A conta/sync existente continua vinculada ao v8 até um adaptador v9 com resolução de conflito e testes próprios.

`domainSeed(seed, seasonId, domain, entityId, drawIndex)` separa sorteios de partidas, eventos, ofertas, loja e atividade opcional. A entidade congelada guarda sua seed e resultado. Recarregar a página não chama um sorteio novo para uma decisão já criada. `rngCounters` só avança no domínio consumido; a ordem de abrir painéis não pode afetar uma final.

## Migração e recuperação

`readSave/decodeSave/writeSave` continuam aceitando v6/v7/v8 sob `o-rei-career`. `readVNext` lê o envelope v9 em `o-rei-career:vnext`, tenta o backup v9 se necessário e, na primeira leitura, gera uma visão v9 a partir do v8 válido. `writeVNext` só escreve depois da validação; o save original continua disponível para exportação/recuperação. Um v9 incompatível não é substituído automaticamente. `exportSaveDiagnostic` entrega as cópias brutas ao usuário para análise local. Um teste de carreira no navegador expôs limite de quota quando save principal e backup cresciam juntos; o backup v8 grande agora é comprimido, mantendo a leitura de backups antigos em texto. Dados 3D estáticos ficam nos arquivos do produto, não no save.

## Próxima integração segura

1. Unificar o calendário datado e os comandos v9 como uma única fonte de verdade, começando pelo avanço, fechamento mensal e resolução de partida. Não alterar os regulamentos atuais da Copa de 48 ou Super Mundial de 32.
2. Migrar os eventos sociais, mercado, loja e aposentadoria por fatias, mantendo o envelope v8 legível e o histórico já registrado intacto.
3. Conferir importação, exportação, backup e sincronização após cada fatia. O teste de importação/exportação local passou; a sincronização remota ainda requer validação própria.

Cada fatia deve atualizar `docs/vnext-traceability.md`, rodar typecheck/test/build e percorrer uma carreira no navegador quando o ambiente permitir. O compromisso aqui é registrar o estado real, sem chamar a arquitetura paralela de fluxo v9 concluído.
