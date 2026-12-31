import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const isCI = process.env.GITHUB_ACTIONS === 'true'

const PACKAGES = [
  { name: '@lingshugroup/corekit-api', dir: 'packages/api/', aliases: ['api', 'corekit-api', '@lingshugroup/corekit-api'] },
  { name: '@lingshugroup/corekit-monitor', dir: 'packages/monitor/', aliases: ['monitor', 'corekit-monitor', '@lingshugroup/corekit-monitor'] },
]
const COMMON_ALIASES = new Set(['all', 'corekit', '@lingshugroup/corekit'])

function run(cmd, args) {
  return execFileSync(cmd, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
}

function runInherit(cmd, args) {
  execFileSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}

function setOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT
  if (file)
    appendFileSync(file, `${key}=${value}\n`)
  console.log(`[release] ${key}=${value}`)
}

const BUMP_WEIGHT = { major: 3, minor: 2, patch: 1 }

function parseCommitBump(subject, body) {
  const match = subject.trim().match(/^([a-zA-Z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)/)

  if (!match)
    return null

  const type = match[1].toLowerCase()
  const scope = (match[2] || '').trim()
  const breaking = Boolean(match[3]) || /BREAKING[ -]CHANGE\s*:/.test(body)

  let bump = null
  if (breaking)
    bump = 'major'
  else if (type === 'feat')
    bump = 'minor'
  else if (type === 'fix' || type === 'perf' || type === 'revert')
    bump = 'patch'

  return { type, scope, bump }
}

function packagesForCommit(commitHash, scope) {
  if (scope && COMMON_ALIASES.has(scope.toLowerCase()))
    return PACKAGES

  if (scope) {
    const matched = PACKAGES.filter(pkg => pkg.aliases.includes(scope.toLowerCase()))
    if (matched.length)
      return matched
  }

  const files = run('git', ['diff-tree', '--no-commit-id', '--root', '--name-only', '-r', commitHash])
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)

  return PACKAGES.filter(pkg => files.some(file => file.startsWith(pkg.dir)))
}

function getExistingChangesetFiles() {
  const changesetDir = join(rootDir, '.changeset')

  if (!existsSync(changesetDir))
    return []

  return readdirSync(changesetDir).filter(f => f.endsWith('.md') && f !== 'README.md')
}

function getManualChangesetBumps() {
  const bumps = new Map()

  for (const file of getExistingChangesetFiles()) {
    const content = readFileSync(join(rootDir, '.changeset', file), 'utf8')
    const frontmatter = content.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] || ''

    for (const line of frontmatter.split('\n')) {
      const match = line.match(/^"?([\w@/-]+)"?\s*:\s*(major|minor|patch)\s*$/)
      if (!match || !bumps.has(match[1]) || BUMP_WEIGHT[match[2]] > BUMP_WEIGHT[bumps.get(match[1])])
        bumps.set(match[1], match[2])
    }
  }

  return bumps
}

function main() {
  if (isCI)
    gitFetchAndAlignMain()

  const lastReleaseHash = run('git', ['log', '-n', '1', '--format=%H', '--grep=^chore(release):']).trim()
  const range = lastReleaseHash ? `${lastReleaseHash}..HEAD` : 'HEAD'
  console.log(`[release] 分析提交范围: ${range}`)

  const rawLog = run('git', ['log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e', range]).trim()
  const records = rawLog ? rawLog.split('\x1e').map(r => r.trim()).filter(Boolean) : []
  const commitBumps = new Map()
  const commitMessages = new Map()

  for (const record of records) {
    const [hash, subject, body = ''] = record.split('\x1f')
    const parsed = parseCommitBump(subject || '', body)

    if (!parsed?.bump)
      continue

    for (const pkg of packagesForCommit(hash, parsed.scope)) {
      const current = commitBumps.get(pkg.name)
      if (!current || BUMP_WEIGHT[parsed.bump] > BUMP_WEIGHT[current])
        commitBumps.set(pkg.name, parsed.bump)

      const messages = commitMessages.get(pkg.name) || []
      messages.push(subject.trim())
      commitMessages.set(pkg.name, messages)
    }
  }

  const manualBumps = getManualChangesetBumps()
  const allBumps = new Map([...commitBumps])

  for (const [name, bump] of manualBumps)
    if (!allBumps.has(name))
      allBumps.set(name, bump)

  if (allBumps.size === 0) {
    console.log('[release] 本次提交无影响发布包的 feat / fix / perf / breaking change，且没有待消费的 changeset，跳过发布。')
    setOutput('versioned', 'false')
    return
  }

  for (const [name, bump] of commitBumps)
    console.log(`[release] ${name} 升级级别: ${bump}`)

  if (commitBumps.size) {
    const body = [...commitBumps]
      .map(([name, bump]) => `"${name}": ${bump}`)
      .join('\n')
    const details = [...commitMessages.values()].flat().map(msg => `- ${msg}`).join('\n')
    const changesetFile = join(rootDir, '.changeset', `auto-${Date.now()}.md`)

    writeFileSync(changesetFile, `---\n${body}\n---\n\n${details}\n`, 'utf8')
  }

  runInherit('pnpm', ['changeset', 'version'])

  if (isCI) {
    git(['config', 'user.name', 'github-actions[bot]'])
    git(['config', 'user.email', 'github-actions[bot]@users.noreply.github.com'])
  }

  run('git', ['add', '-A'])

  if (!git(['status', '--porcelain']).trim()) {
    console.log('[release] 版本文件无变更，跳过提交与发布。')
    setOutput('versioned', 'false')
    return
  }

  runInherit('git', ['commit', '-m', 'chore(release): 自动更新版本号 [skip ci]'])

  if (isCI)
    runInherit('git', ['push', 'origin', 'HEAD:main'])

  setOutput('versioned', 'true')
}

function git(args) {
  return run('git', args)
}

function gitFetchAndAlignMain() {
  runInherit('git', ['fetch', 'origin', 'main', '--tags', '--force'])
  runInherit('git', ['checkout', '-B', 'main', 'origin/main'])
}

main()
