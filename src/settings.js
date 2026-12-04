// Conexão do coletor, resolvida em tempo de build (nunca versionada):
//  - EXPO_PUBLIC_SUPERUS_HOST  → IP do servidor Node na LAN da loja (base HTTPS:3443)
//  - EXPO_PUBLIC_SUPERUS_FUNNEL→ URL pública do túnel (Tailscale Funnel)
//  - EXPO_PUBLIC_SUPERUS_PIN   → PIN do coletor (exigido fora de /api/status)
// O app sonda a LAN primeiro; se não alcançar, usa o túnel. Não há IP/porta
// para o usuário digitar.

const PORTA_LAN = '3443';

// Monta a base HTTPS da LAN a partir do IP. Host vazio/ausente → sem LAN (só túnel).
function montarLanBase(host) {
  const h = String(host == null ? '' : host).trim();
  return h ? `https://${h}:${PORTA_LAN}` : '';
}

const defaults = Object.freeze({
  lanBase: montarLanBase(process.env.EXPO_PUBLIC_SUPERUS_HOST),
  funnelBase: String(process.env.EXPO_PUBLIC_SUPERUS_FUNNEL || '').trim().replace(/\/$/, ''),
  pin: process.env.EXPO_PUBLIC_SUPERUS_PIN || '',
});

module.exports = { defaults, montarLanBase, PORTA_LAN };
