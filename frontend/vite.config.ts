import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/icon-monochrome.svg'],
      manifest: {
        name: 'NexusCloud',
        short_name: 'Nexus',
        description: 'NexusCloud - Modern file management and sharing platform',
        theme_color: '#00F0FF',
        background_color: '#0B0F19',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
        orientation: 'any',
        start_url: '/',
        scope: '/',
        lang: 'en',
        dir: 'ltr',
        categories: ['productivity', 'utilities', 'files'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-monochrome.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'monochrome' },
        ],
        screenshots: [
          { src: 'icons/screenshot-wide.svg', sizes: '1280x720', type: 'image/svg+xml', form_factor: 'wide', label: 'NexusCloud Dashboard' },
          { src: 'icons/screenshot-narrow.svg', sizes: '390x844', type: 'image/svg+xml', form_factor: 'narrow', label: 'NexusCloud Mobile' },
        ],
        protocol_handlers: [
          { protocol: 'web+nexuscloud', url: '/?protocol-url=%s' },
        ],
        shortcuts: [
          { name: 'Dashboard', short_name: 'Home', url: '/', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Upload files', short_name: 'Upload', url: '/?action=upload', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'New folder', short_name: 'Folder', url: '/?action=new-folder', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Shared links', short_name: 'Shares', url: '/shares', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Favorites', short_name: 'Favs', url: '/favorites', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Profile', short_name: 'Profile', url: '/profile', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        share_target: {
          action: '/share-target',
          method: 'GET',
          enctype: 'application/x-www-form-urlencoded',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
      },
      workbox: {
        importScripts: ['sw-custom.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,ttf,otf,eot,webmanifest}'],
        globIgnores: ['**/*.map', 'assets/*.map'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/(api|uploads|webdav|s)\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css', expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: /\/api\/files(\?|$)/,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-files', networkTimeoutSeconds: 5, expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: /\/api\/share\/.*/,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-share', networkTimeoutSeconds: 5, expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: /\/uploads\/.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'uploads', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: /\/api\/(stats|activities|workspaces|trash|favorites)(\?|$)/,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-misc', networkTimeoutSeconds: 5, expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: /\/api\/pwa\/.*/,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-pwa', networkTimeoutSeconds: 5, expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 6 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:4000',
        changeOrigin: true,
        ws: true,
      },
      '/uploads': {
        target: process.env.VITE_API_URL || 'http://localhost:4000',
        changeOrigin: true,
      },
      '/webdav': {
        target: process.env.VITE_API_URL || 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep Vite/Rollup runtime helpers in the shared chunk; otherwise they can land
          // in a heavy library chunk (e.g. pdfjs) and force it into the first page load.
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers') || id.includes('vite/modulepreload-polyfill')) {
            return 'vendor';
          }
          if (id.includes('node_modules')) {
            if (id.includes('prettier')) {
              return 'prettier';
            }
            if (id.includes('papaparse')) {
              return 'papaparse';
            }
            if (id.includes('pdfjs-dist')) {
              return 'pdfjs-dist';
            }
            if (id.includes('@monaco-editor') || id.includes('monaco-editor')) {
              return 'monaco-editor';
            }
            if (id.includes('@tiptap') || id.includes('prosemirror') || id.includes('y-prosemirror')) {
              return 'tiptap';
            }
            if (id.includes('konva')) {
              return 'konva';
            }
            if (id.includes('framer-motion')) {
              return 'motion';
            }
            if (id.includes('react-icons')) {
              return 'icons';
            }
            if (id.includes('dexie')) {
              return 'dexie';
            }
            if (id.includes('recharts')) {
              return 'recharts';
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) {
              return 'vendor';
            }
          }
        },
      },
    },
  },
});
