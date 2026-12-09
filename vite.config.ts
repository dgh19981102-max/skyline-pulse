import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  esbuild: {
    legalComments: 'none',
    drop: ['debugger'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    minify: 'esbuild',
    cssMinify: true,
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      treeshake: {
        moduleSideEffects: false,
        propertyReadSideEffects: false,
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-core';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
