import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The bundle Kiro Crew's AppHost lazy-imports from `ui.entry` (dist/index.mjs).
// Host modules stay EXTERNAL: the dashboard's import map provides them (one React,
// one SDK). Only qrcode-generator is bundled. Unminified so it can be reviewed.
export const HOST_MODULES = ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react', '@kirocrew/app-sdk', '@kirocrew/app-sdk/ui']

export default defineConfig({
  plugins: [react()],
  build: {
    lib: { entry: 'src/index.tsx', formats: ['es'], fileName: () => 'index.mjs' },
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    rollupOptions: { external: HOST_MODULES },
  },
})
