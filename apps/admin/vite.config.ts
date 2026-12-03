import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In dev, the API runs on :3000 and expects ADMIN_HOST=localhost.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
      '/_u': { target: 'http://localhost:3000' },
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});
