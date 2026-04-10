import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  base: '/webcc/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        kdk: resolve(__dirname, 'order/KDK/index.html'),
        kdkOrder: resolve(__dirname, 'order/KDK/order.html'),
      },
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules/react-dom/')) return 'react-vendor'
          if (id.includes('node_modules/react/'))     return 'react-vendor'
          if (id.includes('node_modules/recharts') ||
              id.includes('node_modules/react-smooth') ||
              id.includes('node_modules/react-transition-group') ||
              id.includes('node_modules/d3-') ||
              id.includes('node_modules/recharts-scale') ||
              id.includes('node_modules/victory-vendor')) return 'recharts'
          if (id.includes('node_modules/xlsx'))       return 'xlsx'
        },
    },
    },
    chunkSizeWarningLimit: 1000,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/webcc/api': {
        target: process.env.VITE_API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/webcc/, ''),
      },
    },
  },
})
