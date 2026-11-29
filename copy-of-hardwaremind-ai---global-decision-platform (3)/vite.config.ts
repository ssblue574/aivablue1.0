import path from 'path';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const editorialPreview = process.env.CONTEXT === 'deploy-preview' && process.env.REVIEW_ID === '1';
    return {
      base: editorialPreview ? '/' : './',
      define: {
        'import.meta.env.VITE_EDITORIAL_DEPTH_PREVIEW': JSON.stringify(editorialPreview),
      },
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [
        react(),
        {
          name: 'editorial-review-preview',
          generateBundle() {
            if (!editorialPreview) return;
            this.emitFile({
              type: 'asset',
              fileName: 'editorial-review.json',
              source: readFileSync(path.join(__dirname, 'data/editorialDepthPreview.enc.json'), 'utf8'),
            });
            this.emitFile({
              type: 'asset',
              fileName: 'editorial-review-access.json',
              source: readFileSync(path.join(__dirname, 'data/editorialReviewEntry.enc.json'), 'utf8'),
            });
          },
          transformIndexHtml: {
            order: 'pre',
            handler(html) {
              if (!editorialPreview) return html;
              return html
                .replace(/<script[^>]*src="https:\/\/(?:cdn\.tailwindcss\.com|unpkg\.com)[^"]*"[^>]*><\/script>/g, '')
                .replace(/<script>\s*tailwind\.config\s*=[\s\S]*?<\/script>/, '')
                .replace('<head>', "<head>\n    <meta name=\"referrer\" content=\"no-referrer\">\n    <meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'\">");
            },
          },
        },
      ],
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
