const test = require('node:test');
const assert = require('node:assert');
const { validCodigo, formatarPreco, lookup, enqueue, listarLojas, buscarUsuarios } = require('../src/superus');

// fetch falso: devolve a próxima resposta da fila e registra a chamada.
function fetchFalso(respostas) {
  const chamadas = [];
  const fila = [...respostas];
  const fetchImpl = async (url, opts) => {
    chamadas.push({ url, opts });
    const r = fila.shift();
    if (r instanceof Error) throw r;
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  return { fetchImpl, chamadas };
}

const SRV = { host: '192.168.2.139', port: 3380 };

test('validCodigo aceita EAN e código interno, recusa lixo', () => {
  assert.ok(validCodigo('7890000000017'));
  assert.ok(validCodigo('1'));
  assert.ok(!validCodigo(''));
  assert.ok(!validCodigo('abc'));
  assert.ok(!validCodigo('123456789012345'));
});

test('formatarPreco no padrão brasileiro', () => {
  assert.strictEqual(formatarPreco(39.59), 'R$ 39,59');
  assert.strictEqual(formatarPreco(7), 'R$ 7,00');
  assert.strictEqual(formatarPreco(1234.5), 'R$ 1.234,50');
  assert.strictEqual(formatarPreco(null), null);
});

test('lookup: produto achado com loja no query', async () => {
  const { fetchImpl, chamadas } = fetchFalso([
    { status: 200, body: { codigo: 1, nome: 'ACEM BOVINO KG', embalagem: 'KG com 1', preco: 39.59, precoPromocional: null, promoFim: null, naFila: false } },
  ]);
  const r = await lookup({ fetchImpl, ...SRV, codigo: '1', loja: 15608 });
  assert.deepStrictEqual(r, {
    status: 'found', codigo: 1, name: 'ACEM BOVINO KG', embalagem: 'KG com 1',
    preco: 39.59, price: 'R$ 39,59', precoPromocional: null, promoPrice: null, promoFim: null, naFila: false,
  });
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/produto?codigo=1&loja=15608');
});

test('lookup: produto em promoção traz preço e data', async () => {
  const { fetchImpl } = fetchFalso([
    { status: 200, body: { codigo: 6739, nome: 'CAFE DO SITIO', embalagem: 'UN com 1', preco: 24.9, precoPromocional: 21.99, promoFim: '04/12/2026', naFila: false } },
  ]);
  const r = await lookup({ fetchImpl, ...SRV, codigo: '6739' });
  assert.strictEqual(r.status, 'found');
  assert.strictEqual(r.price, 'R$ 24,90');
  assert.strictEqual(r.promoPrice, 'R$ 21,99');
  assert.strictEqual(r.promoFim, '04/12/2026');
});

test('lookup: sem loja não inclui o parâmetro', async () => {
  const { fetchImpl, chamadas } = fetchFalso([{ status: 200, body: { codigo: 1, nome: 'X', preco: 1, naFila: false } }]);
  await lookup({ fetchImpl, ...SRV, codigo: '1' });
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/produto?codigo=1');
});

test('lookup: 404 vira not_found; 503 e 400 viram erro', async () => {
  const a = fetchFalso([{ status: 404, body: { erro: 'Produto não encontrado.', dica: 'Código de balança.' } }]);
  assert.strictEqual((await lookup({ fetchImpl: a.fetchImpl, ...SRV, codigo: '2123456789012' })).status, 'not_found');
  const b = fetchFalso([{ status: 503, body: {} }]);
  await assert.rejects(lookup({ fetchImpl: b.fetchImpl, ...SRV, codigo: '1' }), /banco/i);
  const c = fetchFalso([{ status: 400, body: {} }]);
  await assert.rejects(lookup({ fetchImpl: c.fetchImpl, ...SRV, codigo: '1' }), /inválid/i);
});

test('enqueue: envia código, loja e usuário', async () => {
  const { fetchImpl, chamadas } = fetchFalso([
    { status: 200, body: { status: 'adicionado', produto: { codigo: 1, nome: 'ACEM', preco: 39.59, naFila: true } } },
  ]);
  const r = await enqueue({ fetchImpl, ...SRV, codigo: '1', loja: 15608, usuario: 7245 });
  assert.strictEqual(r.status, 'adicionado');
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/fila');
  assert.strictEqual(chamadas[0].opts.method, 'POST');
  assert.deepStrictEqual(JSON.parse(chamadas[0].opts.body), { codigo: '1', loja: 15608, usuario: 7245 });
});

test('enqueue: ja_na_fila e 404', async () => {
  const a = fetchFalso([{ status: 200, body: { status: 'ja_na_fila', produto: { codigo: 1, nome: 'X', preco: 1, naFila: true } } }]);
  assert.strictEqual((await enqueue({ fetchImpl: a.fetchImpl, ...SRV, codigo: '1' })).status, 'ja_na_fila');
  const b = fetchFalso([{ status: 404, body: { erro: 'Produto não encontrado.' } }]);
  assert.strictEqual((await enqueue({ fetchImpl: b.fetchImpl, ...SRV, codigo: '9' })).status, 'not_found');
});

test('listarLojas devolve a lista', async () => {
  const { fetchImpl, chamadas } = fetchFalso([{ status: 200, body: { lojas: [{ codigo: 15608, nome: 'PRIMOR 02' }] } }]);
  const lojas = await listarLojas({ fetchImpl, ...SRV });
  assert.deepStrictEqual(lojas, [{ codigo: 15608, nome: 'PRIMOR 02' }]);
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/lojas');
});

test('buscarUsuarios exige 2+ letras e consulta por nome', async () => {
  const { fetchImpl, chamadas } = fetchFalso([{ status: 200, body: { usuarios: [{ codigo: 7245, nome: 'ETIQUETA' }] } }]);
  assert.deepStrictEqual(await buscarUsuarios({ fetchImpl, ...SRV, q: 'e' }), []);
  const us = await buscarUsuarios({ fetchImpl, ...SRV, q: 'eti' });
  assert.deepStrictEqual(us, [{ codigo: 7245, nome: 'ETIQUETA' }]);
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/usuarios?q=eti');
});
