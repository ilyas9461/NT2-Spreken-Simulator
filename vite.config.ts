import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { nt2BackendPlugin } from './server/apiPlugin'

export default defineConfig(({ mode }) => {
  const projectRoot = process.env.NT2_APP_ROOT || process.cwd()
  const env = loadEnv(mode, process.env.NT2_ENV_DIR || process.cwd(), '')

  return {
    root: projectRoot,
    plugins: [react(), nt2BackendPlugin(env.GEMINI_API_KEY)],
    server: {
      host: '127.0.0.1',
      port: 5300,
    },
  }
})
