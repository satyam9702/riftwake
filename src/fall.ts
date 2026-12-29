import type { Battle, Ship } from './battle.ts'

export const opening = [
  [0, 'Flight recorder  ·  06:14 UTC', '[ Carrier signal lost ]'],
  [1.8, 'Mara Venn  /  Ark Royal', 'Admiral? Wake up. Can you hear me?'],
  [5.4, 'Mara Venn  /  Ark Royal', 'We lost Earth Command. Every channel went quiet at once.'],
  [10.6, 'Captain Ilyan  /  Valkyrie', 'Look past the Moon. That’s just the first wave.'],
  [14.2, 'Mara Venn  /  Ark Royal', 'Get back to the Ark. We jump in forty seconds.'],
] as const

export const rescueHull = 810
export type Outcome = 'rescued' | 'left' | 'lost'
export const endings = {
  rescued: 'Valkyrie made the crossing. Captain Ilyan and 312 crew have joined the convoy.',
  left: 'You sealed the gate. Valkyrie held the line until the signal went dark.',
  lost: 'The rescue failed. Valkyrie disappeared from the scope before the jump.',
}
type Phase = 'rally' | 'jam' | 'choice' | 'rescue' | 'depart'
export class Fall {
  phase: Phase = 'rally'
  deadline = 40
  outcome?: Outcome
  reason = ''
  radio = ''
  speaker = ''
  private until = 0
  private nextCue = 0
  pilot: Ship
  valkyrie: Ship
  jammers: Ship[] = []
  hunters: Ship[] = []
  pulse = false
  readonly b: Battle
  constructor(
    b: Battle,
    spawn: (
      kind: 'frigate' | 'destroyer' | 'bomber',
      name: string,
      x: number,
      y: number,
      z: number,
      enemy: boolean,
    ) => Ship,
  ) {
    this.b = b
    this.pilot = b.members('Alpha')[0]
    this.pilot.pos.set(-214, 48, -235)
    this.pilot.name = 'Kestrel'
    this.valkyrie = spawn('frigate', 'Valkyrie', 405, 14, 190, false)
    this.valkyrie.speed = 0
    this.valkyrie.power = 12
    this.valkyrie.yaw = 0.62
    b.carrier.yaw = Math.PI
    for (const side of [-1, 1]) {
      const jammer = spawn('destroyer', 'Jammer ' + (side < 0 ? 'A' : 'B'), side * 330, 25, 224, true)
      jammer.speed = 0
      jammer.hp = 0
      jammer.max = 750
      jammer.shield = jammer.capacity = 92
      this.jammers.push(jammer)
    }
    for (let i = 0; i < 3; i++) {
      const hunter = spawn('bomber', 'Lance ' + (i + 1), 0, 0, 0, true)
      hunter.hp = 0
      hunter.max = 345
      hunter.shield = hunter.capacity = 45
      hunter.power = 80
      hunter.period = 3.2
      hunter.speed = 32
      this.hunters.push(hunter)
    }
    for (const s of b.ships) {
      if (s.kind === 'interceptor') s.pos.z += 245
      if (s.kind === 'bomber' && !this.hunters.includes(s)) {
        s.pos.z += 155
        s.hp = s.max = 380
      }
    }
    for (const w of ['Alpha', 'Bravo', 'Frigates'] as const)
      b.command(w, { type: 'Defend', target: b.carrier })
    this.say('Venn  /  Ark Royal', 'Tap Ark Royal to set a course. Boost to close the gap.', 5)
  }
  launch() {
    this.b.fly(this.pilot)

    const d = this.b.carrier.pos.clone().sub(this.pilot.pos).normalize()
    this.pilot.yaw = Math.atan2(-d.x, -d.z) + 0.33
    this.pilot.pitch = Math.asin(d.y)
    this.pilot.vel.copy(this.pilot.dir.multiplyScalar(this.b.throttle))
  }
  get remaining() {
    return Math.max(0, this.deadline - this.b.time)
  }
  get targets() {
    return this.phase === 'rally'
      ? [this.b.carrier]
      : this.phase === 'jam'
        ? this.jammers
        : this.phase === 'rescue'
          ? this.hunters
          : []
  }
  get goal() {
    switch (this.phase) {
      case 'rally':
        return 'Reach Ark Royal'
      case 'jam':
        return 'Destroy both jammers'
      case 'choice':
        return 'Distress call'
      case 'rescue':
        return this.valkyrie.alive ? 'Save Valkyrie' : 'Clear the gate'
      case 'depart':
        return 'Prepare to jump'
    }
  }
  get talking() {
    return this.b.time < this.until
  }
  private say(speaker: string, text: string, duration = 4) {
    this.speaker = speaker
    this.radio = text
    this.until = this.b.time + duration
  }
  private fail(reason: string) {
    this.reason = reason
    this.b.result = 'Defeat'
  }
  private leave(outcome: Outcome) {
    this.phase = 'depart'
    this.deadline = this.b.time + 4.5
    this.outcome = outcome
    this.say(
      outcome === 'lost' ? 'Venn  /  Ark Royal' : 'Ilyan  /  Valkyrie',
      outcome === 'left'
        ? 'We’ll buy you the time. Get them home.'
        : outcome === 'rescued'
          ? 'Drive is green. You came back for us.'
          : 'We lost them. All hands, brace for the jump.',
      4.5,
    )
  }
  decide(rescue: boolean) {
    if (this.phase !== 'choice') return
    if (!rescue) {
      this.leave('left')
      return
    }
    this.phase = 'rescue'
    this.deadline = this.b.time + 42
    this.nextCue = this.b.time + 6
    this.pulse = true
    this.hunters.forEach((h, i) => {
      h.pos.set(195 + 236 * i, 30 + i * 17, i === 1 ? -205 : -118)
      h.hp = h.max
      h.shot = 1
    })
    this.b.command('Bravo', { type: 'Defend', target: this.valkyrie })
    this.say('Venn  /  Ark Royal', 'Three torpedo boats! Kill all three before the gate closes.', 5)
  }
  emp() {
    if (!this.pulse || this.phase !== 'rescue') return
    this.pulse = false
    for (const s of this.b.ships) if (s.alive && s.enemy) s.shot = Math.max(s.shot, 9)
    this.b.shots = this.b.shots.filter((s) => !s.from.enemy)
    const emitter = this.valkyrie.alive ? this.valkyrie : this.b.carrier
    this.b.events.push({ type: 'emp', ship: emitter, at: emitter.pos.clone() })
    this.say('Engineering', 'Pulse away. Their weapons are offline for nine seconds.')
  }
  update() {
    const b = this.b
    if (!b.carrier.alive) return this.fail('Ark Royal was destroyed before the crossing.')
    if (!b.ships.some((s) => s.wing && s.alive)) return this.fail('No escorts survived to cover the jump.')
    if (this.phase === 'rally') {
      if (!this.pilot.alive) return this.fail('Kestrel was lost with the jump codes.')
      if (this.pilot.pos.distanceTo(b.carrier.pos) < 185) {
        this.phase = 'jam'
        this.deadline = b.time + 46
        this.nextCue = b.time + 6
        b.stopTracking()
        b.throttle = 0
        this.jammers.forEach((s) => (s.hp = s.max))
        this.say('Venn  /  Ark Royal', 'Codes received. Two jammers are blocking our jump. Pick a target.', 5)
      } else if (!this.remaining)
        this.fail('You missed the rendezvous. Ark Royal never received the jump codes.')
      else if (b.time >= 7 && !this.nextCue) {
        this.nextCue = 1
        this.say('Ilyan  /  Valkyrie', 'Eighty-seven thousand people on that carrier. Keep flying.')
      }
    } else if (this.phase === 'jam') {
      if (this.jammers.every((s) => !s.alive)) {
        this.phase = 'choice'
        this.valkyrie.shield = this.valkyrie.capacity = 0
        this.valkyrie.hp = rescueHull
        this.valkyrie.last = b.time
        b.events.push({ type: 'impact', ship: this.valkyrie, at: this.valkyrie.pos.clone() })
      } else if (!this.remaining)
        this.fail('The jammers held the gate shut. The second wave reached the convoy.')
      else if (b.time >= this.nextCue) {
        this.nextCue = Infinity
        this.say('Flight control', 'Use Fleet to send escorts. Tap a jammer to assign it.', 5)
      }
    } else if (this.phase === 'rescue') {
      if (this.hunters.every((s) => !s.alive)) this.leave(this.valkyrie.alive ? 'rescued' : 'lost')
      else if (!this.valkyrie.alive && !this.outcome) {
        this.outcome = 'lost'
        this.say('Venn  /  Ark Royal', 'Valkyrie is gone! Clear those boats or we’re next.')
      } else if (!this.remaining)
        this.fail('You held the gate too long. The invasion fleet surrounded the Ark.')
      else if (b.time >= this.nextCue) {
        this.nextCue = Infinity
        if (this.pulse) this.say('Engineering', 'EMP ready. One pulse will buy us nine seconds.')
      }
    } else if (this.phase === 'depart' && !this.remaining) {
      if (this.outcome === 'rescued' && !this.valkyrie.alive) this.outcome = 'lost'
      b.result = 'Victory'
    }
  }
}
