/**
 * Repository secret scan — fast, dependency-free, CI-friendly.
 *
 * Scope: by default, files tracked by git (plus untracked, non-ignored files)
 * under the repository root, excluding build output and the lockfile (which
 * legitimately contains registry integrity hashes). `--artifacts` scans the
 * production `.output/` tree instead — a built bundle is a release artifact and
 * must not carry a credential that source scanning would miss.
 *
 * It looks for *credential shapes*, not the words "secret" or "password", so
 * documentation that merely names a variable does not fail the scan.
 * Exit code 1 when a finding is reported; findings never echo the full match.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'

const SKIP_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.pdf', '.zip'])
const SKIP_PATHS = [/^pnpm-lock\.yaml$/, /^node_modules\//, /^\.nuxt\//, /^\.output\//, /^coverage\//]

interface Rule {
  name: string
  pattern: RegExp
  /** Values that look like placeholders are allowed. */
  allow?: RegExp
}

// Placeholder markers used by .env.example and docs.
const PLACEHOLDER =
  /(change[-_ ]?me|placeholder|example|dummy|sample|xxxx|<[^>]+>|\$\{[^}]+\}|your[-_ ]|replace[-_ ]?me)/i

const RULES: Rule[] = [
  {
    name: 'postgres-uri-with-password',
    pattern: /postgres(?:ql)?:\/\/[^\s:@/"']+:(?!\*)[^\s:@/"']{6,}@[^\s/"']+/g,
    allow: PLACEHOLDER,
  },
  { name: 'private-key-block', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { name: 'aws-access-key', pattern: /AKIA[0-9A-Z]{16}/g },
  { name: 'github-token', pattern: /gh[pousr]_[A-Za-z0-9]{36,}/g },
  { name: 'slack-token', pattern: /xox[abprs]-[A-Za-z0-9-]{10,}/g },
  { name: 'google-api-key', pattern: /AIza[0-9A-Za-z\-_]{35}/g },
  { name: 'jwt', pattern: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { name: 'basic-auth-uri', pattern: /https?:\/\/[^\s:@/"']+:[^\s:@/"']{6,}@[^\s/"']+/g, allow: PLACEHOLDER },
]

const artifactMode = process.argv.includes('--artifacts')

function candidateFiles(): string[] {
  if (artifactMode) {
    if (!existsSync('.output')) {
      console.error('Artifact scan requested but .output/ does not exist; run the production build first.')
      process.exit(1)
    }
    return readdirSync('.output', { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => `${entry.parentPath}/${entry.name}`.replace(/^\.\//, ''))
      .filter((file) => !file.endsWith('.map'))
  }
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  return output.split('\0').filter(Boolean)
}

const findings: Array<{ rule: string; file: string; line: number }> = []

for (const file of candidateFiles()) {
  if (!artifactMode && SKIP_PATHS.some((pattern) => pattern.test(file))) continue
  if (SKIP_EXTENSIONS.has(extname(file).toLowerCase())) continue
  let content: string
  try {
    content = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  const lines = content.split(/\r?\n/)
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = rule.pattern.exec(line)) !== null) {
        if (rule.allow?.test(match[0])) continue
        findings.push({ rule: rule.name, file, line: index + 1 })
      }
    }
  })
}

if (findings.length > 0) {
  console.error(`Secret scan failed with ${findings.length} finding(s):`)
  for (const finding of findings) {
    console.error(` - ${finding.rule} in ${finding.file}:${finding.line}`)
  }
  process.exit(1)
}
console.log(
  artifactMode
    ? 'Secret scan clean (.output build artifacts).'
    : 'Secret scan clean (tracked + untracked non-ignored files).',
)
