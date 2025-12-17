import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // allow access from network (useful when using --host or different IPs)
    host: true,
    port: 5173,
    strictPort: false,
    // HMR websocket settings — explicitly target localhost/ws so clients
    // connect reliably even when run with --host
    hmr: {
      protocol: 'ws',
      host: 'localhost',
      port: 5173
    }
  }
})
