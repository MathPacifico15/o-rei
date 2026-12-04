# Catálogo e consequências dos eventos

O calendário congela o ID e a versão do modelo, as opções, a data e a pessoa vinculada ao agendar uma cena. O histórico de conteúdo grava a escolha resolvida com esses IDs. As continuações usam o registro dos dois ciclos anteriores e preservam o NPC da cena anterior. Os modelos novos evitam repetição por duas temporadas quando há outra opção compatível.

## Auditoria do catálogo anterior

Os 80 registros de `cotidiano-1` a `cotidiano-80` são cenas de escolha imediata, todas com o mesmo vetor de efeitos. A primeira opção rende +1 idolatria e −1 forma. A segunda rende +1 forma e −1 fama. A terceira rende +1 fama. Nenhuma usa minijogo, requisito de idade, personagem persistente ou continuação própria. As opções foram redigidas especificamente para os IDs 1, 2, 3, 4, 5, 8, 10, 12, 16, 17, 21, 29, 37, 56, 63, 75 e 79. Os outros 63 alternam entre duas versões do mesmo texto de opção.

O caminho legado mantém os 80 IDs para os saves anteriores. As temporadas datadas novas escolhem modelos com efeitos próprios. O teste de catálogo comprova que as 80 cenas anteriores têm uma única assinatura de efeitos e impede que contem como 80 decisões distintas.

## Modelos de produção

Em cada linha, os resultados são opções alternativas da mesma cena. A forma, a idolatria e a exposição passam pelo comando de escolha da carreira. A conversa usa o domínio social e pode registrar afinidade, confiança e memória em um NPC existente. Descansar sozinho usa o mesmo orçamento social e preserva a próxima data da agenda.

| Modelo | Interação | Consequência e continuação | Cobertura |
| --- | --- | --- | --- |
| open-afternoon | Conversar, reservar tempo para a família ou descansar | Forma e exposição, com ações opcionais de relacionamento/família | Calendário, vida social, família |
| birthday-invite | Comemorar com amigos, em casa ou descansar | Forma e idolatria. Convite no aniversário pode abrir birthday-thanks | Catálogo, agenda, continuação |
| birthday-thanks | Agradecer em pessoa ou mandar uma lembrança | Forma e exposição com o mesmo NPC | Catálogo e resolução |
| friends-new-city | Conhecer o bairro ou ligar para amigos | Forma e idolatria. Contato a distância abre friends-return-visit | Catálogo, transferências |
| friends-return-visit | Apresentar o bairro ou combinar um passeio reservado | Forma, exposição e idolatria com a amizade que voltou | Catálogo e continuação |
| separation-support | Conversar e pedir companhia ou acertar a rotina | Forma e exposição. Pedir companhia abre friendship-routine | Catálogo, idade mínima e vínculo anterior |
| friendship-routine | Combinar conversa fixa ou passar a manhã com a família | Forma e idolatria, com o mesmo NPC | Catálogo e continuação |
| community-equipment | Entregar material ou preparar uma doação | Forma, exposição e idolatria | Catálogo |
| shared-archive | Compartilhar arquivo comunitário ou manter em família | Forma, exposição e idolatria | Catálogo |
| return-after-transfer | Responder em particular ou publicar o agradecimento | Forma, fama ou idolatria. Uma resposta privada pode abrir farewell-archive | Catálogo e elegibilidade após troca |
| farewell-archive | Ceder espaço aos colegas ou contar a própria história | Forma, fama e idolatria. Disponível para veteranos | Catálogo e idade |
| extra-drills | Completar a série ou encerrar o treino | Ganho de forma e lesão breve na série adicional | Catálogo e domínio de lesão |
| captain-mediation | Fazer reunião aberta ou entregar comentários privados | Forma e idolatria | Catálogo |
| loan-mentoring | Traduzir com o grupo ou mandar gravação | Forma, fama e idolatria | Catálogo |
| unverified-message | Pedir apuração ou informar que o caso segue em apuração | Forma e fama. A alegação é ficcional e não confirmada | Catálogo |
| confirmed-schedule | Reorganizar a rotina ou manter atividade voluntária | Forma e idolatria. A mudança vem de comunicado oficial fictício | Catálogo |
| charity-attribution | Dividir crédito ou conceder entrevista citando o grupo | Forma, fama e idolatria | Catálogo |
| recovery-notes | Fazer avaliação ou adiá-la | Forma ou idolatria | Catálogo |
| press-rumor / press-publication | Escolher a reação a uma alegação ou fato registrado | Incidente de mídia com evidência classificada pelo domínio | Suíte de mídia |
| press-contract / press-obligation | Aceitar ou recusar compromisso. Comparecer ou faltar | Obrigação de mídia com teto de custo virtual. A recusa substitui a cena posterior por um dilema | Suíte de mídia e calendário |
| relationship-discovery / relationship-boundaries | Propor uma conversa ou respeitar espaço | Variação da continuação registrada. A preferência suave oculta o tema de infidelidade da cena e conserva a consequência em confiança | Domínio de relações |

Os oito cenários de amizade usam o mesmo módulo de conversa. Eles diferem em escolhas, condições e consequências. Isso não equivale a oito mecânicas sociais distintas. O catálogo ainda não alcança as metas de 24 sociais e 20 dilemas distintos, nem acrescenta 12 lances, oito marcos familiares ou seis epílogos novos. Esses totais ficam fora dos fluxos novos até que as respectivas interações tenham implementação verificável.
