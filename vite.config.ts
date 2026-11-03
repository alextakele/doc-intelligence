import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3003,
        host: '0.0.0.0',
      },
      plugins: [react()],
      css: {
        postcss: './postcss.config.js',
      },
      define: {
        'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY),
        'process.env.VITE_GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY),
        'process.env.JWT_SECRET': JSON.stringify(env.JWT_SECRET || 'niis-secret-key-change-in-production')
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        // Optimize bundle size with esbuild (faster than terser)
        minify: 'esbuild',
        // Code splitting configuration
        rollupOptions: {
          output: {
            manualChunks: {
              // Vendor chunks for better caching
              'react-vendor': ['react', 'react-dom'],
              'charts': ['recharts'],
              'icons': ['lucide-react'],
              'ai-services': ['@google/genai'],
            },
          },
        },
        // Chunk size warnings
        chunkSizeWarningLimit: 1000,
        // Source maps for debugging (disable in production for smaller size)
        sourcemap: mode !== 'production',
      },
      // Optimize dependencies
      optimizeDeps: {
        include: ['react', 'react-dom', 'lucide-react', '@google/genai'],
      },
    };
});
