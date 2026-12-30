// Build a second, self-contained distribution that can run from a local file.
import { build } from 'vite'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'

const { output } = await build({
  configFile: false,
  build: {
    write: false,
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const code = output.find((o) => o.type === 'chunk').code
const css = output.find((o) => o.fileName.endsWith('.css')).source
const template = output.find((o) => o.fileName === 'index.html').source
let html = template
  .replace(/<link rel="preload"[^>]*>/g, '')
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script type="module">' + code.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
for (const [path, mime] of Object.entries({
  'deck-color.jpg': 'image/jpeg',
  'deck-rough.jpg': 'image/jpeg',
  'deck-normal.jpg': 'image/jpeg',
  'cover.png': 'image/png',
  'fall.mp3': 'audio/mpeg',
  'earth.jpg': 'image/jpeg',
  'clouds.png': 'image/png',
  'sky.png': 'image/png',
  'fleet.glb': 'model/gltf-binary',
  'crest.svg': 'image/svg+xml',
})) {
  const data = await readFile('public/' + path)
  html = html.replaceAll('/' + path, () => 'data:' + mime + ';base64,' + data.toString('base64'))
}
const licenses = []
for (const f of await readdir('public/licenses'))
  licenses.push(f + '\n' + (await readFile('public/licenses/' + f, 'utf8')))
html = html.replace(
  '</body>',
  () => '<script type="text/plain" id="notices">' + licenses.join('\n\n') + '</script></body>',
)
await mkdir('dist', { recursive: true })
await writeFile('dist/Riftwake.html', html)
