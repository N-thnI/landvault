import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'LandVault',
        short_name: 'LandVault',
        description: 'Cloud AI on confidential land files, without the cloud seeing who or where.',
        theme_color: '#0F766E',
        background_color: '#ffffff',
        display: 'standalone',
      },
      workbox: {
        // Includes the bundled pdf.js worker (.mjs) and public/samples/*.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff,woff2,txt,pdf,docx,webmanifest}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Test the SDK's browser build: it is the one that has the on-device adapter.
    alias: { 'firebase/ai': fileURLToPath(new URL('./node_modules/@firebase/ai/dist/esm/index.esm.js', import.meta.url)) },
  },
});
