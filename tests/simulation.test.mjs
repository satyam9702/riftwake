import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Battle, groups, neutral, vec } from '../src/battle.ts'

function run(b, seconds, control = neutral()) {
  const bursts = []
  for (let i = 0; i < 60 * seconds && !b.result; i++) {
    b.step(control)
    for (const e of b.events) if (e.type === 'burst') bursts.push(e.ship)
    b.events.length = 0
  }
  return bursts
}
function direct(b, s, dmg = 100000) {
  b.shots.push({
    p: s.pos.clone(),
    v: vec(),
    life: 1,
    from: s.enemy ? b.carrier : b.dread,
    dmg,
    missile: false,
  })
  b.step(neutral())
}
test('mission starts with nine friendly ships and twelve hostiles', () => {
  const b = new Battle()
  assert.equal(b.ships.filter((s) => !s.enemy).length, 9)
  assert.equal(b.ships.filter((s) => s.enemy && s.kind !== 'generator').length, 12)
  assert.equal(b.gens.length, 2)
})
test('dreadnought invulnerable until both generators fall', () => {
  const b = new Battle()
  for (const g of b.gens) {
    direct(b, b.dread)
    assert.equal(b.dread.hp, b.dread.max)
    direct(b, g)
  }
  assert.equal(b.shielded, false)
  direct(b, b.dread)
  assert.equal(b.result, 'Victory')
  const time = b.time
  b.step(neutral())
  assert.equal(b.time, time)
})
test('attack on a protected dreadnought routes to generators', () => {
  const b = new Battle()
  b.command('Bravo', { type: 'Attack', target: b.dread })
  b.step(neutral())
  assert.ok(b.members('Bravo').every((s) => s.target.kind === 'generator'))
})
test('squadrons can complete an unpiloted attack in 5-8 minutes', () => {
  const b = new Battle()
  for (const w of groups) b.command(w, { type: 'Engage' })
  const deaths = run(b, 480)
  assert.equal(b.result, 'Victory')
  assert.ok(b.time > 300 && b.time <= 480)
  assert.ok(b.carrier.alive && b.gens.every((g) => !g.alive))
  assert.equal(deaths.at(-1), b.dread)
})
test('holding back lets siege fire destroy the carrier', () => {
  const b = new Battle()
  for (const w of groups) b.command(w, { type: 'Regroup' })
  run(b, 600)
  assert.equal(b.result, 'Defeat')
  assert.equal(b.carrier.alive, false)
})
test('losing the last combat ship is a defeat even with the carrier intact', () => {
  const b = new Battle()
  for (const s of b.ships.filter((s) => s.wing)) direct(b, s)
  assert.equal(b.result, 'Defeat')
  assert.ok(b.carrier.alive)
})
test('switching roles preserves orders and damage and recovers after ejection', () => {
  const b = new Battle(),
    s = b.members('Alpha')[2],
    order = { type: 'Move', point: vec(-500, 0, 180) }
  b.command('Alpha', order)
  direct(b, s, 40)
  const mate = b.members('Alpha')[0],
    initialDistance = mate.pos.distanceTo(order.point)
  const pos = s.pos.clone(),
    hp = s.shield
  b.fly(s)
  b.fly()
  assert.deepEqual(s.pos, pos)
  assert.equal(s.shield, hp)
  assert.equal(b.orders.Alpha, order)
  b.fly(s)
  run(b, 2, { ...neutral(), boost: true, x: 0.5, fire: true })
  assert.ok(s.fuel < 100 && s.vel.length() > 90)
  assert.ok(mate.pos.distanceTo(order.point) < initialDistance - 80)
  direct(b, s)
  assert.equal(b.pilot, undefined)
  assert.equal(b.result, '')
  b.fly(s)
  assert.equal(b.pilot, undefined)
})
test('missiles need a lock, enter cooldown and track moving targets', () => {
  const b = new Battle(),
    s = b.members('Bravo')[0],
    g = b.gens[1]
  b.fly(s)
  s.yaw = Math.PI
  b.step({ ...neutral(), missile: true })
  assert.equal(s.missile, 0)
  s.pos.copy(g.pos).add(vec(0, 0, 130))
  s.yaw = 0
  s.pitch = 0
  b.step({ ...neutral(), missile: true })
  assert.equal(b.lock, g)
  assert.ok(s.missile > 4.9)
  run(b, 1)
  assert.ok(g.hp < g.max)
})
