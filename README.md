# Paddock Manager — simulador de gestão de equipe de F1

Jogo de navegador em que você é o chefe de uma equipe de Fórmula 1, no estilo dos jogos de técnico de futebol. Não tem barra de "+1 em aerodinâmica": o desenvolvimento, as finanças e as corridas seguem a lógica das regras reais da F1 a partir de 2026.

**Como jogar:** abra o `index.html` no navegador (funciona direto do arquivo, sem servidor, instalação nem internet: o three.js e a fonte vêm junto, na pasta `vendor/`). O progresso fica salvo no navegador, e dá para exportar ou importar o save pelo menu ☰.

A carreira começa na temporada 2027, o 2º ano do regulamento de 2026, com o **grid real**: as 11 equipes, os 22 pilotos confirmados e os fornecedores de motor (Mercedes, Ferrari, Red Bull Ford, Honda e Audi). O ponto de partida vem do campeonato real de 2026 (Mercedes campeã, Antonelli campeão), que define a cota de túnel e a meta de cada equipe. Avaliações de pilotos, orçamentos e o desempenho dos carros são estimativas do jogo. Profissionais técnicos e patrocinadores são fictícios. Os 24 circuitos são reais, cada um com seu perfil.

## Começando
- **Escolha uma equipe do grid** ou **crie a sua**: nome, sede, cor, motor cliente e dois pilotos entre os que ficaram sem vaga titular. A equipe criada entra como 12ª do grid, com carro de estreante e a maior cota de túnel.
- **Dificuldade:**
  - *Equilibrado:* diretoria paciente, caixa inicial maior e rivais que evoluem um pouco mais devagar.
  - *Difícil:* diretoria impaciente, menos dinheiro, rivais mais eficientes e correlação do túnel pior.

## O que faz o jogo diferente

### Desenvolvimento com incerteza real
- **Projetos de P&D** são definidos por componente (asa dianteira, assoalho, carenagem, asa traseira, suspensão), direção técnica e ambição. Cada combinação mexe em áreas diferentes do carro: carga em curvas lentas, carga em curvas rápidas, eficiência aerodinâmica, aderência mecânica, desgaste de pneus, janela operacional, peso e arrefecimento.
- **ATR (restrição de testes aerodinâmicos):** o tempo de túnel de vento e de CFD é racionado conforme a classificação. O líder tem 70% da cota e o último tem 120%. A cota é recalculada no meio do ano e não acumula: túnel parado é cota perdida.
- **Correlação túnel → pista:** cada peça sai do túnel com um ganho *estimado* e uma faixa de incerteza. O ganho real pode ser menor, maior ou até negativo. Ele só é *medido* se você gastar um treino livre em "Correlação aerodinâmica", e cada medição recalibra o fator de correlação da equipe.
- **Evoluções encadeadas:** cada projeto parte de uma peça-base. Se essa base não funcionou, o defeito vai junto, a não ser que você volte para uma versão anterior.
- **Retornos decrescentes:** quanto mais perto do teto conceitual do regulamento, menos rende cada projeto. A cada 5 anos um regulamento novo zera boa parte do conhecimento acumulado.
- **Carro do ano seguinte:** você define quanto do túnel vai para o próximo chassi e qual filosofia ele segue. Projetos do carro atual morrem no fim do ano.

### Fábrica e dinheiro
- **Teto de gastos de $215M.** Peças, reparos de batidas, folha de pagamento, logística e operação do túnel entram no teto. Salários de pilotos e as 3 maiores remunerações ficam de fora, como no regulamento. Estourar o teto gera multa, perda de túnel e até de pontos.
- **Produção:** você escolhe quantas unidades fabricar e se paga urgência. Batidas destroem peças, e sem estoque o carro volta para a especificação anterior. Levar a peça nova só para um carro desagrada o outro piloto.
- **Caixa ≠ teto:** equipes pequenas muitas vezes nem conseguem gastar até o teto. Patrocinadores têm metas e bônus, e a diretoria cobra resultado.
- **Instalações** (túnel, simulador, fábrica) consomem um orçamento de capex separado e levam meses para ficar prontas.

### Fim de semana de corrida
- **Preparação:** escolha de peças por carro e gestão das unidades de potência. São 4 por temporada, e a 5ª custa 10 posições no grid. A quilometragem tira potência e aumenta o risco de quebra.
- **Treinos livres com programas:** acerto, stints longos por composto, simulação de classificação, correlação aerodinâmica ou TL1 com novato (cota obrigatória). Cada programa gasta jogos de pneus da alocação do fim de semana.
- **Acerto** com janela ideal desconhecida: a engenharia sugere um valor com margem de erro, que diminui com o trabalho nos treinos. Parque fechado depois da classificação.
- **Classificação** em Q1/Q2/Q3. Você decide quantas tentativas fazer, gastando jogos novos de macio.
- **Estratégia:** o estrategista estima a vida de cada composto (mais precisa se você mediu nos treinos) e sugere planos. Você pode editar paradas e compostos.
- **Corrida volta a volta:** desgaste com cliff, combustível, ar sujo, ultrapassagens que dependem da pista e do piloto, safety car e VSC (parada mais barata), chuva com transição para intermediários, quebras e batidas. Ao vivo, você controla o ritmo (poupar/normal/atacar), chama para o box, ajusta o plano e dá ordem de equipe.
- Regra de dois compostos em corrida seca, sob pena de desclassificação.
- **Transmissão da corrida** em escala de tempo real (×5, ×15, ×40, ×120), com luzes de largada, pausa que congela os carros, câmera que segue qualquer piloto (botões ou clique na torre) e destaque de quem está nos boxes. A torre e o log se atualizam quando o líder completa a volta no mapa.
- **Vista 3D com cinco câmeras:**
  - *Cockpit:* a visão dos olhos do piloto, com o halo na frente, volante com display (marcha, velocidade, posição, pneu), luzes de troca de marcha, luvas e os pneus dianteiros. O volante gira nas curvas.
  - *T-cam:* a câmera em cima do carro.
  - *Perseguição:* atrás do carro.
  - *TV:* câmeras fixas na beira da pista, com zoom.
  - *A pista:* montada a partir do traçado real em metros, com asfalto texturizado, zebras nas curvas, grama listrada ou escape asfaltado, muros com faixas e alambrado, pit lane com garagens e prédio dos boxes, arquibancadas com público, pórtico com as luzes de largada, placas de 300/200/100 m antes das freadas fortes, sombras e céu noturno nas corridas noturnas.
  - *Os carros:* modelados por partes (bico, monocoque, sidepods, capa do motor, halo, asas com vários elementos, difusor, suspensão), com pintura de duas cores por equipe e rodas que giram e esterçam, com a faixa de cor do composto no flanco.
  - *Pit stop:* o carro sai da pista, desce a pit lane, para no box e volta.
  - *Safety car:* aparece na frente do líder.
  - O 3D usa o three.js (r128) da pasta `vendor/` (com a CDN de reserva) e carrega na primeira vez que é aberto. A pista tem o relevo real (subidas, descidas e pontes) e o cenário ao redor vem de mapas reais; esses dados ficam em `js/terrain/` e só carregam ao abrir o 3D de cada circuito.
- **Mapa ao vivo com o traçado real de cada circuito:** coordenadas geográficas reais, com o norte para cima, partindo da linha de chegada e no sentido real da corrida. A posição de cada carro no mapa vem do tempo acumulado dele, então os gaps aparecem como distância na pista, o pelotão se junta atrás do safety car e quem para nos boxes fica para trás.

### Pessoas e temporadas
- Pilotos com 6 atributos, idade, potencial e moral. A moral cai com ordens de equipe e peças desiguais. Contratos têm salário, duração e status. Pilotos de ponta não aceitam equipe sem perspectiva.
- Mercado de profissionais (diretor técnico, aerodinâmica, engenharia de pista, estratégia, mecânicos), com *gardening leave* para quem vem de equipe rival.
- Carreira em várias temporadas: envelhecimento, novos talentos, renovação de patrocínios, metas da diretoria que se ajustam e risco de demissão. A diretoria cobra evolução: quem não supera a meta precisa ganhar ao menos uma posição no ano seguinte.

## Estrutura

```
index.html          página do jogo
css/style.css       visual
js/util.js          utilidades
js/data.js          dados: regras, pistas, equipes, pilotos, peças, patrocinadores
js/circuits.js      traçados reais dos 24 circuitos (SVG)
js/game.js          estado, desempenho do carro, P&D, finanças, mercado, temporadas
js/weekend.js       treinos, classificação, estratégia e simulação da corrida
js/ui.js            telas da sede
js/weekend-ui.js    telas do fim de semana e transmissão da corrida
js/onboard3d.js     vista 3D e perfil de velocidade das pistas
js/main.js          inicialização
vendor/             three.js r128 (MIT) e fonte Titillium Web (OFL), para jogar sem internet
```

Para mudar o equilíbrio, os números principais ficam em `js/data.js` (`DATA.RULES`, `DATA.AMBITION`, `DATA.TRACKS`, `DATA.TEAMS`).

## Créditos

Traçados dos circuitos: [f1-circuits](https://github.com/bacinger/f1-circuits), de Tomislav Bacinger, sob licença MIT (ver `LICENSE-circuits.md`). Os dados foram convertidos para SVG. A ordem dos pontos de Singapura foi invertida para seguir o sentido anti-horário real. O sentido de todos os 24 traçados foi conferido pela direção da curva 1. A linha de chegada de cada um fica onde a volta começa na telemetria da F1 (erro de 10 a 30 m); antes, Mônaco tinha a largada na Praça do Cassino e Silverstone a meia volta do lugar real.

Traçado e largura de 12 circuitos (Xangai, Suzuka, Sakhir, Montreal, Red Bull Ring, Silverstone, Spa, Hungaroring, Monza, COTA, Hermanos Rodríguez e Interlagos): [racetrack-database](https://github.com/TUMFTM/racetrack-database), da TUM (Instituto de Engenharia Automotiva), sob licença LGPL-3.0 (ver `LICENSE-racetrack-database.md`). São a linha central a cada 5 m e a largura medida por satélite, alinhadas ao traçado anterior (desvio médio de 2–3 m). Os outros 12 circuitos (Austrália, Jeddah, Miami, Mônaco, Barcelona, Zandvoort, Madri, Baku, Singapura, Las Vegas, Catar e Abu Dhabi) usam a trajetória real dos carros, tirada da telemetria pública da F1 compilada por [TracingInsights](https://github.com/TracingInsights/2026) (licença Apache 2.0, ver `LICENSE-telemetria-tracinginsights.md`): mediana das voltas mais rápidas de 8 pilotos na classificação, alinhada ao traçado oficial (desvio médio de 3 a 4 m). Nesses, a largura da pista é a típica de cada circuito. Onde dois trechos passam muito perto, o asfalto é estreitado para os trechos não se sobreporem.

Cenário 3D (`js/themes.js`): cada circuito tem horário (dia, nublado, entardecer ou noite), cor do terreno, tipo de escape (brita ou asfalto pintado), vegetação típica, cores da torcida, mar ou lago, cidade ao redor, relevo e marcos conhecidos (roda-gigante de Suzuka e de Singapura, Marina Bay Sands, Sphere de Las Vegas, torre do COTA, Flame Towers e muralha de Baku, hotel de Yas Marina, Ferrari World, Biosfera de Montreal, estádio de Miami e Foro Sol, prédio Wing de Silverstone). Os marcos principais são encaixados no prédio real mais próximo.

Relevo e cenário reais (`js/terrain/`, um arquivo por circuito):
- Altimetria da pista: altura medida pelos carros na telemetria pública da F1 compilada por [TracingInsights](https://github.com/TracingInsights) (Apache 2.0, ver `LICENSE-telemetria-tracinginsights.md`). É a mediana das voltas mais rápidas da classificação, alinhada ao traçado (desvio de 2 a 7 m). Ex.: Spa tem 102 m de desnível, Red Bull Ring 63 m, Interlagos 43 m e Mônaco 42 m.
- Terreno ao redor: modelo de elevação [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen/AWS Open Data), ver `LICENSE-cenario.md`.
- Túnel de Mônaco (com o hotel por cima) e pontes, viadutos e passarelas que cruzam por cima da pista, seguindo o traçado da via no mapa, com rampas de acesso.
- Muros, guard-rails e alambrados: os do mapa, na distância real da pista, onde estão mapeados (Spa, COTA, Áustria, Montreal, México, Bahrein, Suzuka e outros, em parte da volta); no resto, genéricos.
- Zebras como na F1: por dentro no ápice e por fora na saída, com "salsichas" nas chicanes. Cores pesquisadas por circuito: laranja e branco em Zandvoort, verde-branco-vermelho em Monza, verde e amarelo em Interlagos, faixa amarelo-fluorescente na saída e salsicha vermelha no México, salsichas nas saídas na Áustria, guard-rail em toda a volta de Mônaco; nos demais, vermelho e branco.
- Austrália (Albert Park) recriada a partir do onboard da pole de 2026: eixo da pista no meio das ruas reais e larguras por satélite; placas com as cores de cada trecho, escapes pintados por dentro das curvas 1, 3, 13 e 14, faixa verde junto aos muros amarelos entre a 2 e a 3, escapes de concreto claro, zebras verde e amarelo com faixa azul-clara, pórticos sobre a pista, arquibancadas cobertas, linha amarela na entrada dos boxes, tracejado da Lakeside Drive, palmeiras do lago e horizonte de Melbourne.
- Corrida e classificação ao vivo também em ×1 (tempo real).
- Prédios: fachada conforme o tipo (casa, vidro, galpão, apartamentos) e telhado do mapa quando há; senão, o costume do lugar (telha nas casas europeias e americanas, laje no Oriente Médio).
- Arquibancadas, prédio dos boxes e caixas de brita: os do mapa, quando existem (aí as genéricas não são desenhadas, e a pit lane fica do lado do prédio real).
- Prédios (com altura), lagos, mar, rios, matas e árvores: [Overture Maps](https://overturemaps.org/), com dados do © [OpenStreetMap](https://www.openstreetmap.org/copyright) e colaboradores (ODbL), ver `LICENSE-cenario.md`.

Carros e "física" no 3D: os carros são modelados no estilo do regulamento de 2026 (3,4 m entre eixos, 1,9 m de largura, rodas de 18"), com carroceria esculpida, asas de vários elementos, halo, suspensão, assoalho e difusor. As pinturas são inspiradas nas das equipes reais (cores e padrões, sem marcas de patrocinadores); a T-cam é preta no primeiro carro e amarela no segundo, como na F1. Cada carro segue a trajetória ideal da curva, sai do vácuo para o lado ao se aproximar de outro e nunca ocupa o mesmo espaço: se não couber lado a lado, fica atrás. A carroceria inclina nas curvas e abaixa o bico nas freadas. O safety car é um GT de rua: fica estacionado no fim do pit lane, entra na pista quando é acionado, segura o pelotão com as luzes piscando (aparece também no mapa 2D) e volta aos boxes quando a corrida é relançada. As pinturas seguem as de 2026 (por exemplo, o Cadillac é preto do lado direito e branco do esquerdo), com o número de cada piloto no bico e na capa do motor; o campeão da temporada anterior usa o 1.

Tela cheia: o botão "⛶ Tela cheia" da transmissão ocupa a janela inteira (e o monitor, quando o navegador permite); Esc sai.


## Visual e transmissão (versão atual)

- Interface com a paleta da F1 (grafite, branco e o vermelho da categoria) e a fonte Titillium Web.
- Tela inicial e visão geral com a foto 3D do carro da equipe, renderizada em estúdio.
- Classificação ao vivo: Q1, Q2 e Q3 com relógio da sessão, voltas de saída, voltas rápidas e de desaceleração, setores coloridos (roxo, verde, amarelo), zona de eliminação e as mesmas câmeras da corrida. Dá para continuar simulando rápido.
- 3D: céu com sol, nuvens ou estrelas; reflexos do ambiente na pintura (com verniz), carbono e metal; brilho das luzes e antisserrilhado; asfalto com borracha na trajetória; zebras em relevo; barreiras Tecpro; postes do alambrado. O botão "Gráficos" alterna entre alta e leve (para computadores mais simples).

## Estratégia e box

- Antes da largada: para cada piloto, os três compostos com ritmo, volta do "cliff" e jogos disponíveis; sugestões do estrategista com a linha do tempo dos stints; e o seu plano editável — escolha o composto de cada stint, arraste a volta de cada parada, acrescente ou remova paradas. Cada stint mostra o desgaste previsto (verde, amarelo ou vermelho além do cliff) e o plano avisa se falta o segundo composto obrigatório ou se não há jogos suficientes.
- Na corrida: cartão de cada piloto com posição e gaps, desgaste do pneu e voltas até o cliff, ritmo (poupar, normal, atacar), chamada de box com um toque no composto (mostra onde o carro volta se parar agora), o plano até o fim com ajuste da próxima parada e o estrategista automático.
- A parada feita (mesmo antecipada pelo box manual) conta como a próxima do plano, sem parar duas vezes.

## Extra: ECO
Minijogo à parte em `eco/index.html`: um morcego numa caverna escura que só enxerga o que o sonar revela. Abra o arquivo no navegador.
- **Controles:** Espaço/clique = sonar (segure para o grito forte), ↑↓/W S/mouse = voar, P = pausa, M = mudo. No celular: toque = sonar, segure = grito forte, arraste = voar, botão no topo = pausa.
- **Zonas:** Gruta Azul → Mina de Cristal (cristais que guardam a luz) → Jardim de Fungos (cogumelos que brilham, mais aranhas) → Coração de Magma (chão de lava visível, mais estalactites caindo), e depois tudo de novo, mais rápido.
- **Pontos:** distância, mariposas em sequência (combo) e raspões perto de perigos. Vaga-lumes verdes (raros) iluminam tudo ao redor por 8 s.
- **Fantasma:** o morcego da sua melhor corrida voa junto, e uma linha marca onde ela terminou.
