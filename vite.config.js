
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Identifica quando estamos preparando o APK Android
const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';

// Site mantém seu caminho original.
// Android utiliza caminhos relativos.
const basePath = isCapacitorBuild
  ? './'
  : (process.env.BASE_PATH || '/RFN-Controle_Ponto/');

// React será utilizado nos dois ambientes.
const plugins = [
  react()
];

// PWA continua funcionando na versão web.
// No APK, não registramos service worker.
if (!isCapacitorBuild) {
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
