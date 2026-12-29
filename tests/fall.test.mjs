import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Battle, neutral, groups } from '../src/battle.ts'

function sortie() {
  const b = new Battle(true)
  b.fall.launch()
  return b
}
function run(b, until, assist = false) {
  for (let i = 0; i < 9000 && !b.result && !until(); i++) {
    if (assist && b.pilot && !b.tracking && b.fall.targets.some((s) => s.alive)) b.track()
    b.step({ ...neutral(), fire: assist, missile: assist })
    b.events.length = 0
  }
  assert.ok(until(), b.fall.phase + ' ' + b.fall.reason)
}
function rescuePoint() {
  const b = sortie()
  run(b, () => b.fall.phase === 'choice', true)
  return b
}
test('The Fall starts in Kestrel, and missing the rendezvous costs the mission', () => {
  const b = sortie()
  assert.equal(b.pilot, b.fall.pilot)
  run(b, () => !!b.result)
  assert.equal(b.result, 'Defeat')
  assert.match(b.fall.reason, /rendezvous/)
})
test('The rescue decision freezes combat and jump now saves the convoy without Valkyrie', () => {
  const b = rescuePoint(),
    time = b.time
  b.step(neutral())
  assert.equal(b.time, time)
  b.fall.decide(false)
  b.fall.decide(true)
  assert.ok(b.fall.hunters.every((s) => !s.alive))
  run(b, () => !!b.result)
  assert.equal(b.result, 'Victory')
  assert.equal(b.fall.outcome, 'left')
})
test('The pilot can save the crew and the EMP only fires once', () => {
  const b = rescuePoint(),
    f = b.fall
  f.decide(true)
  run(b, () => f.remaining <= 37, true)
  f.emp()
  assert.ok(b.ships.filter((s) => s.enemy && s.alive).every((s) => s.shot >= 9))
  assert.ok(b.shots.every((s) => !s.from.enemy))
  f.emp()
  assert.equal(b.events.filter((e) => e.type === 'emp').length, 1)
  run(b, () => !!b.result, true)
  assert.equal(b.result, 'Victory')
  assert.equal(f.outcome, 'rescued')
  assert.ok(f.valkyrie.alive)
})
test('After a failed rescue, surviving boats attack the carrier and must still be stopped', () => {
  const b = rescuePoint(),
    f = b.fall
  f.decide(true)
  run(b, () => !f.valkyrie.alive)
  assert.equal(f.phase, 'rescue')
  assert.equal(f.outcome, 'lost')
  run(b, () => !!b.result, true)
  assert.equal(b.result, 'Victory')
  assert.equal(f.outcome, 'lost')
})
test('Commanders who miss the rescue window lose the convoy', () => {
  const b = rescuePoint(),
    f = b.fall
  f.decide(true)
  for (const w of groups) b.command(w, { type: 'Move', point: b.dread.pos })
  run(b, () => !!b.result)
  assert.equal(b.result, 'Defeat')
  assert.match(f.reason, /too long/)
})
