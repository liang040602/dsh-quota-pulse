import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8')
const exists = relative => fs.existsSync(path.join(root, relative))
const manifest = JSON.parse(read('package.json'))

assert.equal(manifest.name, 'dsh-usage-query')
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
assert.equal(manifest.type, 'module')
assert.ok(manifest.dsh?.bundle?.patch, 'dsh.bundle.patch is required')
assert.ok(manifest.dsh?.client?.platform === 'web', 'web client manifest is required')
assert.ok(exists(manifest.dsh.bundle.patch), 'bundle patch must exist')
for (const [key, target] of Object.entries(manifest.exports)) {
  if (key.includes('*')) continue
  assert.ok(exists(target), `export ${key} -> ${target} must exist`)
}
for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'README.zh.md', 'LICENSE', 'CHANGELOG.md', 'docs/architecture.md']) {
  assert.ok(exists(entry), `${entry} must exist`)
  assert.ok(manifest.files.some(pattern => entry === pattern || entry.startsWith(`${pattern}/`)), `${entry} must be listed in files`)
}

const icon = fs.statSync(path.join(root, 'icon.svg'))
assert.ok(icon.size < 256 * 1024, 'icon must be under 256 KiB')
assert.match(read('icon.svg'), /<svg[^>]+viewBox="0 0 64 64"/)

for (const locale of ['en', 'zh']) {
  const data = JSON.parse(read(`locale/${locale}.json`))
  assert.ok(typeof data.meta?.title === 'string' && data.meta.title.length > 0, `${locale} title`)
  assert.ok(typeof data.meta?.description === 'string' && data.meta.description.length > 0, `${locale} description`)
  assert.equal(data.meta.detail, undefined, 'no unverified detail image is declared')
  assert.ok(data.meta.description.length <= 1200, `${locale} description stays concise`)
}

assert.ok(typeof manifest.repository?.url === 'string', 'repository.url is required for the marketplace / npm link')
assert.match(manifest.repository.url, /^git\+https:\/\/github\.com\/[A-Za-z0-9_.-]+\/dsh-usage-query\.git$/)
assert.equal(manifest.homepage, manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '#readme'))
assert.equal(manifest.bugs.url, manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '/issues'))

for (const file of ['README.md', 'README.zh.md', 'package.json', 'docs/architecture.md']) {
  const text = read(file)
  assert.equal(/github:(?:OWNER|OWNER\/)|github\.com\/OWNER\//i.test(text), false, `${file} still contains an OWNER placeholder`)
  assert.equal(/TODO|TBD/.test(text), false, `${file} still contains a TODO/TBD marker`)
}
for (const field of ['author', 'license']) assert.ok(manifest[field], `package.json ${field} is required`)
assert.equal(manifest.license, 'MIT')
assert.ok(Array.isArray(manifest.peerDependencies?.['@deepseek-ai/schemastery']) === false || manifest.peerDependencies?.['@deepseek-ai/schemastery'])
assert.equal(Object.hasOwn(manifest.dependencies ?? {}, '@deepseek-ai/schemastery'), false, 'official schemastery remains a peer dependency')
assert.ok(manifest.engines?.dsh === '^0.3.0-rc.3')

console.log(`release metadata OK: ${manifest.name}@${manifest.version}`)
console.log(`repository: ${manifest.homepage}`)
