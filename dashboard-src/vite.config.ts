import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { version } from './package.json'

const ASSET_MANIFEST_NAME = 'asset-manifest.json'
const EARTH_TEXTURE_BASE_URL =
  'https://raw.githubusercontent.com/Zephyruso/zashboard/v3.30.0/src/assets/images/earth'
const EARTH_TEXTURES: Record<string, string> = {
  'background.jpg': 'd19468ddf451851dfa74bfd85637f43533200631319ffa90cc822d4049eee604',
  'earth-day.webp': 'aa5747bcb1b266398bcab12953a0ce3967742e46272f8e02600f78c75bbaea3f',
  'earth-night.webp': 'f2ac2fc5331ee4169da429d66dae20c0b1655f3bbdaedb9e54e3b38807b72805',
  'earth-surface.webp': '21493a3bfe4e9cca2c8a0044e04e91282621454d3370c2a2c317e9c6ad98b4dd',
}

const ensureEarthTextures = (): Plugin => ({
  name: 'dashboard-ensure-earth-textures',
  async buildStart() {
    const dir = fileURLToPath(new URL('./src/assets/images/earth', import.meta.url))
    mkdirSync(dir, { recursive: true })
    for (const [name, expectedSha256] of Object.entries(EARTH_TEXTURES)) {
      const target = join(dir, name)
      if (existsSync(target)) continue
      const response = await fetch(`${EARTH_TEXTURE_BASE_URL}/${name}`)
      if (!response.ok) {
        throw new Error(`Failed to fetch earth texture ${name}: HTTP ${response.status}`)
      }
      const bytes = Buffer.from(await response.arrayBuffer())
      const actualSha256 = createHash('sha256').update(bytes).digest('hex')
      if (actualSha256 !== expectedSha256) {
        throw new Error(`Earth texture ${name} SHA256 mismatch: ${actualSha256}`)
      }
      writeFileSync(target, bytes)
    }
  },
})

const collectRelativeFiles = (rootDir: string, currentDir = rootDir): string[] => {
  const results: string[] = []
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = join(currentDir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectRelativeFiles(rootDir, fullPath))
    } else if (entry.isFile() && entry.name !== ASSET_MANIFEST_NAME) {
      results.push(relative(rootDir, fullPath).replace(/\\/g, '/'))
    }
  }
  return results
}

const writeAssetManifest = (): Plugin => {
  let outDir = ''
  return {
    name: 'dashboard-asset-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (!outDir) return
      const notices = readFileSync(
        new URL('./public/THIRD_PARTY_NOTICES.md', import.meta.url),
        'utf8',
      )
      const license = readFileSync(new URL('./LICENSE', import.meta.url), 'utf8')
      writeFileSync(
        join(outDir, 'THIRD_PARTY_NOTICES.md'),
        `${notices.trimEnd()}\n\n## [zashboard](https://github.com/Zephyruso/zashboard) — MIT License\n\n${license}`,
      )
      const files = [...collectRelativeFiles(outDir), ASSET_MANIFEST_NAME].sort()
      writeFileSync(join(outDir, ASSET_MANIFEST_NAME), `${JSON.stringify({ files }, null, 2)}\n`)
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __COMMIT_ID__: JSON.stringify(''),
    __FONT__: JSON.stringify('misans'),
  },
  base: './',
  build: {
    outDir: '../resources/dashboard',
    emptyOutDir: true,
  },
  plugins: [ensureEarthTextures(), vue(), vueJsx(), writeAssetManifest()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
