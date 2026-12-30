import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { existsSync, mkdirSync } from 'node:fs'
const server = await createServer({ server: { port: 5167, host: '127.0.0.1', strictPort: true, hmr: false } })
await server.listen()
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
p.setDefaultTimeout(90000)
mkdirSync('test-output', { recursive: true })
const errors = []
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log(e.message)
})
p.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.log(m.text().slice(0, 1600))
  }
})
const ss = (n) => p.screenshot({ path: 'test-output/deck-' + n + '.jpg', quality: 95 })
const tap = (s) => p.tap(s)
try {
  await p.goto('http://127.0.0.1:5167')
  await p.evaluate(() => document.fonts.ready)
  await ss('start')
  await tap('#hangarLink')
  await p.waitForSelector('#hangar')
  await ss('ship')
  await tap('[data-action=inspect]')
  await p.waitForTimeout(2000)
  await ss('pilot')
  await tap('[data-paint="#9c67ff"]')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).paint), '#9c67ff')
  await tap('[data-action=inspect]')
  await p.waitForTimeout(1500)
  await ss('paint')
  await tap('#hangar [data-action=launch]')
  await p.waitForSelector('#cinematic')
  await tap('[data-action=skip]')
  await p.waitForSelector('#targets.rally button')
  await ss('launch')
  assert.deepEqual(errors, [])
  console.log('Inspection, livery storage, and deployment passed')
} catch (e) {
  await ss('error')
  throw e
} finally {
  await browser.close()
  await server.close()
}
