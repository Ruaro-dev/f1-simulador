# Dados do relevo e do cenário 3D (`js/terrain/`)

Os arquivos em `js/terrain/` são derivados (reduzidos e convertidos) das fontes abaixo.

## Terreno — Terrain Tiles (Mapzen, AWS Open Data)
https://registry.opendata.aws/terrain-tiles/ — atribuição exigida pelas fontes:
- SRTM e GMTED2010: cortesia do U.S. Geological Survey.
- ETOPO1: NOAA National Centers for Environmental Information.
- 3DEP (antigo NED): U.S. Geological Survey.
- EU-DEM: produzido com dados do programa Copernicus, financiado pela União Europeia.
- Outras fontes nacionais conforme https://github.com/tilezen/joerd/blob/master/docs/attribution.md

## Prédios, água e vegetação — Overture Maps Foundation
https://overturemaps.org/ (release 2026-11-18.0, temas buildings e base).
Contém dados do © OpenStreetMap e colaboradores, disponíveis sob a Open Database License (ODbL 1.0):
https://www.openstreetmap.org/copyright — https://opendatacommons.org/licenses/odbl/
Os dados de prédios do Overture também incluem fontes sob CDLA-Permissive-2.0 (ver https://docs.overturemaps.org/attribution/).
Os arquivos derivados em `js/terrain/` seguem a ODbL.

## Altimetria da pista — TracingInsights
Ver `LICENSE-telemetria-tracinginsights.md`.
