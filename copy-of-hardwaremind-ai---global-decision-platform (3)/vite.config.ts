import path from 'path';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function versionServiceWorker(): Plugin {
    return {
        name: 'aiva-version-service-worker',
        apply: 'build',
        async generateBundle() {
            const buildId = process.env.DEPLOY_ID || process.env.COMMIT_REF?.slice(0, 12) || randomUUID();
            const source = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
            const placeholder = "'__AIVA_BUILD_ID__'";
            if (!source.includes(placeholder)) this.error('Service worker build ID placeholder is missing.');
            this.emitFile({
                type: 'asset',
                fileName: 'sw.js',
                source: source.replace(placeholder, () => JSON.stringify(buildId)),
            });
        },
    };
}

function publishCardFacts(): Plugin {
    return {
        name: 'aiva-publish-card-facts',
        apply: 'build',
        async generateBundle() {
            for (const fileName of ['utils/cardFacts.mjs', 'utils/cardFacts.css']) {
                const source = await readFile(new URL('./' + fileName, import.meta.url), 'utf8');
                this.emitFile({ type: 'asset', fileName, source });
            }
        },
    };
}

export default defineConfig(({ mode }) => {
    return {
      base: './',
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react(), versionServiceWorker(), publishCardFacts()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        // Optimize chunk size
        chunkSizeWarningLimit: 1000,
        rollupOptions: {
          output: {
            // Manual chunk splitting for better caching
            manualChunks: {
              // React core
              'react-vendor': ['react', 'react-dom', 'react-router-dom'],
              // Three.js and 3D libraries
              'three-vendor': ['three', '@react-three/fiber', '@react-three/drei'],
              // Charts library
              'charts-vendor': ['recharts'],
              // UI utilities
              'ui-vendor': ['lucide-react', 'clsx'],
            },
          },
        },
        // Enable CSS code splitting
        cssCodeSplit: true,
        // Minification settings (using esbuild for better performance)
        minify: 'esbuild',
        // Source maps for production debugging (optional)
        sourcemap: mode !== 'production',
      },
      // Optimize dependencies
      optimizeDeps: {
        include: ['react', 'react-dom', 'react-router-dom'],
        exclude: ['@react-three/fiber', '@react-three/drei'],
      },
    };
});
