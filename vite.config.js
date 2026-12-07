
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Identifica os ambientes de compilação.
const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';
const isElectronBuild = process.env.ELECTRON_BUILD === 'true';

// Android e Windows utilizam caminhos relativos.
// O site mantém o caminho original.
const basePath = (isCapacitorBuild || isElectronBuild)
  ? './'
  : (process.env.BASE_PATH || '/RFN-Controle_Ponto/');

const plugins = [
  react()
];

// PWA funciona somente na versão web.
if (!isCapacitorBuild && !isElectronBuild) {
  plugins.push(
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'logo-rfn.svg',
        'logo.png'
      ],
      manifest: {
        name: 'PontoFacil - RFNTecnologia',
        short_name: 'PontoFacil',
        description: 'Sistema de controle de ponto',
        theme_color: '#1a1a2e',
        background_color: '#ffffff',
        display: 'standalone',
        lang: 'pt-BR',
        start_url: basePath,
        scope: basePath,
        icons: [
          {
            src: 'logo.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  );
}

export default defineConfig({
  base: basePath,
  plugins
});
