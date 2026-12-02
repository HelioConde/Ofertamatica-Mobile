// Cliente HTTP do coletor Superus. Fala com o nosso servidor Node na rede da
// loja (ele é quem acessa o Oracle; a senha fica só no PC, nunca no celular).
// Endpoints: /api/produto, /api/fila, /api/lojas, /api/usuarios.

// Aceita EAN/UPC/GTIN e também código interno (1 a 14 dígitos), igual ao servidor.
const validCodigo = (s) => /^\d{1,14}$/.test(String(s == null ? '' : s).trim());

function formatarPreco(valor) {
  const n = Number(valor);
  if (valor == null || !Number.isFinite(n)) return null;
  const [inteiro, centavos] = n.toFixed(2).split('.');
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${comMilhar},${centavos}`;
}

const urlBase = (host, port) => `http://${String(host).trim()}:${Number(port)}`;
const temValor = (v) => v !== null && v !== undefined && String(v).trim() !== '';

function mapProduto(p) {
  if (!p) return null;
  const preco = p.preco == null ? null : Number(p.preco);
  const promo = p.precoPromocional == null ? null : Number(p.precoPromocional);
  return {
    codigo: p.codigo,
    name: p.nome,
    embalagem: p.embalagem || '',
    preco,
    price: formatarPreco(preco),
    precoPromocional: promo,
    promoPrice: formatarPreco(promo),
    promoFim: p.promoFim || null,
    naFila: !!p.naFila,
  };
}

async function pedir(fetchImpl, metodo, url, corpo, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const opts = { method: metodo, signal: controller ? controller.signal : undefined };
    if (corpo !== null && corpo !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(corpo);
    }
    const res = await fetchImpl(url, opts);
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Tempo limite ao falar com o servidor. Confira o Wi-Fi da loja.');
    throw new Error('Não foi possível falar com o servidor. Confira o Wi-Fi da loja, o IP e a porta.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function erroHttp(status) {
  if (status === 400) return 'Dados inválidos (código, loja ou usuário).';
  if (status === 401) return 'PIN incorreto.';
  if (status === 503) return 'Sem conexão com o banco. Tente de novo em instantes.';
  if (status >= 500) return 'Erro no servidor (' + status + ').';
  if (status !== 200 && status !== 404) return 'Resposta inesperada do servidor (' + status + ').';
  return null;
}

async function lookup({ fetchImpl = fetch, host, port, codigo, loja, timeoutMs = 8000 }) {
  if (!validCodigo(codigo)) throw new Error('Código inválido.');
  const alvo = String(codigo).trim();
  let url = `${urlBase(host, port)}/api/produto?codigo=${encodeURIComponent(alvo)}`;
  if (temValor(loja)) url += `&loja=${encodeURIComponent(loja)}`;
  const { status, body } = await pedir(fetchImpl, 'GET', url, null, timeoutMs);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  if (status === 404) return { status: 'not_found', dica: body && body.dica ? body.dica : null };
  const p = mapProduto(body);
  const temPreco = p.precoPromocional != null || p.preco != null;
  return { ...p, status: temPreco ? 'found' : 'no_price' };
}

async function enqueue({ fetchImpl = fetch, host, port, codigo, loja, usuario, timeoutMs = 8000 }) {
  if (!validCodigo(codigo)) throw new Error('Código inválido.');
  const corpo = { codigo: String(codigo).trim() };
  if (temValor(loja)) corpo.loja = Number(loja);
  if (temValor(usuario)) corpo.usuario = Number(usuario);
  const { status, body } = await pedir(fetchImpl, 'POST', `${urlBase(host, port)}/api/fila`, corpo, timeoutMs);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  if (status === 404) return { status: 'not_found', dica: body && body.dica ? body.dica : null };
  return { status: body && body.status, produto: mapProduto(body && body.produto) };
}

async function listarLojas({ fetchImpl = fetch, host, port, timeoutMs = 8000 }) {
  const { status, body } = await pedir(fetchImpl, 'GET', `${urlBase(host, port)}/api/lojas`, null, timeoutMs);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  return (body && body.lojas) || [];
}

async function buscarUsuarios({ fetchImpl = fetch, host, port, q, timeoutMs = 8000 }) {
  const termo = String(q || '').trim();
  if (termo.length < 2) return [];
  const url = `${urlBase(host, port)}/api/usuarios?q=${encodeURIComponent(termo)}`;
  const { status, body } = await pedir(fetchImpl, 'GET', url, null, timeoutMs);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  return (body && body.usuarios) || [];
}

module.exports = { validCodigo, formatarPreco, lookup, enqueue, listarLojas, buscarUsuarios };
