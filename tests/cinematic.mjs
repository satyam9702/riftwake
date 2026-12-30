import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 5166, host: '127.0.0.1', strictPort: true, hmr: false } })
await server.listen()
import { chromium } from 'playwright'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ viewport: { width: 768, height: 432 } })
mkdirSync('test-output', { recursive: true })
p.setDefaultTimeout(100000)
const errors = []
p.on('pageerror', (e) => {
  console.log(e.message)
  errors.push(e.message)
})
p.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) {
    console.log(m.text().slice(0, 1400))
    if (m.type() === 'error') errors.push(m.text())
  }
})
const click = (s) => p.click(s)
const ss = (name) => p.screenshot({ path: 'test-output/graphics-' + name + '.jpg', quality: 95 })
try {
  await p.goto('http://127.0.0.1:5166')
  await p.evaluate(async () => {
    const { View } = await import('/src/view.ts')
    const draw = View.prototype.draw
    View.prototype.draw = function (...args) {
      draw.apply(this, args)
      window.renderState = {
        rocks: this.rocks.children.reduce((sum, mesh) => sum + mesh.count, 0),
        shadows: this.renderer.shadowMap.enabled,
        hdr: this.hdr,
        bloom: this.bloom?.enabled,
        blur: this.film.uniforms.shutter.value,
        boost: this.film.uniforms.boost.value,
        pilot: this.film.uniforms.pilot.value,
      }
    }
  })
  await click('#menu [data-action=settings]')
  await p.selectOption('#quality', 'Cinematic')
  await p.selectOption('#motion', 'yes')
  await click('#close')
  await click('[data-action=battle]')
  await click('#launch')
  await p.waitForSelector('#cinematic')
  const state = await p.evaluate(() => window.renderState)
  assert.equal(state.rocks, 20000)
  assert.equal(state.shadows, true)
  if (state.hdr) assert.equal(state.bloom, true)
  console.log('Cinematic intro', state)
  await p.evaluate(() => document.querySelector('[data-action=skip]').click())
  await p.waitForSelector('#dock')

  await p.keyboard.press('f')
  await p.waitForSelector('#return')
  await p.waitForFunction(
    () => !window.renderState.hdr || (window.renderState.pilot && window.renderState.blur > 0),
  )
  await ss('fighter')
  await p.keyboard.down('Shift')
  await p.keyboard.down('ArrowLeft')
  const boosted = await p.waitForFunction(() =>
    !window.renderState.hdr || window.renderState.boost > 0.2 ? window.renderState : null,
  )
  await ss('boost')
  assert.deepEqual(errors, [])
  console.log('Boost and turn passed', await boosted.jsonValue())
} finally {
  await browser.close()
  await server.close()
}
