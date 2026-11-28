import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => ({
  plugins: [react()],
  server: command === 'serve' && mode === 'verification-development' ? {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/dev/admin-auth': {
        target: 'http://127.0.0.1:3311',
        headers: { 'x-verification-development': 'local-preview' },
      },
      '/api/v1/admin/verification-requests': {
        target: 'http://127.0.0.1:3311',
        headers: { 'x-verification-development': 'local-preview' },
      },
    },
  } : undefined,
}))
