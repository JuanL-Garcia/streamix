import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost',
        // Conserva el host y puerto publicos para firmar y validar enlaces de correo.
        changeOrigin: false,
      },
      '/.well-known/mercure': {
        target: 'http://localhost',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost',
        changeOrigin: true,
      },
    },
    host: '0.0.0.0',
  },
})
