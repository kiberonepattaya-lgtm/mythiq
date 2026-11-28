import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Source entry is app.html. `bun run build` bundles JS + CSS into one file
// and writes it to ./index.html, which works by simply double-clicking (file://).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile()],
  build: {
    rollupOptions: { input: 'app.html' },
  },
})
