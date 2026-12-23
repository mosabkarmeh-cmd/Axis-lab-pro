import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Axis Lab Pro — محرك التصميم والتصنيع الرقمي بالليزر',
          short_name: 'AxisLab',
          description:
            'بيئة CAD/CAM احترافية لتصميم وتفريغ وتعشيش وتصدير ملفات الليزر AutoCAD R12 DXF مع عمل كامل دون إنترنت وحفظ محلي آمن.',
          theme_color: '#070A0F',
          background_color: '#070A0F',
          display: 'standalone',
          orientation: 'any',
          lang: 'ar',
          dir: 'rtl',
          start_url: '/',
          scope: '/',
          categories: ['design', 'productivity', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**', 'og-image.png'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: '/index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'fontawesome-cdn-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        jimp: path.resolve(import.meta.dirname, 'src/shims/empty-jimp.cjs'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('three')) return 'vendor-three';
              if (id.includes('opentype.js')) return 'vendor-opentype';
              if (id.includes('potrace')) return 'vendor-potrace';
              if (id.includes('imagetracerjs')) return 'vendor-imagetracer';
              if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) {
                return 'vendor-react';
              }
              return undefined;
            }
            if (
              id.includes('AxisLab_CategoryRegistry_Final_3D') ||
              id.includes('AxisLab_IslamicPatternsEngine') ||
              id.includes('AxisLab_ExpandedCatalogEngine') ||
              id.includes('AxisLab_NewSectorShapesEngine') ||
              id.includes('AxisLab_ExtendedBoxes')
            ) {
              return 'engine-catalog';
            }
            if (
              id.includes('AxisLab_NestingEngine') ||
              id.includes('AxisLab_EvolutionaryNesting') ||
              id.includes('AxisLab_MultiSheetEngine')
            ) {
              return 'engine-nesting';
            }
            if (
              id.includes('AxisLab_GeometryCognitionEngine') ||
              id.includes('AxisLab_PreflightEngine') ||
              id.includes('AxisLab_LaserPathOptimizer')
            ) {
              return 'engine-cognition';
            }
            if (
              id.includes('AxisLab_UniversalImportEngine') ||
              id.includes('AxisLab_DxfImporter')
            ) {
              return 'engine-import';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/*.json',
                '**/*.log',
                '**/*.tmp',
                '**/*.bak',
                '**/temp/**',
                '**/tmp/**',
                '**/logs/**',
                '**/cache/**',
                '**/backups/**',
                '**/autosave/**',
                '**/userData/**',
                '**/node_modules/**',
                '**/.git/**',
              ],
            },
    },
  };
});
