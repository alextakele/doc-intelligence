import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// No `define` block: nothing from the server environment is inlined into
// the bundle. Vite exposes only variables prefixed VITE_ (the two API base
// URLs), and no model provider key is ever read in browser code.
export default defineConfig(({ mode }) => ({
  server: {
    port: 3003,
    host: '0.0.0.0',
  },
  plugins: [react()],
  css: {
    postcss: './postcss.config.js',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          icons: ['lucide-react'],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
    sourcemap: mode !== 'production',
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'lucide-react'],
  },
}));
