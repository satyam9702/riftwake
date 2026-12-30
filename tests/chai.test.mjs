import test from 'node:test'
import assert from 'node:assert/strict'
import { Battle, neutral, groups } from '../src/battle.ts'
import { freshProgress } from '../src/story.ts'
import { dispatch, album } from '../src/stickers.ts'

function play(difficulty = 'Standard', kit = 'Vanguard') {
  const progress = Object.freeze({
    ...freshProgress(),
    next: 4,
    outcome: 'rescued',
    completed: 15,
    medals: 15,
    endings: 3,
  })
  const b = new Battle({ chapter: 0, meme: true, kit, difficulty, progress })
  b.arc.launch()
  return b
}
function run(b, done, steer = () => neutral()) {
  for (let i = 0; i < 7200 && !b.result && !b.choosing && !done(); i++) {
    b.step(steer(i))
    b.events.length = 0
  }
  assert.ok(done(), b.time + ' ' + b.chai.phase + ' ' + b.result + ' ' + b.chai.reason)
}
function match(b, remaining = 5) {
  run(b, () => b.chai.remaining <= remaining)
  b.chai.repair()
  assert.ok(b.choosing)
}

test('The magnets pull the rival flagships together. Only a live match can pause the clock', () => {
  const b = play(),
    m = b.chai
  assert.equal(b.canSiege, false)
  assert.equal(b.members('Frigates').length, 2)
  const [left, right] = m.convoy
  const before = left.pos.distanceTo(right.pos)
  m.repair()
  assert.equal(m.phase, 'magnet')
  run(b, () => m.pulse)
  assert.equal(b.time, 11)
  assert.match(m.ability, /Rishta/)
  assert.ok(left.pos.distanceTo(right.pos) < before)
  m.repair()
  b.step(neutral())
  assert.equal(b.time, 11)
  assert.equal(m.stickers, 1)
  assert.equal(b.shots.length, 0)
  assert.match(dispatch(m, false, 1), /PM group chat · Parody/)
  assert.equal(b.result, '')
})
test('Missing the truce ends the mission and offers a retry with no stickers', () => {
  const b = play()
  run(b, () => b.result === 'Defeat')
  b.chai.repair()
  assert.equal(b.time, 18)
  assert.equal(b.chai.stickers, 0)
  assert.match(dispatch(b.chai, true, 0), /Mummy ko mat batana/)
})
test('Chai Express requires fresh steering and can be completed in every fighter', () => {
  for (const kit of ['Wasp', 'Vanguard', 'Bulwark', 'Echo']) {
    const b = play('Ace', kit)
    match(b, 1)
    const m = b.chai
    m.decide(true)
    assert.equal(b.priority.name, 'Adrak')
    run(b, () => m.cursor === 1)
    assert.ok(!b.tracking)
    const y = b.objectives[0].pos.y
    run(
      b,
      () => b.result === 'Victory',
      () => {
        if (!b.tracking) b.track()
        return neutral()
      },
    )
    assert.notEqual(m.anchors[1].pos.y, y)
    assert.equal(m.cursor, 3)
    assert.equal(m.stickers, 11)
    assert.match(dispatch(m, true, 11), /Selfie sticker earned/)
  }
})
test('Cold chai and abandoned deliveries cannot claim the last-second sticker', () => {
  const b = play()
  match(b, 2)
  b.chai.decide(true)
  run(b, () => b.result === 'Defeat')
  assert.match(b.chai.reason, /thandi/)
  assert.equal(b.chai.stickers, 1)
})
test('All Wings plus one well-timed mute saves the carrier from the Admin', () => {
  const b = play(),
    m = b.chai
  match(b)
  m.decide(false)
  function command(i) {
    if (i % 30 === 0 && b.objectives.length)
      for (const w of groups) b.command(w, { type: 'Attack', target: b.objectives[0] })
    return neutral()
  }
  run(b, () => m.wave === 3, command)
  assert.equal(b.objectives[0].name, 'Admin')
  m.repair()
  assert.equal(m.pulse, false)
  assert.equal(
    b.shots.some((s) => s.from.enemy),
    false,
  )
  const after = b.time + 5
  run(b, () => b.time >= after, command)
  m.repair()
  assert.ok(b.objectives[0].shot < 3.1)
  run(b, () => b.result === 'Victory', command)
  assert.equal(m.stickers, 5)
  assert.match(dispatch(m, true, 5), /Inbox zero/)
})
test('A pilot can beat the Ace bots and complete the sticker book across routes', () => {
  const b = play('Ace')
  b.fly(b.chai.pilot)
  match(b, 1)
  b.chai.decide(false)
  run(
    b,
    () => b.result === 'Victory',
    () => {
      if (!b.tracking) b.track()
      if (b.chai.wave === 3 && b.chai.pulse) b.chai.repair()
      return { ...neutral(), fire: true, missile: true }
    },
  )
  assert.equal(b.chai.stickers, 13)
  assert.equal(album(0).match(/lockedSticker/g).length, 4)
  const page = album(b.chai.stickers | 3)
  assert.equal(page.match(/class="sticker"/g).length, 4)
  assert.doesNotMatch(page, /lockedSticker/)
  assert.equal(new Battle().chai, undefined)
})
