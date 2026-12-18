import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the build also works from Capacitor's file/WebView origin.
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1600,
  },
});
