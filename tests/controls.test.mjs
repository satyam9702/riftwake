import { test } from 'node:test'
import assert from 'node:assert/strict'
import { steering } from '../src/controls.ts'
import { Battle, neutral, vec } from '../src/battle.ts'

test('analog input rejects thumb jitter, scales smoothly and caps diagonal speed', () => {
  assert.deepEqual(steering(0.05, 0.04, 1), { x: 0, y: 0 })
  assert.ok(steering(0.3, 0, 1).x < 0.2)
  assert.ok(steering(0.3, 0, 1.5).x > steering(0.3, 0, 1).x)
  const axis = steering(-1, 1, 1.8)
  assert.ok(Math.hypot(axis.x, axis.y) <= 1.00001)
  assert.equal(axis.x, -axis.y)
})
test('tracking turns toward a generator, brakes on approach and releases on stick input', () => {
  const b = new Battle(),
    p = b.members('Bravo')[0],
    g = b.gens[1]
  b.fly(p)
  p.pos.copy(g.pos).add(vec(0, 0, 275))
  p.yaw = Math.PI
  p.pitch = 0
  p.vel.set(0, 0, 0)
  b.track(g)
  for (let i = 0; i < 520; i++) b.step(neutral())
  assert.equal(b.lock, g)
  assert.ok(p.pos.distanceTo(g.pos) > 85 && p.vel.length() < 10)
  b.step({ ...neutral(), x: -0.7 })
  assert.equal(b.tracking, false)
  assert.equal(b.priority, undefined)
})
test('optional auto-fire requires lock, spends no missiles and resets tracking on handoff', () => {
  const b = new Battle(),
    p = b.members('Alpha')[0],
    g = b.gens[0]
  b.fly(p)
  p.pos.copy(g.pos).add(vec(0, 0, 200))
  p.yaw = Math.PI
  p.pitch = 1.4
  p.shot = 0
  b.step({ ...neutral(), autoFire: true })
  assert.equal(b.shots.filter((s) => s.from === p).length, 0)
  p.yaw = p.pitch = 0
  b.track(g)
  b.step(neutral())
  assert.equal(b.shots.filter((s) => s.from === p).length, 0)
  b.step({ ...neutral(), autoFire: true })
  assert.ok(b.shots.some((s) => s.from === p && !s.missile && s.target === g))
  b.fly()
  assert.equal(b.tracking, false)
})
