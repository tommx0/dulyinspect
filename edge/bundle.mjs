// Bundles every Edge Function with its npm packages into one file, so that nothing is loaded from the internet at runtime.
//   node bundle.mjs <functions directory> <output directory>
// The versions and checksums come from package-lock.json (npm ci). The build fails if a function imports a package that is not
// listed in package.json, a version other than the installed one, or anything by URL.
import { build } from 'esbuild'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const [from, to] = process.argv.slice(2).map((p) => resolve(p))
const listed = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).dependencies
const used = new Set()

/** "2" and "2.117" cover 2.117.2, "3.4.5" only itself */
const covers = (wanted, installed) => /^\d+(\.\d+){0,2}$/.test(wanted) && `${installed}.`.startsWith(`${wanted}.`)

const npmPackages = {
  name: 'npm-packages',
  setup(b) {
    b.onResolve({ filter: /^npm:/ }, async ({ path, kind }) => {
      const m = /^npm:((?:@[^/@]+\/)?[^/@]+)@([^/]+)$/.exec(path)
      if (!m) return { errors: [{ text: `${path}: expected npm:<package>@<version>` }] }
      const [, name, wanted] = m
      if (!listed[name]) return { errors: [{ text: `${name} is missing in edge/package.json` }] }
      const installed = JSON.parse(readFileSync(join(HERE, 'node_modules', name, 'package.json'), 'utf8')).version
      if (!covers(wanted, installed)) return { errors: [{ text: `${name}: the function wants ${wanted}, edge/package.json has ${installed}` }] }
      return b.resolve(name, { kind, resolveDir: HERE })
    })
    b.onResolve({ filter: /^(https?|jsr):/ }, ({ path }) => ({ errors: [{ text: `${path}: would be loaded from the internet at runtime` }] }))
  },
}

// Node's built-in modules must not appear as imports: on seeing "node:…", the Edge Runtime loads @types/node from npm before it
// starts the function. Fetched through process.getBuiltinModule instead.
const nodeModules = {
  name: 'node-modules',
  setup(b) {
    b.onResolve({ filter: /^[a-z]/ }, ({ path }) => {
      const name = path.replace(/^node:/, '')
      return path.startsWith('node:') || builtinModules.includes(name) ? { path: name, namespace: 'node-module' } : undefined
    })
    b.onLoad({ filter: /.*/, namespace: 'node-module' }, ({ path }) => ({ contents: `module.exports = process.getBuiltinModule('node:${path}')`, loader: 'js' }))
  },
}

const names = readdirSync(from).filter((n) => existsSync(join(from, n, 'index.ts')))
if (!names.length) throw new Error(`No functions in ${from}`)
for (const name of names) {
  const { metafile } = await build({
    entryPoints: [join(from, name, 'index.ts')],
    outfile: join(to, name, 'index.js'),
    bundle: true, format: 'esm', platform: 'node', target: 'es2022', charset: 'utf8', metafile: true, logLevel: 'warning',
    plugins: [npmPackages, nodeModules], inject: [join(HERE, 'node-globals.js')], define: { global: 'globalThis' },
  })
  const open = Object.values(metafile.outputs).flatMap((o) => o.imports)
  if (open.length) throw new Error(`${name}: still imported at runtime: ${open.map((i) => i.path).join(', ')}`)
  for (const file of Object.keys(metafile.inputs)) {
    const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(file)
    if (m) used.add(m[1])
  }
}

// Licence texts of the bundled packages
const texts = [...used].sort().map((name) => {
  const dir = join(HERE, 'node_modules', name)
  const { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|unlicense|copying)/i.test(f))
  return `${name} ${version} (${license})\n\n${file ? readFileSync(join(dir, file), 'utf8').trim() : 'No licence text included in the package.'}\n`
})
mkdirSync(to, { recursive: true })
writeFileSync(join(to, 'THIRD-PARTY-LICENSES.txt'), texts.join(`\n${'-'.repeat(80)}\n\n`))
console.log(`${names.length} functions bundled: ${names.join(', ')}\nPackages: ${[...used].sort().join(', ')}`)
