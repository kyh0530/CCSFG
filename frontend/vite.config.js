import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  base: '/ccsfg/',   // [CCSFG] 사이트 경로 (운영 Nginx location /ccsfg, docs/deploy/nginx-ccsfg.conf)
  plugins: [react()],
  // 'xlsx'(커뮤니티판)는 셀 스타일 쓰기를 지원하지 않아, 동일 API의 스타일 지원 포크(xlsx-js-style)로 alias.
  // 기존 DataGrid 등 모든 화면의 import * as XLSX from 'xlsx'가 그대로 스타일 지원판을 사용.
  resolve: {
    alias: {
      xlsx: 'xlsx-js-style',
    },
  },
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
    chunkSizeWarningLimit: 2000,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/ccsfg/api': {
        target: process.env.VITE_API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/ccsfg/, ''),
      },
    },
  },
})
