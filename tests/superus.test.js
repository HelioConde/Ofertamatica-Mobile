const test = require('node:test');
const assert = require('node:assert');
const { validCodigo, formatarPreco, lookup, enqueue } = require('../src/superus');

// fetch falso: devolve a próxima resposta da fila e registra a chamada.
function fetchFalso(respostas) {
  const chamadas = [];
  const fila = [...respostas];
  const fetchImpl = async (url, opts) => {
    chamadas.push({ url, opts });
    const r = fila.shift();
    if (r instanceof Error) throw r;
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.body,
    };
  };
  return { fetchImpl, chamadas };
}

const SRV = { host: '192.168.2.139', port: 3380 };

test('validCodigo aceita EAN e código interno, recusa lixo', () => {
  assert.ok(validCodigo('7890000000017'));
  assert.ok(validCodigo('1'));
  assert.ok(validCodigo('12345678'));
  assert.ok(!validCodigo(''));
  assert.ok(!validCodigo('abc'));
  assert.ok(!validCodigo('123456789012345')); // 15 dígitos
});

test('formatarPreco no padrão brasileiro', () => {
  assert.strictEqual(formatarPreco(39.59), 'R$ 39,59');
  assert.strictEqual(formatarPreco(7), 'R$ 7,00');
  assert.strictEqual(formatarPreco(1234.5), 'R$ 1.234,50');
  assert.strictEqual(formatarPreco(null), null);
});

test('lookup: produto achado vira preço formatado', async () => {
  const { fetchImpl, chamadas } = fetchFalso([
    { status: 200, body: { codigo: 1, nome: 'ACEM BOVINO KG', embalagem: 'KG com 1', preco: 39.59, naFila: false } },
  ]);
  const r = await lookup({ fetchImpl, ...SRV, codigo: '1' });
  assert.deepStrictEqual(r, {
    status: 'found', codigo: 1, name: 'ACEM BOVINO KG', embalagem: 'KG com 1',
    preco: 39.59, price: 'R$ 39,59', naFila: false,
  });
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/produto?codigo=1');
});

test('lookup: produto sem preço', async () => {
  const { fetchImpl } = fetchFalso([
    { status: 200, body: { codigo: 5, nome: 'GRANEL', embalagem: '', preco: null, naFila: false } },
  ]);
  const r = await lookup({ fetchImpl, ...SRV, codigo: '5' });
  assert.strictEqual(r.status, 'no_price');
  assert.strictEqual(r.price, null);
});

test('lookup: 404 vira not_found com dica', async () => {
  const { fetchImpl } = fetchFalso([
    { status: 404, body: { erro: 'Produto não encontrado.', dica: 'Código de balança: digite o código interno.' } },
  ]);
  const r = await lookup({ fetchImpl, ...SRV, codigo: '2123456789012' });
  assert.strictEqual(r.status, 'not_found');
  assert.match(r.dica, /balança/);
});

test('lookup: 503 e 400 viram erro amigável', async () => {
  const a = fetchFalso([{ status: 503, body: { erro: 'Sem conexão com o banco' } }]);
  await assert.rejects(lookup({ fetchImpl: a.fetchImpl, ...SRV, codigo: '1' }), /banco/i);
  const b = fetchFalso([{ status: 400, body: { erro: 'Código inválido' } }]);
  await assert.rejects(lookup({ fetchImpl: b.fetchImpl, ...SRV, codigo: '1' }), /inválido/i);
});

test('lookup: falha de rede vira erro de conexão', async () => {
  const { fetchImpl } = fetchFalso([new Error('network down')]);
  await assert.rejects(lookup({ fetchImpl, ...SRV, codigo: '1' }), /servidor|Wi-Fi|conex/i);
});

test('lookup: código inválido nem chama o servidor', async () => {
  const { fetchImpl, chamadas } = fetchFalso([]);
  await assert.rejects(lookup({ fetchImpl, ...SRV, codigo: 'abc' }), /inválido/i);
  assert.strictEqual(chamadas.length, 0);
});

test('enqueue: adicionado faz POST em /api/fila com o código', async () => {
  const { fetchImpl, chamadas } = fetchFalso([
    { status: 200, body: { status: 'adicionado', produto: { codigo: 1, nome: 'ACEM BOVINO KG', preco: 39.59, naFila: true } } },
  ]);
  const r = await enqueue({ fetchImpl, ...SRV, codigo: '1' });
  assert.strictEqual(r.status, 'adicionado');
  assert.strictEqual(r.produto.name, 'ACEM BOVINO KG');
  assert.strictEqual(chamadas[0].url, 'http://192.168.2.139:3380/api/fila');
  assert.strictEqual(chamadas[0].opts.method, 'POST');
  assert.deepStrictEqual(JSON.parse(chamadas[0].opts.body), { codigo: '1' });
  assert.match(chamadas[0].opts.headers['Content-Type'], /json/);
});

test('enqueue: já na fila', async () => {
  const { fetchImpl } = fetchFalso([
    { status: 200, body: { status: 'ja_na_fila', produto: { codigo: 1, nome: 'X', preco: 1, naFila: true } } },
  ]);
  const r = await enqueue({ fetchImpl, ...SRV, codigo: '1' });
  assert.strictEqual(r.status, 'ja_na_fila');
});

test('enqueue: 404 vira not_found', async () => {
  const { fetchImpl } = fetchFalso([{ status: 404, body: { erro: 'Produto não encontrado.' } }]);
  const r = await enqueue({ fetchImpl, ...SRV, codigo: '999' });
  assert.strictEqual(r.status, 'not_found');
});
