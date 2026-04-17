import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/webcc-mobile/',   // Nginx 하위 경로 배포용

  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',   // 새 버전 배포 시 자동 업데이트
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],

      manifest: {
        name: '큐브ASP',
        short_name: '큐브ASP',
        description: '큐브ASP 매장 관리',
        theme_color: '#00c896',
        background_color: '#ffffff',
        display: 'standalone',       // 앱처럼 전체화면 실행
        orientation: 'portrait',     // 세로 고정
        scope: '/webcc-mobile/',
        start_url: '/webcc-mobile/',
        icons: [
          {
            src: '/webcc-mobile/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/webcc-mobile/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },

      workbox: {
        // API 응답은 캐시하지 않음 (항상 최신 데이터)
        navigateFallback: '/webcc-mobile/index.html',
        importScripts: ['sw-push.js'],   // Web Push 이벤트 핸들러
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: 'NetworkOnly',   // API는 캐시 없이 항상 서버에서
          },
        ],
      },
    }),
  ],

  server: {
    port: 5174,   // PC 프론트(5173)와 포트 충돌 방지
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/webcc/': {
        target: 'https://www.cube-tech.co.kr',   // PC 프론트 리소스 (/webcc-mobile/ 제외)
        changeOrigin: true,
        secure: false,
      },
    },
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // react-smooth, react-transition-group은 recharts 의존성이라 같이 묶음
          if (id.includes('recharts') ||
              id.includes('react-smooth') ||
              id.includes('react-transition-group') ||
              id.includes('d3-') ||
              id.includes('victory-vendor')) return 'vendor-recharts';
          // React 본체만 엄밀히 매칭 (react-* 파생 패키지 제외)
          if (id.match(/node_modules\/(react|react-dom|scheduler)\//)) return 'vendor-react';
          return 'vendor';
        },
      },
    },
  },
});
