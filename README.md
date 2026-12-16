# PAS · Jacobina

Visualizador 3D da área de Jacobina para a Pan American Silver. Inclui os modelos DTM e DSM, imagens Sentinel-2, geologia, hidrografia e composições PCA.

## Abrir o visualizador

Clone o repositório com Git LFS instalado e execute `git lfs pull` na pasta do projeto. Abra [o HTML V13](Nimbus_PAS_3D_ULTRA_DTM_DSM_V13_VISUAL.html) em um navegador com WebGL 2. O arquivo funciona offline. O V12 é a fonte de dados para gerar o V13.

A grade GEM-15 tem passo de 15 m. A malha exibida varia com o zoom. Clique no terreno para consultar a altitude da amostra original em EGM2008 e as coordenadas SIRGAS 2000 / UTM 24S (EPSG:31984).

Dados GEM-15 v1.1 produzidos pelo Google sob CC BY 4.0.

Consulte [as instruções de geração e testes](visualizer-work/README.md) para editar o visualizador.
