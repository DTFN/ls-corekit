import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = join(rootDir, 'packages')
const outDir = join(rootDir, 'dist')

mkdirSync(outDir, { recursive: true })

for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  execFileSync('pnpm', ['pack', '--pack-destination', outDir], {
    cwd: join(packagesDir, entry.name),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}
