import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/webcc/',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules/recharts')) return 'recharts'
          if (id.includes('node_modules/xlsx')) return 'xlsx'
        },
    },
    },
    chunkSizeWarningLimit: 1000,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://www.cube-tech.co.kr',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
