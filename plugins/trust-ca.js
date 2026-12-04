// Config plugin do Expo: faz o Android confiar na CA da loja (certificado
// autoassinado do servidor HTTPS da LAN, instalado 1x no aparelho) além das CAs
// do sistema (usadas pelo túnel público, que tem certificado válido).
//
// Por que: o Android 7+ ignora certificados instalados pelo usuário a menos que
// o app declare uma Network Security Config. Sem isto, o modo Loja (https://IP:3443)
// falharia o handshake TLS. O túnel (Funnel) usa CA pública e já seria confiável.
//
// Escopo: confia em "system" + "user" em todos os domínios, e proíbe tráfego em
// texto puro (tudo é HTTPS agora). Confiar em CAs instaladas pelo usuário é um
// risco pequeno e aceitável para uma ferramenta interna; reavalie se o app sair
// do uso interno da loja.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system"/>
      <certificates src="user"/>
    </trust-anchors>
  </base-config>
</network-security-config>
`;

module.exports = function withTrustCa(config) {
  // Escreve res/xml/network_security_config.xml durante o prebuild.
  config = withDangerousMod(config, ['android', async (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'network_security_config.xml'), XML);
    return cfg;
  }]);
  // Aponta o <application> para o config.
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application && cfg.modResults.manifest.application[0];
    if (app && app.$) app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return cfg;
  });
  return config;
};
