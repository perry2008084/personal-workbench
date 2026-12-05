import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist' },
  // Dev-mode proxy: the phase 2 backend runs on localhost:8080.
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
})
