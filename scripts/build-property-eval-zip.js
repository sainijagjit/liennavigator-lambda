import { execSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Package dedicated property-eval Lambda (Claude + PDF only).
 * Source modules come from sibling backend; runtime is isolated from jobs worker.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backendRoot = resolve(root, '../liennavigator-backend')
const staging = resolve(root, '.deploy-staging-property-eval')
const dist = resolve(root, 'dist')
const zipPath = resolve(dist, 'LienNavigator-property-eval.zip')

if (!existsSync(backendRoot)) {
  console.error(`Backend not found at ${backendRoot}`)
  process.exit(1)
}

rmSync(staging, { recursive: true, force: true })
mkdirSync(staging, { recursive: true })
mkdirSync(dist, { recursive: true })

const copyPaths = [
  'modules/aiEvaluation',
  'database/Model/aiEvaluation.constants.js',
]

for (const rel of copyPaths) {
  const from = resolve(backendRoot, rel)
  if (!existsSync(from)) {
    console.error(`Missing required backend path: ${rel}`)
    process.exit(1)
  }
  const to = resolve(staging, rel)
  mkdirSync(dirname(to), { recursive: true })
  cpSync(from, to, { recursive: true })
}

cpSync(
  resolve(root, 'src/property-eval/handler.js'),
  resolve(staging, 'index.js')
)

const backendPkg = JSON.parse(readFileSync(resolve(backendRoot, 'package.json'), 'utf8'))
const pick = (name) => {
  const version = backendPkg.dependencies?.[name]
  if (!version) {
    console.error(`Missing dependency in backend package.json: ${name}`)
    process.exit(1)
  }
  return version
}

const workerPkg = {
  name: 'liennavigator-property-eval',
  private: true,
  version: '1.0.0',
  dependencies: {
    '@anthropic-ai/sdk': pick('@anthropic-ai/sdk'),
    dotenv: pick('dotenv'),
    'pdf-parse': pick('pdf-parse'),
  },
}

writeFileSync(resolve(staging, 'package.json'), `${JSON.stringify(workerPkg, null, 2)}\n`)

console.log('Installing property-eval production dependencies…')
execSync('npm install --omit=dev --no-fund --no-audit', {
  cwd: staging,
  stdio: 'inherit',
})

if (existsSync(zipPath)) rmSync(zipPath)

console.log('Creating property-eval zip…')
execSync(
  [
    `zip -qr "${zipPath}" .`,
    '-x "*.git*"',
    '-x "*/*.test.js"',
    '-x "*/test/*"',
    '-x "*.map"',
  ].join(' '),
  { cwd: staging, stdio: 'inherit' }
)

rmSync(staging, { recursive: true, force: true })

const sizeMb = (statSync(zipPath).size / (1024 * 1024)).toFixed(1)
console.log(`Created ${zipPath} (${sizeMb} MB)`)
console.log('AWS handler: index.handler')
