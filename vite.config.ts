import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': `http://127.0.0.1:${loadEnv(mode, process.cwd(), 'STUDIO_').STUDIO_PORT || 3000}` },
  },
  build: {
    rollupOptions: {
      output: { manualChunks: { timezone: ['luxon'] } },
    },
  },
}));
