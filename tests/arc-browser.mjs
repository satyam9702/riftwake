import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 5178, host: '127.0.0.1', strictPort: true, hmr: false } })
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
    console.log(m.text().slice(0, 600))
  }
})
const ss = (n) => p.screenshot({ path: 'test-output/arc-' + n + '.jpg', quality: 95 })
const tap = (s) => p.tap(s)
const wait = (s) => p.waitForSelector(s)
const progress = () => p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).progress)
try {
  await p.goto('http://127.0.0.1:5178')
  await p.evaluate(async () => {
    const { Battle, neutral, groups } = await import('/src/battle.ts')
    const step = Battle.prototype.step
    // Keep flight in the same place during expensive software-rendered captures.
    Battle.prototype.step = function () {
      window.live = this
    }
    window.advance = (goal) => {
      const b = window.live
      const arc = b.arc
      for (let i = 0; i < 16000 && !b.result && !b.choosing; i++) {
        if (goal === 'wave' && b.time >= 40) break
        if (goal === 'relay' && arc.cursor === 1) break
        if (goal === 'incoming' && b.conduit.alive) break
        const target = b.conduit.alive ? b.conduit : b.objectives.find((s) => s.alive)
        if (!b.pilot && target?.enemy && i % 30 === 0)
          for (const w of groups) b.command(w, { type: 'Attack', target })
        if (b.pilot && !b.tracking) b.track()
        step.call(b, { ...neutral(), fire: true, missile: true })
        b.events.length = 0
      }
      return [arc.phase, b.result, b.time]
    }
  })
  await tap('#chartLink')
  await tap('[data-chapter="2"]')
  await p.selectOption('#kit', 'Vanguard')
  await ss('map')
  await tap('[data-action=deploy]')
  for (const chapter of [2, 3, 4]) {
    await wait('#cinematic')
    await p.keyboard.press('Space')
    await p.waitForFunction((n) => window.live?.arc?.setup.chapter === n, chapter)
    if (chapter === 2) {
      await wait('#targets.rally button')
      await ss('race')
      await tap('#dodge')
      assert.ok(await p.evaluate(() => window.live.dodgeWait > 0))
      await p.evaluate(() => window.advance('relay'))
      await p.waitForFunction(() => document.querySelector('#targets')?.textContent.includes('Relay 2'))
      await tap('#targets button')
      assert.equal(await p.evaluate(() => window.live.priority?.name), 'Relay 2')
    } else {
      await wait('#allWings')
      await tap('#allWings')
      await p.evaluate((n) => window.advance(n === 3 ? 'wave' : 'incoming'), chapter)
      if (chapter === 3) {
        await wait('#targets button')
        await tap('#targets button')
        assert.ok(
          await p.evaluate(() => new Set(Object.values(window.live.orders).map((o) => o.target)).size === 1),
        )
        await tap('#pulse')
        assert.equal(await p.evaluate(() => window.live.arc.pulse), false)
      } else {
        await wait('#intercept')
        await tap('#intercept')
      }
      await ss('flight' + chapter)
    }
    console.log(chapter, await p.evaluate(() => window.advance('finish')))
    if (chapter !== 3) {
      await wait('.choice')
      await ss('choice' + chapter)
      await tap(chapter === 2 ? '[data-action=first]' : '[data-action=second]')
      console.log('After choice', await p.evaluate(() => window.advance('finish')))
    }
    if (chapter === 4) {
      await wait('#transmission')
      assert.match(await p.textContent('#transmission p'), /first morning/)
      await tap('[data-action=report]')
    }
    await wait('#modalName')
    await ss('report' + chapter)
    assert.equal((await progress()).completed & (1 << (chapter - 1)), 1 << (chapter - 1))
    if (chapter !== 4) await tap('[data-action=next]')
  }
  assert.equal((await progress()).ending, 'ashes')
  await tap('#modal [data-action=menu]')
  await p.reload()
  assert.equal(await p.textContent('#brief h1'), 'Last Light')
  assert.deepEqual(errors, [])
  console.log('Chapters 02–04 played through. Choices and progress persisted.')
} catch (e) {
  await ss('error')
  throw e
} finally {
  await browser.close()
  await server.close()
}
