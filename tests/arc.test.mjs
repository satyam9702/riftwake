import test from 'node:test'
import assert from 'node:assert/strict'
import { Battle, neutral, groups, vec } from '../src/battle.ts'
import { freshProgress, restoreProgress, record, transmission } from '../src/story.ts'
function sortie(chapter, progress = {}, kit = 'Vanguard', difficulty = 'Standard') {
  const b = new Battle({ chapter, kit, difficulty, progress: { ...freshProgress(), ...progress } })
  b.arc?.launch()
  return b
}
function run(b, until, assist = true) {
  for (let i = 0; i < 18000 && !b.result && !b.choosing && !until(); i++) {
    if (assist) {
      if (b.pilot && !b.tracking) b.track()
      const t = b.conduit.alive ? b.conduit : b.objectives.find((s) => s.alive)
      if (!b.pilot && t?.enemy && i % 30 === 0)
        for (const w of groups) b.command(w, { type: 'Attack', target: t })
    }
    b.step({ ...neutral(), fire: assist, missile: assist })
    b.events.length = 0
  }
  assert.ok(until(), [b.arc?.phase, b.time, b.result, b.arc?.reason].join(' '))
}
test('Original crossing migrates to chapter two and earned medals survive retries', () => {
  const p = restoreProgress(undefined, 'rescued')
  assert.equal(p.next, 2)
  assert.equal(p.medals, 1)
  record(p, 2, true)
  record(p, 2, false)
  assert.deepEqual([p.completed, p.medals, p.next], [3, 3, 3])
})
test('Dead Air requires fresh steering input and opens two playable routes', () => {
  const idle = sortie(2)
  run(idle, () => !!idle.result, false)
  assert.equal(idle.result, 'Defeat')
  for (const open of [true, false]) {
    const b = sortie(2, { outcome: 'rescued' })
    assert.equal(b.members('Frigates').length, 3)
    run(b, () => b.choosing)
    assert.equal(b.arc.cursor, 4)
    const at = b.time
    b.step(neutral())
    assert.equal(b.time, at)
    b.arc.decide(open)
    assert.equal(b.arc.raiders.length, open ? 3 : 2)
    run(b, () => !!b.result)
    assert.equal(b.result, 'Victory')
    assert.equal(b.arc.route, open ? 'open' : 'silent')
  }
})
test('Night Watch has three waves, a single repair and two possible survivors', () => {
  for (const route of ['open', 'silent']) {
    const b = sortie(3, { route })
    run(b, () => b.time >= 55)
    const m = b.arc
    assert.equal(m.wave, 2)
    assert.equal(b.members('Frigates').length, route === 'open' ? 3 : 2)
    m.repair()
    const health = m.convoy.map((s) => s.hp)
    m.repair()
    assert.deepEqual(
      m.convoy.map((s) => s.hp),
      health,
    )
    assert.equal(m.pulse, false)
    run(b, () => !!b.result)
    assert.equal(b.result, 'Victory')
    assert.equal(m.wave, 3)
    assert.equal(m.saved, 2)
    assert.equal(m.medal, true)
  }
})
test('Convoy loss ends the mission, patch never revives destroyed ships', () => {
  const b = sortie(3)
  b.arc.convoy.forEach((s) => (s.hp = 0))
  b.arc.repair()
  b.step(neutral())
  assert.equal(b.result, 'Defeat')
})
test('Both final choices can be completed and ship rescues change the fleet', () => {
  for (const first of [true, false]) {
    const b = sortie(4, { route: first ? 'open' : 'silent', escorts: 2 })
    assert.equal(b.radar.alive, first)
    assert.ok(b.carrier.shield > 2000)
    run(b, () => b.choosing)
    assert.ok(b.interrupts > 0)
    b.arc.decide(first)
    run(b, () => !!b.result)
    assert.equal(b.result, 'Victory')
    assert.equal(b.arc.ending, first ? 'home' : 'ashes')
    assert.equal(b.dread.alive, first)
  }
})
test('Dodge shakes guided missiles and recharges. Cycling keeps selecting valid targets.', () => {
  const b = sortie(0)
  const p = b.members('Alpha')[0]
  b.fly(p)
  b.cycle()
  const target = b.priority
  b.cycle()
  assert.ok(target && b.priority && b.priority !== target)
  const missile = { from: b.dread, target: p, v: vec(), p: vec(), dmg: 70, missile: true, life: 4 }
  b.shots.push(missile, { ...missile, target: b.carrier })
  b.dodge(-1)
  assert.deepEqual(
    b.shots.map((s) => s.target),
    [b.carrier],
  )
  b.dodge(1)
  assert.equal(b.events.filter((e) => e.type === 'emp').length, 1)
  for (let i = 0; i < 361; i++) b.step(neutral())
  assert.equal(b.dodgeWait, 0)
})
test('Fighter equipment changes flight mechanics', () => {
  const v = sortie(0),
    w = sortie(0, {}, 'Wasp'),
    heavy = sortie(0, {}, 'Bulwark'),
    echo = sortie(0, {}, 'Echo')
  for (const b of [v, w, heavy, echo]) {
    b.fly(b.members('Alpha')[0])
    for (let i = 0; i < 60; i++) b.step({ ...neutral(), boost: true })
  }
  assert.ok(v.pilot.vel.length() < w.pilot.vel.length())
  assert.ok(heavy.pilot.shield > v.pilot.shield)
  assert.ok(w.pilot.shield < v.pilot.shield)
  assert.ok(echo.pilot.fuel > v.pilot.fuel)
  assert.equal(echo.missileDelay, 3)
})

test('Alternate endings stay in the log and the final transmission reflects earlier choices', () => {
  const p = freshProgress()
  p.outcome = 'rescued'
  p.ending = 'home'
  record(p, 4, true)
  assert.match(transmission(p, true)[3], /Ilyan/)
  p.ending = 'ashes'
  p.escorts = 2
  record(p, 4, false)
  assert.match(transmission(p, true)[3], /Mercy and Hope/)
  assert.equal(restoreProgress(p).endings, 3)
  assert.equal(p.medals, 8)
})
