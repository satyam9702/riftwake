import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'

// Reuse a local Chromium when available. Keep the test host isolated from previews.
const server = await createServer({ server: { port: 5162, host: '127.0.0.1', strictPort: true, hmr: false } })
await server.listen()
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
mkdirSync('test-output', { recursive: true })
async function scenario(mobile) {
  const platform = mobile ? 'touch' : 'desktop'
  const p = await browser.newPage({
    viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 760 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  p.setDefaultTimeout(90000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const click = async (selector) => (mobile ? p.tap(selector) : p.click(selector))
  const ss = async (name) =>
    p.screenshot({ path: 'test-output/' + platform + '-' + name + '.jpg', quality: 92 })
  const wait = (selector) => p.waitForSelector(selector, { state: 'visible' })
  const progress = (name) => console.log(platform, name)
  try {
    await p.goto('http://127.0.0.1:5162')
    await p.evaluate(() => document.fonts.ready)
    await click('#menu [data-action=help]')
    await wait('.guide')
    await click('#close')
    await click('#menu [data-action=sound]')
    assert.equal(await p.getAttribute('[data-action=sound]', 'aria-pressed'), 'false')
    await click('#menu [data-action=settings]')
    await p.selectOption('#quality', 'Auto')
    await p.selectOption('#motion', 'no')
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).motion), false)
    await p.selectOption('#motion', 'yes')
    await p.selectOption('#autoFire', 'yes')
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).autoFire), true)
    await p.selectOption('#autoFire', 'no')
    await click('#close')
    await ss('start')
    // Capture the live instance inside the test tab only, leaving the app API private.
    await p.evaluate(async () => {
      const { Battle } = await import('/src/battle.ts'),
        step = Battle.prototype.step
      let flightTicks = 0
      Battle.prototype.step = function (c) {
        // Slow the live cockpit sequence so the test ship survives while
        // software WebGL reads the frame and Playwright locates three fingers.
        if (this.pilot && ++flightTicks % 5 !== 0) return
        window.testSession = this
        if (c.fire) window.sawFire = true
        if (Math.abs(c.x) > 0.1) window.sawSteer = true
        if (c.boost) window.sawBoost = true
        step.call(this, c)
      }
    })
    await click('[data-action=battle]')
    await click('#launch')
    await wait('#cinematic')
    // The short briefing can end before the next touch frame on software WebGL.
    await p.evaluate(() => document.querySelector('[data-action=skip]').click())
    await wait('#dock')
    await p.waitForFunction(() => !!window.testSession)
    progress('deployed')
    if (mobile) await click('[data-action=pause]')
    else await p.keyboard.press('Space')
    await wait('#paused')
    const time = await p.evaluate(() => window.testSession.time)
    await click('[data-wing=Bravo]')
    await click('#systems')
    await ss('systems')
    await click('.parts button:nth-child(4)')
    assert.equal(await p.evaluate(() => window.testSession.orders.Bravo.target.name), 'Launchers')
    await click('#targets button:first-child')
    assert.equal(await p.evaluate(() => window.testSession.orders.Bravo.type), 'Attack')
    await click('[data-action=regroup]')
    await click('[data-action=defend]')
    await click('[data-action=engage]')
    assert.equal(await p.evaluate(() => window.testSession.time), time)
    await ss('orders')
    await click('[data-action=pause]')
    if (mobile) await click('[data-action=fly]')
    else await p.keyboard.press('f')
    await wait('#return')
    if (mobile) await click('#track')
    else await p.keyboard.press('t')
    await p.waitForFunction(() => window.testSession.tracking)
    await p.waitForTimeout(650)
    await ss('flight')
    if (mobile) {
      const center = async (selector) => {
        const r = await p.locator(selector).boundingBox()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      const cd = await p.context().newCDPSession(p)
      const joy = await center('#stick'),
        shoot = await center('[data-hold=fire]'),
        boost = await center('[data-hold=boost]')
      const points = [joy, shoot, boost].map((pt, i) => ({ ...pt, id: i + 1 }))
      await cd.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
      points[0].x += 35
      await cd.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points })
      await p.waitForFunction(() => window.sawSteer && window.sawBoost && window.sawFire)
      await cd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      assert.equal(await p.evaluate(() => window.testSession.tracking), false)
      await click('#return')
    } else {
      await p.keyboard.down('a')
      await p.waitForFunction(() => !window.testSession.tracking)
      await p.keyboard.up('a')
      await p.mouse.move(930, 388)
      await p.keyboard.down('Shift')
      await p.mouse.down()
      await p.waitForFunction(() => window.sawSteer && window.sawBoost && window.sawFire)
      await p.mouse.up()
      await p.keyboard.up('Shift')
      await p.keyboard.press('Tab')
    }
    await wait('#dock')
    progress('fire, steering, boost and handoff')
    await p.evaluate(async () => {
      const { neutral } = await import('/src/battle.ts')
      const b = window.testSession
      while (b.time < 60) {
        b.step(neutral())
        b.events.length = 0
      }
    })
    await wait('#intercept')
    const alert = await p.locator('#intercept').boundingBox()
    const all = await p.locator('#allWings').boundingBox()
    assert.ok(
      alert.x >= all.x + all.width || all.y >= alert.y + alert.height || alert.y >= all.y + all.height,
    )
    await click('#intercept')
    assert.equal(await p.evaluate(() => window.testSession.orders.Bravo.target?.name), 'Conduit')
    await ss('conduit')
    await click('#hud [data-action=settings]')
    await click('[data-action=restart]')
    await click('#modal [data-action=launch]')
    // The short briefing can end before the next touch frame on software WebGL.
    await p.evaluate(() => document.querySelector('[data-action=skip]').click())
    await wait('#dock')
    await p.waitForFunction(() => !window.testSession.pilot && window.testSession.time < 5)
    // Run the live simulation at full speed between draw calls to verify both endings.
    await p.evaluate(async (win) => {
      const { groups, neutral } = await import('/src/battle.ts')
      const b = window.testSession
      for (const w of groups) b.command(w, { type: win ? 'Engage' : 'Regroup' })
      for (let n = 0; n < 36000 && !b.result; n++) {
        b.step(neutral())
        if (!b.result) b.events.length = 0
      }
    }, !mobile)
    await wait('#modalName')
    assert.equal(await p.textContent('#modalName'), mobile ? 'Defeat' : 'Victory')
    await ss('report')
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('riftwake-v1')).stats.battles), 1)
    await click('#modal [data-action=launch]')
    // The short briefing can end before the next touch frame on software WebGL.
    await p.evaluate(() => document.querySelector('[data-action=skip]').click())
    await wait('#dock')
    await click('#hud [data-action=settings]')
    await click('[data-action=quit]')
    await click('#modal [data-action=menu]')
    await wait('#launch')
    assert.deepEqual(errors, [])
    progress('report, persistence, replay and return to menu passed')
  } catch (e) {
    console.error(errors)
    await ss('error').catch(() => {})
    throw e
  } finally {
    await p.close()
  }
}
try {
  for (const mobile of [true, false]) await scenario(mobile)
} finally {
  await browser.close()
  await server.close()
}
