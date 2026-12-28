import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'chrome110', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000, rollupOptions: { input: { index: 'index.html' } } }, server: { host: '127.0.0.1', hmr: false, watch: { ignored: ['**/shots/**'] } } });
