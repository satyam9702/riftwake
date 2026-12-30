import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const server = await createServer({ server: { port: 5164, host: '127.0.0.1', strictPort: true, hmr: false } })
await server.listen()
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
mkdirSync('test-output', { recursive: true })
const p = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
p.setDefaultTimeout(90000)
const errors = []
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log(e.message)
})
p.on('console', (m) => {
  if (m.type() === 'error') {
    console.log(m.text())
    errors.push(m.text())
  }
})
const ss = (name) => p.screenshot({ path: 'test-output/story-' + name + '.jpg', quality: 94 })
const tap = (s) => p.tap(s)
const wait = (s) => p.waitForSelector(s, { state: 'visible' })
try {
  await p.goto('http://127.0.0.1:5164')
  await p.evaluate(() => document.fonts.ready)
  await ss('menu')
  await p.evaluate(async () => {
    const { Battle, neutral } = await import('/src/battle.ts')
    const old = Battle.prototype.step
    Battle.prototype.step = function (c) {
      window.b = this
      // Capture frames at fixed mission times. A slow screenshot must not leave
      // Kestrel flying without input while the test is preparing the next tap.
      if (!this.fall || this.fall.phase === 'depart') old.call(this, c)
    }
    window.advance = (phase) => {
      const b = window.b
      const reached = () => (phase === 'emp' ? b.fall.remaining <= 37 : b.fall.phase === phase)
      for (let i = 0; i < 6000 && !reached() && !b.result; i++) {
        if (!b.tracking && b.pilot && b.fall.targets.some((s) => s.alive)) b.track()
        old.call(b, { ...neutral(), fire: true, missile: true })
        b.events.length = 0
      }
      return [b.fall.phase, b.result, b.fall.outcome]
    }
  })
  await tap('#launch')
  await wait('#cinematic')
  await p.waitForFunction(() => document.querySelector('#cinemaText').textContent.includes('Earth Command'))
  await ss('intro')
  await p.waitForFunction(() => document.querySelector('#cinemaText').textContent.includes('Moon'))
  await ss('invasion')
  await p.keyboard.press('Space')
  await wait('#targets.rally button')
  await tap('#targets button')
  await p.waitForFunction(() => window.b.tracking)
  await ss('rally')
  console.log('Approach', await p.evaluate(() => window.advance('jam')))
  await wait('#return')
  await tap('#targets button')
  await p.waitForTimeout(1000)
  await ss('jam')
  console.log('Combat', await p.evaluate(() => window.advance('choice')))
  await wait('.choice')
  await ss('choice')
  await p.keyboard.press('Escape')
  await wait('.choice')
  await tap('[data-action=rescue]')
  await wait('#pulse')
  await p.evaluate(() => window.advance('emp'))
  await tap('#pulse')
  assert.equal(await p.evaluate(() => window.b.fall.pulse), false)
  await ss('rescue')
  console.log('Rescue', await p.evaluate(() => window.advance('depart')))
  await wait('#jumpFlash')
  await p.waitForTimeout(1570)
  await ss('jump')
  await wait('#transmission')
  await p.waitForTimeout(5250)
  await ss('signal')
  await tap('[data-action=report]')
  await wait('#modalName')
  await ss('report')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).outcome), 'rescued')
  await tap('#modal [data-action=menu]')
  await tap('[data-action=battle]')
  await tap('#launch')
  await wait('#cinematic')
  // Verify that the second briefing hands control back automatically.
  await wait('#systems')
  await wait('#dock')
  assert.equal(await p.textContent('#goal'), 'Destroy shield generators')
  assert.deepEqual(errors, [])
  console.log('Campaign and return to skirmish passed')
} catch (e) {
  await ss('error')
  console.log(
    await p.evaluate(() => [
      document.querySelector('#error').textContent,
      window.b?.fall?.phase,
      window.b?.time,
    ]),
  )
  throw e
} finally {
  await browser.close()
  await server.close()
}
