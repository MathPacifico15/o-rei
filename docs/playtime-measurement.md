# Medição de duração da carreira

O alvo de projeto é uma carreira principal de 30 a 60 minutos. O teste com pessoas deve verificar mediana de 45 a 55 minutos e percentil 90 de até 65 minutos. As previsões de 95 a 110 segundos por temporada, dois minutos de abertura e um minuto de encerramento são hipóteses sem validação humana.

## Rodada de testes com pessoas

1. Abra o jogo com `?playtest=1` em um perfil de navegador separado para cada participante. Comece uma carreira nova e use a velocidade padrão. Peça à pessoa para decidir e ler no próprio ritmo.
2. Anote a posição, o tamanho da tela, as interrupções e o ponto em que a pessoa decidiu parar. Para a amostra principal, peça que pule as atividades opcionais. Registre as sessões que incluíram atividades opcionais em uma amostra própria.
3. Exporte o JSON em **Conta e saves → Exportar medição local** antes de limpar o armazenamento. Em uma tela sem acesso a esse menu, o JSON também está na chave `o-rei:playtest:v1` do armazenamento local do mesmo perfil.
4. Rode `node scripts/summarize-playtest.mjs caminho/partida-1.json caminho/partida-2.json`. A mediana e o p90 usam sessões acompanhadas da criação à aposentadoria na mesma abertura da página. Partidas obrigatórias pela seleção entram no tempo principal e também aparecem em uma fase própria. Atividades opcionais ficam fora do cálculo.

A coleta registra anos já concluídos, tempo de carregamento, tempo ativo fora de segundo plano, pausas, contagem por identificador de decisão, resultados de lances e erros. A categoria de leitura inclui o tempo entre ações com o calendário parado. O resultado por tentativa é uma medida de sucessos registrados divididos pelas tentativas e agrega jogos com regras diferentes. Uma saída na navegação não comprova abandono definitivo. Registre também o motivo observado e o número total de participantes que começaram.

Se o teste ultrapassar o alvo, decomponha a duração por fase. Revise primeiro textos repetidos, introduções e esperas entre decisões. Preserve cenas com consequências e meça novamente com o mesmo protocolo.

## Verificação automatizada

`npm run build:local` gera o build. `node scripts/measure-playtest.mjs` usa o Chrome para executar uma temporada com um save sem progresso anterior, na velocidade padrão do calendário, em 1280 e 390 px. A automação clica nas primeiras opções que consegue executar e não insere tempo de leitura artificial. O relatório bruto vai para `tmp/playtest/browser-baseline.json`. Essa verificação não cobre abertura com peneira, despedida, sessões completas ou comportamento humano.

O cenário usa Chapecoense, temporada de 2027, seed 104. A amostra não passou pela Copa do Mundo nem por atividades opcionais. O cronômetro de duração começa quando a carreira carrega e termina na primeira retrospectiva da temporada. As fases são registradas pela própria interface.

| Largura | Carga até a agenda | Tempo no roteiro | Calendário | Leitura/decisão | Minijogos | Tentativas/vitórias | Erros de página |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1280 px | 799 ms | 32,331 s | 24,886 s | 1,156 s | 5,991 s | 3/1 | 0 |
| 390 px | 308 ms | 29,734 s | 24,335 s | 0,939 s | 4,168 s | 3/1 | 0 |

Em cada tela, foram duas decisões com identificadores distintos e um ano concluído. A carga contabilizada pela instrumentação do jogo foi de 562 ms no desktop e 209 ms no celular. Ainda faltam observações humanas para medir permanência, leitura natural, carga da carreira inteira e os percentis de duração.

A repetição no build integrado (`tmp/playtest/browser-integrated.json`) concluiu a temporada em 31,804 s no desktop e 31,649 s no celular. As duas execuções registraram os modelos `shared-archive` e `press-rumor`, três tentativas, uma vitória e zero erros de página.
