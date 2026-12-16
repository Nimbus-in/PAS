# Visualizador Nimbus / Jacobina

Arquivos para editar:

- `app.js`: lógica e interações do visualizador.
- `shell.html`: interface HTML com posições reservadas para os scripts embutidos.
- `enhanced.css`: tema e disposição responsiva.

Para gerar o HTML autônomo na pasta principal:

```powershell
python visualizer-work/build.py
node --check visualizer-work/app.js
node visualizer-work/verify-navigation.cjs
```

O gerador lê os dados do HTML V12 original, verifica que a biblioteca, os 20 blocos de dados, a decodificação das elevações, as coordenadas da malha, a amostragem das texturas e o shader continuam iguais e atualiza o HTML V13. O V12 não é modificado.

`three.js` e `metadata.json` são cópias geradas para os testes, não fontes para edição. `integrity-report.json` registra a integridade dos dados e os hashes dos arquivos. `navigation-verification.json` registra os testes de enquadramento e dos gestos; os testes usam a navegação extraída de `app.js`.

Os gestos foram verificados por simulação de eventos. A revisão anterior também verificou carregamento, troca DTM/DSM e inspeção no Chrome. A refatoração não foi novamente testada em uma tela física sensível ao toque.
