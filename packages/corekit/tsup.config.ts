import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    'api/index': 'src/api/index.ts',
    'monitor/index': 'src/monitor/index.ts',
  },
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2020',
  outDir: 'dist',
  external: [/^@lingshugroup\//],
})
