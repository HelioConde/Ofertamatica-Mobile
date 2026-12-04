const { test } = require('node:test');
const assert = require('node:assert/strict');

// settings.js lê variáveis EXPO_PUBLIC_* em tempo de carga do módulo. Para testar,
// definimos as variáveis e recarregamos o módulo isolado do cache.
function carregar(env) {
  for (const k of ['EXPO_PUBLIC_SUPERUS_HOST', 'EXPO_PUBLIC_SUPERUS_FUNNEL', 'EXPO_PUBLIC_SUPERUS_PIN']) delete process.env[k];
  Object.assign(process.env, env);
  delete require.cache[require.resolve('../src/settings')];
  return require('../src/settings');
}

test('monta a base da LAN em HTTPS:3443 a partir do IP de build', () => {
  const { defaults } = carregar({ EXPO_PUBLIC_SUPERUS_HOST: '192.168.2.139' });
  assert.equal(defaults.lanBase, 'https://192.168.2.139:3443');
});

test('sem IP de build, a base da LAN fica vazia (só túnel)', () => {
  const { defaults } = carregar({});
  assert.equal(defaults.lanBase, '');
});

test('base do túnel vem do build e perde a barra final', () => {
  const { defaults } = carregar({ EXPO_PUBLIC_SUPERUS_FUNNEL: 'https://usuario-pc.taila17108.ts.net/' });
  assert.equal(defaults.funnelBase, 'https://usuario-pc.taila17108.ts.net');
});

test('PIN vem do build; vazio quando não definido', () => {
  const comPin = carregar({ EXPO_PUBLIC_SUPERUS_PIN: 'primor@123' });
  assert.equal(comPin.defaults.pin, 'primor@123');
  const semPin = carregar({});
  assert.equal(semPin.defaults.pin, '');
});

test('montarLanBase ignora espaços e host vazio', () => {
  const { montarLanBase } = carregar({});
  assert.equal(montarLanBase('  192.168.0.200  '), 'https://192.168.0.200:3443');
  assert.equal(montarLanBase(''), '');
  assert.equal(montarLanBase(null), '');
});
