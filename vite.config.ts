import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the same build runs in Capacitor's WebView and on any static host
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 4096,
    reportCompressedSize: true,
  },
});
