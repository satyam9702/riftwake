import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ viewport: { width: 990, height: 550 } })
p.setDefaultTimeout(90000)
mkdirSync('test-output', { recursive: true })
const errors = []
const url = 'http://127.0.0.1:5177/Riftwake.html'
p.on('pageerror', (error) => errors.push(error.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 180))
})
p.on('request', (r) => {
  if (/^https?:/.test(r.url()) && r.url() !== url) errors.push(r.url().slice(0, 80))
})
try {
  // Give local storage an origin but deny all network access, including loopback.
  await p.context().setOffline(true)
  await p.route(url, (route) => route.fulfill({ path: 'dist/Riftwake.html' }))
  await p.goto(url)
  await p.click('#hangarLink')
  await p.waitForSelector('#hangar')
  await p.mouse.move(526, 260)
  await p.mouse.down()
  await p.mouse.move(304, 290)
  await p.mouse.up()
  await p.mouse.wheel(0, 100)
  await p.click('[data-paint="#10c8f3"]')
  await p.waitForSelector('[data-paint="#10c8f3"][aria-pressed="true"]')
  await p.screenshot({ path: 'test-output/standalone-deck.jpg', quality: 94 })
  await p.keyboard.press('Escape')
  await p.click('#launch')
  await p.waitForSelector('#cinematic')
  await p.keyboard.press('Space')
  await p.waitForSelector('#targets.rally button')
  await p.keyboard.press('t')
  await p.waitForSelector('#track[aria-pressed=true]')
  await p.keyboard.press('Shift', { delay: 350 })
  await p.screenshot({ path: 'test-output/standalone-flight.jpg', quality: 94 })
  assert.deepEqual(errors, [])
  console.log('Offline hangar, fleet paint, launch, keyboard tracking and boost passed')
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
}
