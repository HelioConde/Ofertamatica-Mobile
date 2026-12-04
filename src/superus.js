// Cliente HTTPS do coletor Superus. Fala com o nosso servidor Node — na LAN da
// loja (https://IP:3443) quando alcançável, senão pelo túnel público (Funnel).
// O servidor é quem acessa o Oracle; a senha fica só no PC, nunca no celular.
// Endpoints: /api/status, /api/produto, /api/fila, /api/lojas, /api/usuarios.
// Quando o servidor tem PIN configurado, todas as rotas (menos /api/status)
// exigem o cabeçalho X-Pin — por isso o PIN acompanha cada chamada.

// Aceita EAN/UPC/GTIN e também código interno (1 a 14 dígitos), igual ao servidor.
const validCodigo = (s) => /^\d{1,14}$/.test(String(s == null ? '' : s).trim());

function formatarPreco(valor) {
  const n = Number(valor);
  if (valor == null || !Number.isFinite(n)) return null;
  const [inteiro, centavos] = n.toFixed(2).split('.');
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${comMilhar},${centavos}`;
}

const temValor = (v) => v !== null && v !== undefined && String(v).trim() !== '';
const semBarra = (base) => String(base || '').trim().replace(/\/$/, '');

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

async function pedir(fetchImpl, metodo, url, corpo, timeoutMs, pin) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const headers = {};
    if (temValor(pin)) headers['X-Pin'] = pin;
    if (corpo !== null && corpo !== undefined) headers['Content-Type'] = 'application/json';
    const opts = { method: metodo, signal: controller ? controller.signal : undefined, headers };
    if (corpo !== null && corpo !== undefined) opts.body = JSON.stringify(corpo);
    const res = await fetchImpl(url, opts);
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Tempo limite ao falar com o servidor. Confira o Wi-Fi da loja.');
    throw new Error('Não foi possível falar com o servidor. Confira o Wi-Fi da loja ou a internet.');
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

// Escolhe a base a usar: sonda a LAN (https://IP:3443/api/status, aberto, sem PIN).
// Se o servidor da loja responde (mesmo 503, de banco caído), fica no modo Loja —
// funciona com a internet caída. Se a LAN não responde (timeout/sem rede), cai no
// túnel público (modo Internet). Sem LAN configurada, vai direto ao túnel.
async function resolverBase({ fetchImpl = fetch, lanBase, funnelBase, pin, timeoutMs = 2500 }) {
  const lan = semBarra(lanBase);
  const funnel = semBarra(funnelBase);
  if (lan) {
    try {
      await pedir(fetchImpl, 'GET', `${lan}/api/status`, null, timeoutMs, pin);
      return { base: lan, modo: 'local' };
    } catch { /* LAN inalcançável → tenta o túnel */ }
  }
  if (funnel) return { base: funnel, modo: 'site' };
  return { base: lan, modo: 'local' };
}

async function lookup({ fetchImpl = fetch, base, pin, codigo, loja, timeoutMs = 8000 }) {
  if (!validCodigo(codigo)) throw new Error('Código inválido.');
  const alvo = String(codigo).trim();
  let url = `${semBarra(base)}/api/produto?codigo=${encodeURIComponent(alvo)}`;
  if (temValor(loja)) url += `&loja=${encodeURIComponent(loja)}`;
  const { status, body } = await pedir(fetchImpl, 'GET', url, null, timeoutMs, pin);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  if (status === 404) return { status: 'not_found', dica: body && body.dica ? body.dica : null };
  const p = mapProduto(body);
  const temPreco = p.precoPromocional != null || p.preco != null;
  return { ...p, status: temPreco ? 'found' : 'no_price' };
}

async function enqueue({ fetchImpl = fetch, base, pin, codigo, loja, usuario, timeoutMs = 8000 }) {
  if (!validCodigo(codigo)) throw new Error('Código inválido.');
  const corpo = { codigo: String(codigo).trim() };
  if (temValor(loja)) corpo.loja = Number(loja);
  if (temValor(usuario)) corpo.usuario = Number(usuario);
  const { status, body } = await pedir(fetchImpl, 'POST', `${semBarra(base)}/api/fila`, corpo, timeoutMs, pin);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  if (status === 404) return { status: 'not_found', dica: body && body.dica ? body.dica : null };
  return { status: body && body.status, produto: mapProduto(body && body.produto) };
}

async function listarLojas({ fetchImpl = fetch, base, pin, timeoutMs = 8000 }) {
  const { status, body } = await pedir(fetchImpl, 'GET', `${semBarra(base)}/api/lojas`, null, timeoutMs, pin);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  return (body && body.lojas) || [];
}

async function buscarUsuarios({ fetchImpl = fetch, base, pin, q, timeoutMs = 8000 }) {
  const termo = String(q || '').trim();
  if (termo.length < 2) return [];
  const url = `${semBarra(base)}/api/usuarios?q=${encodeURIComponent(termo)}`;
  const { status, body } = await pedir(fetchImpl, 'GET', url, null, timeoutMs, pin);
  const erro = erroHttp(status);
  if (erro) throw new Error(erro);
  return (body && body.usuarios) || [];
}

module.exports = { validCodigo, formatarPreco, resolverBase, lookup, enqueue, listarLojas, buscarUsuarios };
