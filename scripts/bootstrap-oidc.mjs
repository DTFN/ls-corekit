import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REGISTRY = 'https://registry.npmjs.org'
const REPO = 'DTFN/ls-corekit'
const WORKFLOW_FILE = 'release.yml'

const PACKAGES = [
  { dir: 'packages/api', name: '@lingshugroup/corekit-api' },
  { dir: 'packages/monitor', name: '@lingshugroup/corekit-monitor' },
]

function runQuiet(cmd, args) {
  return execFileSync(cmd, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  })
}

function runInteractive(cmd, args, cwd = rootDir) {
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
}

function readPkgVersion(relDir) {
  const pkgPath = join(rootDir, relDir, 'package.json')
  return JSON.parse(readFileSync(pkgPath, 'utf8')).version
}

function getRegistryVersion(pkgName) {
  try {
    return runQuiet('npm', ['view', `${pkgName}@latest`, 'version', `--registry=${REGISTRY}`]).trim() || null
  }
  catch {
    return null
  }
}

function ensureNpmVersion() {
  const current = runQuiet('npm', ['--version']).trim()
  const [major, minor] = current.split('.').map(Number)

  if (major > 11 || (major === 11 && minor >= 21))
    return

  console.log(`当前 npm 版本 ${current} 较低，自动升级至 npm@11.21.0...`)
  runInteractive('npm', ['install', '-g', 'npm@11.21.0', `--registry=${REGISTRY}`])
}

function ensureLoggedIn() {
  try {
    const user = runQuiet('npm', ['whoami', `--registry=${REGISTRY}`]).trim()
    console.log(`✔ 当前 npm 登录账号: ${user}（仅本次初始化使用）`)
  }
  catch {
    console.error('\n未检测到本机 npm 登录状态。请先在终端执行下面这条命令完成登录（浏览器点一下授权即可），然后重新运行本脚本：\n')
    console.error(`  npm login --registry=${REGISTRY}\n`)
    process.exit(1)
  }
}

async function main() {
  console.log('=== 1/5 检查本机 npm 版本与登录状态 ===')
  ensureNpmVersion()
  ensureLoggedIn()

  console.log('\n=== 2/5 构建两个发布包 ===')
  runInteractive('pnpm', ['build'])

  console.log('\n=== 3/5 发布到 npm（npm 上已存在同版本会自动跳过） ===')
  for (const pkg of PACKAGES) {
    const localVersion = readPkgVersion(pkg.dir)
    const remoteVersion = getRegistryVersion(pkg.name)

    if (remoteVersion === localVersion) {
      console.log(`跳过 ${pkg.name}@${localVersion}（npm 上已存在）`)
      continue
    }

    console.log(`\n发布 ${pkg.name}@${localVersion} 到 npm（若提示 2FA/OTP，请按终端提示在浏览器确认或输入验证码）...`)
    runInteractive('pnpm', ['publish', '--access', 'public', '--no-git-checks', `--registry=${REGISTRY}`], join(rootDir, pkg.dir))
  }

  console.log('\n=== 4/5 使用 npm trust 绑定 GitHub Actions OIDC（首次会要求一次 2FA 验证） ===')
  console.log('提示：在浏览器完成 2FA 时，如出现「跳过接下来 5 分钟 2FA / Skip 2FA for 5 minutes」选项，请勾选它。\n')

  for (const { name } of PACKAGES) {
    console.log(`绑定 Trusted Publisher: ${name} -> ${REPO} (${WORKFLOW_FILE})`)

    try {
      runInteractive('npm', [
        'trust',
        'github',
        name,
        `--repo=${REPO}`,
        `--file=${WORKFLOW_FILE}`,
        '--allow-publish',
        '--yes',
        `--registry=${REGISTRY}`,
      ])
      console.log(`✔ ${name} Trusted Publisher 配置完成`)
    }
    catch {
      console.warn(`! ${name} 绑定命令返回非零状态（若提示 trusted publisher 已存在，则属正常可忽略；其他原因请查看上方输出）。`)
    }
  }

  console.log('\n=== 5/5 生成 OIDC 激活验证 changeset ===')
  const activateFile = join(rootDir, '.changeset', 'activate-oidc.md')
  if (!existsSync(activateFile)) {
    writeFileSync(activateFile, `---\n${PACKAGES.map(p => `"${p.name}": minor`).join('\n')}\n---\n\n启用 OIDC Trusted Publishing 自动发版\n`, 'utf8')
  }
  console.log('已准备好 .changeset/activate-oidc.md')

  console.log('\n============================================================')
  console.log('初始化完成！最后一步：把当前所有改动提交并合并到 main 分支。')
  console.log('合并到 main 后 CI 会自动升版并用 OIDC 免 Token 发布两个包，')
  console.log('跑通这一次后，以后只需在 dev 开发并合并到 main 即可全自动发版！')
  console.log('============================================================\n')
  console.log('可执行的提交命令（请确认当前分支后再执行）：')
  console.log('  git add -A')
  console.log('  git commit -m "chore(release): 只发布 api 与 monitor 两个独立包并配置 OIDC 自动发版"')
  console.log('  git push origin HEAD\n')
}

main().catch((err) => {
  console.error('\n初始化脚本中断：', err?.message || err)
  console.error('提示：本脚本支持重复运行，已发布的版本和已跳过的步骤会自动略过，修复问题后再次执行 pnpm bootstrap:oidc 即可。\n')
  process.exit(1)
})
