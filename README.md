# Coletor de Etiquetas — Primor Supermercado (Android 0.2.0)

App de coletor para a rede Wi-Fi da loja: escaneia o código de barras (ou digita
o código interno), mostra o nome e o **preço real do Superus**, e envia o produto
para a **fila de impressão de etiquetas** (`ETIQUETAS_TEMP`). Depois é só imprimir
no Superus em "Impressão de Etiquetas" → "Vindos do Coletor".

O app fala com o **servidor Node** do coletor (projeto `coletor-etiquetas`), que
roda num PC da loja e é quem acessa o Oracle. O app não acessa o banco direto e
não guarda nenhuma senha. Configure o IP do PC servidor e a porta **HTTP 3380**
no app (menu no canto superior direito).

## Desenvolvimento
Node 22 LTS, JDK 17, Android SDK.
```sh
npm install
npm test
npx expo run:android
```
Expo Go não é usado (dev-client). O GitHub Actions produz o APK de teste após a
validação. Valide primeiro no emulador/dispositivo e depois na rede autorizada.

## API usada (servidor Node)
- `GET /api/produto?codigo=&loja=` → `{codigo, nome, embalagem, preco, precoPromocional, promoFim, naFila}`.
- `POST /api/fila` com `{ "codigo": "...", "loja": N, "usuario": N }` → `{status, produto}`.
- `GET /api/lojas` → `{lojas:[{codigo,nome}]}` (seletor de loja no app).
- `GET /api/usuarios?q=` → `{usuarios:[{codigo,nome}]}` (busca por nome; 2+ letras).
- `GET /api/status` → `{ok:true}`.
O cliente HTTP fica em `src/superus.js` (com timeout e mensagens de erro claras);
preço formatado em `R$ 0,00`. Mostra promoção vigente (preço e data final). Sem cache.

## Loja e usuário
- **Loja** escolhida no menu ☰ (lista vem de `/api/lojas`): a consulta de preço e a
  fila usam essa loja. Preço e promoção são por loja.
- **Usuário** escolhido por nome no menu ☰: cada pessoa usa o seu código, para o
  Superus separar as etiquetas por usuário em "Vindos do Coletor" (não mistura).
- Ambos salvos só no aparelho. Configure um por celular/pessoa.

## Configuração do servidor no app
Menu no canto superior direito. IP + porta validados e salvos só no aparelho.
Configure o secret de Actions `SUPERUS_HOST` com o IPv4 do PC servidor
(Settings > Secrets and variables > Actions). O build embute esse endereço como
padrão, portanto ele é recuperável do APK; distribua apenas a quem for autorizado.
Sem o secret, o campo IP começa vazio e a porta é 3380. No dev local, use a
variável `EXPO_PUBLIC_SUPERUS_HOST` em ambiente não versionado. Nunca publique
credenciais nem IPs internos no código.

## Testes
`npm test` usa um `fetch` simulado (sem rede); não substitui a validação Android
real nem o teste na rede da loja.
