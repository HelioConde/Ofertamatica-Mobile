# Development rules
- O app é um coletor de etiquetas: consulta preço e envia o produto para a fila
  de impressão do Superus. Backend = nosso servidor Node (HTTP) na rede da loja,
  que é quem acessa o Oracle. O app NUNCA fala direto com o Oracle.
- Preserve a câmera do Expo (expo-camera) e o cliente HTTP em `src/superus.js`.
- Nunca versionar IP interno, credenciais, dumps de produtos ou segredos de
  assinatura do APK. O IP entra em tempo de build via secret `SUPERUS_HOST`.
- As únicas escritas permitidas são via `POST /api/fila` (inserção na fila
  ETIQUETAS_TEMP), igual ao coletor oficial. Sem polling automático.
- Rode `npm test` antes de mudanças e valide o build Android no Actions.
- Não afirme validação real de servidor ou câmera a partir de testes de simulador.
- Rejeite respostas ambíguas do servidor e trate erros de rede com mensagem clara.
