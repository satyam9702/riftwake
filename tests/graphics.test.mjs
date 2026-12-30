import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Film } from '../src/finish.ts'
import { Streamer } from '../src/pilot.ts'

test('Streamer stays attached while wind moves its free end, including after a missed frame', () => {
  const flag = new Streamer()
  const p = flag.mesh.geometry.getAttribute('position')
  const point = (i) => new T.Vector3().fromBufferAttribute(p, i)
  const pins = [0, 17, 34, 51].map(point)
  const end = point(16)
  for (let i = 0; i < 180; i++) flag.update(i === 90 ? 3 : 1 / 60)
  for (let i = 0; i < p.count; i++) {
    if (i % 17 === 0) assert.deepEqual(point(i), pins[i / 17])
    else {
      const length = point(i).distanceTo(point(i - 1))
      assert.ok(length > 0.055 && length < 0.09)
    }
  }
  assert.ok(point(16).distanceTo(end) > 0.03)
})

test('Motion blur resets across camera cuts and pauses and can be disabled during boost', () => {
  const film = new Film()
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.3, 9000)
  const depth = new T.DepthTexture(100, 80)
  const u = film.uniforms
  film.prepare(camera, depth, 1 / 60, undefined, true)
  assert.equal(u.shutter.value, 0)
  assert.equal(u.pilot.value, false)
  camera.position.x = 12
  camera.updateMatrixWorld()
  film.prepare(camera, depth, 1 / 60, 145, true)
  assert.ok(u.shutter.value > 0)
  assert.equal(u.pilot.value, true)
  assert.equal(u.boost.value, 1)
  assert.equal(u.depth.value, depth)
  assert.ok(u.reproject.value.elements.every(Number.isFinite))
  film.prepare(camera, depth, 0, 145, true)
  assert.equal(u.shutter.value, 0)
  film.prepare(camera, depth, 1 / 60, 145, false)
  assert.equal(u.shutter.value, 0)
  film.reset()
  film.prepare(camera, depth, 1 / 60, 145, true)
  assert.equal(u.shutter.value, 0)
  film.dispose()
  depth.dispose()
})
