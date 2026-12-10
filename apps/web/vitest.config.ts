import { defaultServerConditions } from 'vite'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    // Las pruebas corren en Node (SSR): también ahí @trazo/shared se toma del código fuente.
    ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      setupFiles: ['tests/setup.ts'],
    },
  }),
)
