# Calibração de evolução de OVR

A fórmula de OVR por posição e as cartas permanecem iguais. O ajuste modifica apenas os pontos naturais recebidos ao fim de temporadas futuras nas carreiras com `evolutionRulesVersion: 2`.

- **Normal:** crescimento natural maior abaixo de OVR 80, com redução gradual nas faixas 80–84, 85–89 e 90+. Desempenho ruim ainda pode render zero.
- **Craque Geracional:** conserva o OVR inicial de 62–70 e sua vantagem de participação, mas os pontos naturais diminuem mais cedo conforme o atleta se aproxima da elite.
- **Idade:** aos 31 anos não há ganho natural; a partir dos 32 a perda e o teto de OVR existentes continuam valendo.
- **Saves:** temporadas encerradas e atributos já conquistados não são recalculados. Saves anteriores sem a versão 2 seguem suas regras legadas.

## Amostra de equilíbrio

`npm run test` executa `scripts/measure-ovr.mjs`: 120 sementes por posição e modo, 720 trajetórias até 31 anos, cartas variadas, 22–42 jogos, notas de 6,5 a 7,9 e chance de título em cada temporada. É uma amostra controlada para detectar regressões, não uma previsão de toda carreira jogada.

| Modo | OVR médio aos 23 | OVR médio aos 31 | Antes, aos 31 |
| --- | ---: | ---: | ---: |
| Normal (três posições) | 76,6–78,1 | 89,3–89,5 | cerca de 88 |
| Craque Geracional (três posições) | 79,8–80,4 | 90,6–90,8 | 91,2–91,4 |

O teste também mantém uma trajetória excepcional normal que consegue chegar a 99. Em 200 carreiras normais variadas, uma chegou a 99 (0,5%), abaixo do limite de 5%. O resultado depende de cartas, minutos, nota e títulos; não há sorteio direto de OVR.
