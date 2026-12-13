import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Configuración exclusiva del entorno aislado; no cambia el proxy de desarrollo.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 15173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:18081', changeOrigin: false } },
  },
})
