import { Arc, type Spawn } from './arc.ts'
import type { Battle, Ship } from './battle.ts'
import type { Setup } from './story.ts'

// A standalone parody sortie. Its sticker bits never enter campaign progress.
export const chaiBrief =
  'Pluspur and Minusgarh are attacking the Moon’s last chai stall. Their magnets are on. You’re the PM. Play matchmaker.'
export const chaiHelp =
  'Defend Chai One. Tap Rishta or press X when the heart lights up. Then fly the chai route or fight the wedding spam. Mute (X) jams all active bots for eight seconds.'
export class ChaiOps extends Arc {
  perfect = false
  stickers = 0
  private started = 0
  private jamUntil = 0
  private window: number
  constructor(b: Battle, setup: Setup, spawn: Spawn) {
    super(b, setup, spawn)
    b.carrier.name = 'Chai One'
    this.deadline = 18
    this.window = { Story: 10, Standard: 7, Ace: 4 }[setup.difficulty]
    for (const sign of [-1, 1]) {
      // The two delegations have lost their thrusters. Their attack drones are still live.
      const ship = spawn('destroyer', sign < 0 ? '+ Pluspur' : '− Minusgarh', sign * 360, 28, 20)
      ship.convoy = true
      ship.speed = 0
      ship.yaw = (sign * Math.PI) / 2
      this.convoy.push(ship)
      this.drone(sign < 0 ? 'Plus' : 'Minus', sign * 270, 120, 410, 75)
    }
    this.say('Chai One', 'PM ji, drones incoming! Tap Plus or Minus to send Alpha.', 5)
  }
  override get intro() {
    return [
      'Moon canteen, 08:59. Two rival countries have come for the last samosa.',
      'Pluspur turned on its magnet. So did Minusgarh. Opposite poles. You see the problem.',
      'Defend the chai stall. When the heart lights up, tap Rishta or press X to arrange a truce.',
    ]
  }
  override get choice() {
    return {
      title: 'Shaadi pakki!',
      text: 'Modi ji, you asked for a ceasefire. The captains sent a wedding invite. Your orders?',
      options: [
        ['Chai Express', 'Fly Kestrel through three moving rings before the wedding chai gets cold.'],
        ['Mute the family group', 'Fight three waves of reply-all bots. You get one eight-second mute.'],
      ],
    }
  }
  override get flying() {
    return this.phase === 'delivery'
  }
  override get targets() {
    if (this.flying) return this.anchors.slice(this.cursor, this.cursor + 1)
    return this.raiders.filter((s) => s.alive).slice(0, 3)
  }
  get ability() {
    if (this.phase === 'spam')
      return this.pulse
        ? 'Mute · X'
        : this.jamUntil > this.b.time
          ? 'Muted · ' + Math.ceil(this.jamUntil - this.b.time) + 's'
          : 'Mute spent'
    return this.pulse ? '♥ Rishta · X' : 'Rishta in ' + Math.ceil(this.remaining - this.window) + 's'
  }
  override get goal() {
    if (this.flying) return 'Deliver chai · ' + this.cursor + '/3'
    if (this.phase === 'spam') return 'Clear the bots · ' + this.wave + '/3'
    return this.pulse ? 'Tap Rishta now · X' : 'Defend Chai One'
  }
  override get endingText() {
    return this.flying
      ? 'The wedding party got its chai. The pilot got one star. “Bhaiya, biscuit kahan hai?”'
      : '8,412 relatives went silent. One message got through. “Beta, ab tumhari baari.”'
  }
  private drone(name: string, x: number, z: number, hull: number, power: number) {
    const d = this.spawn('bomber', name, x, 46, z, true)
    d.hunt = this.b.carrier
    d.max = d.hp = hull
    d.shield = d.capacity = 40
    d.speed = 45
    d.power = power
    d.period = 2.8
    d.shot = 0.8
    this.raiders.push(d)
  }
  private spark(s: Ship) {
    this.b.events.push({ type: 'emp', ship: s, at: s.pos.clone() })
  }
  // The same active ability slot as EMP and Patch, on the keyboard and touchscreen.
  override repair() {
    const b = this.b
    if (!this.pulse || b.result || b.choosing) return
    this.pulse = false
    b.shots = b.shots.filter((s) => !s.from.enemy)
    if (this.phase === 'magnet') {
      this.perfect = this.remaining <= 2
      this.stickers = 1
      this.phase = 'choice'
      for (const ship of this.convoy) {
        this.spark(ship)
        ship.vel.set(0, 0, 0)
      }
      for (const ship of this.raiders) ship.hp = 0
      b.stopTracking()
      b.shots.length = 0
    } else if (this.phase === 'spam') {
      this.jamUntil = b.time + 8
      this.silence()
      this.say('Group admin', 'Only admins can send messages. Wait. Sab admin hain?!')
    }
  }
  private silence() {
    for (const s of this.raiders.filter((s) => s.alive)) {
      s.shot = Math.max(s.shot, this.jamUntil - this.b.time)
      this.spark(s)
    }
  }
  override decide(first: boolean) {
    if (this.phase !== 'choice') return
    const b = this.b
    const pilot = b.ships.find((s) => s.kind === 'fighter' && s.alive)
    if (first && !pilot) return
    this.started = b.time
    this.raiders = []
    for (const w of ['Alpha', 'Bravo', 'Frigates'] as const) b.command(w, { type: 'Engage' })
    if (first) {
      this.phase = 'delivery'
      this.deadline = b.time + { Story: 66, Standard: 42, Ace: 34 }[this.setup.difficulty]
      this.pilot = pilot!
      this.pilot.pos.set(0, 36, 395)
      this.beacon('Adrak', -184, 35, 88)
      this.beacon('Elaichi', 204, 93, -230)
      this.beacon('Mandap', -110, -35, -642)
      this.launch()
      this.say('Kestrel', 'Adrak locked. Tap each new ring or press T. Boost on the straights.')
    } else {
      this.phase = 'spam'
      this.deadline = b.time + { Story: 95, Standard: 68, Ace: 60 }[this.setup.difficulty]
      this.pulse = true
      this.spam()
      if (b.pilot) b.track(this.raiders[0])
    }
  }
  private spam() {
    this.wave++
    if (this.wave === 1) {
      this.drone('Good', -285, 75, 500, 136)
      this.drone('Morning', 280, 75, 500, 136)
      this.say('Chai One', 'Two good morning GIFs. 48 terabytes each. Select All Wings and tap a bot.')
    } else if (this.wave === 2) {
      for (const i of [-1, 0, 1]) this.drone(['Re', 'Re Re', 'Fwd'][i + 1], i * 265, 46, 640, 158)
      this.say('IT desk', 'Someone replied “please stop replying all” to all.')
    } else {
      this.drone('Admin', 0, -62, 1830, 580)
      this.say(
        'Final boss',
        this.pulse
          ? 'Admin has joined. Use Mute to stop his voice note!'
          : 'Admin is recording a 47-minute voice note. Target him now!',
      )
    }
    if (this.b.time < this.jamUntil) this.silence()
  }
  private win() {
    this.stickers |= (this.flying ? 2 : 4) | (this.perfect ? 8 : 0)
    this.finish()
  }
  override update() {
    const b = this.b
    if (!b.carrier.alive)
      return this.finish(
        'Chai One went offline. Use All Wings to focus fire and Mute to stop incoming messages.',
      )
    if (!b.ships.some((s) => s.wing && s.alive))
      return this.finish('All escorts lost. The wedding is now a video call.')
    if (this.phase === 'magnet') {
      const t = b.time / this.deadline
      for (const [i, s] of this.convoy.entries()) {
        const sign = i ? 1 : -1
        s.pos.x = sign * (360 - 330 * t * t)
        s.pos.z = 20 + 116 * t
        s.vel.set((-sign * 660 * t) / this.deadline, 0, 116 / this.deadline)
      }
      if (!this.remaining)
        return this.finish(
          'The ships got stuck together. Both captains are blaming the parking sensors. Tap Rishta when the heart lights up.',
        )
      if (this.remaining <= this.window && !this.pulse) {
        this.pulse = true
        this.say(
          'Match found',
          'Rishta pakka karein? Tap Rishta or press X before they collide!',
          this.remaining,
        )
        b.events.push({ type: 'alert', ship: b.carrier, at: b.carrier.pos.clone() })
      } else if (!this.pulse && b.time >= 5 && this.speaker === 'Chai One') {
        this.say('Radar', 'Sir, yeh attack nahi… attraction hai. Wait for the pink heart.', this.remaining)
      }
      return
    }
    if (this.flying) {
      if (!this.pilot.alive || !this.remaining)
        return this.finish('Chai thandi ho gayi. Tap each new ring to track it and boost after turning.')
      const elapsed = b.time - this.started
      const mark = this.anchors[this.cursor]
      mark.pos.y = [35, 93, -35][this.cursor] + 48 * Math.sin(elapsed * 0.52)
      mark.vel.y = 48 * 0.52 * Math.cos(elapsed * 0.52)
      if (this.pilot.pos.distanceTo(mark.pos) < 70) {
        mark.hp = 0
        this.spark(mark)
        b.stopTracking()
        b.throttle = 0
        if (++this.cursor === this.anchors.length) return this.win()
        this.say(
          'Tap ' + this.anchors[this.cursor].name + ' / T',
          this.cursor === 1
            ? 'Adrak loaded. One uncle wants green tea. Request denied.'
            : 'No gravity. The elaichi is orbiting the cup.',
          this.remaining,
        )
      }
    } else if (this.phase === 'spam') {
      if (!this.remaining)
        return this.finish('Phone storage full. Use All Wings and target one bot at a time.')
      if (!this.targets.length) {
        if (this.wave === 3) return this.win()
        this.spam()
      }
    }
  }
}
