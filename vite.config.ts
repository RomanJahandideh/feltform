/// <reference types="vitest" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { criticMiddleware } from './server/critic-middleware';

/**
 * Mounts the optional external critic at /api/critic in `npm run dev` and `npm run preview` only.
 * The static GitHub Pages build contains no server code and no key.
 */
function criticServer(env: Record<string, string>): Plugin {
  return {
    name: 'feltform-critic-server',
    configureServer(server) {
      server.middlewares.use('/api/critic', criticMiddleware(env));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/critic', criticMiddleware(env));
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load ALL env vars (third arg '') server-side only; nothing here is exposed to the client bundle.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // GitHub Pages serves the app from /feltform/.
    base: process.env.VITE_BASE ?? '/feltform/',
    plugins: [react(), criticServer(env)],
    worker: { format: 'es' },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
            r3f: ['@react-three/fiber', '@react-three/drei'],
            react: ['react', 'react-dom'],
          },
        },
      },
    },
    test: {
      include: ['tests/**/*.test.{ts,tsx}'],
      environment: 'node',
      environmentMatchGlobs: [['tests/**/*.test.tsx', 'jsdom']],
      setupFiles: ['tests/setup.ts'],
    },
  };
});
