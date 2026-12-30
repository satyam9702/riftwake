import type { Battle, Kind, Ship } from './battle.ts'
import { recap, type Ending, type Route, type Setup } from './story.ts'
export type Spawn = (kind: Kind, name: string, x: number, y: number, z: number, enemy?: boolean) => Ship
type Phase =
  | 'race'
  | 'choice'
  | 'pursuit'
  | 'escort'
  | 'siege'
  | 'upload'
  | 'destroy'
  | 'magnet'
  | 'delivery'
  | 'spam'
export class Arc {
  b: Battle
  setup: Setup
  phase: Phase
  deadline = 0
  speaker = ''
  radio = ''
  until = 0
  reason = ''
  anchors: Ship[] = []
  convoy: Ship[] = []
  raiders: Ship[] = []
  pilot: Ship
  cursor = 0
  pulse = false
  wave = 0
  saved = 0
  route?: Route
  ending?: Ending
  medal = false
  raceTime = 0
  protected spawn: Spawn
  constructor(b: Battle, setup: Setup, spawn: Spawn) {
    this.b = b
    this.setup = setup
    this.spawn = spawn
    const { chapter, progress } = setup
    const margin = setup.difficulty === 'Story' ? 1.45 : setup.difficulty === 'Ace' ? 0.85 : 1
    this.pilot = b.members('Alpha')[0]
    this.pilot.name = 'Kestrel'
    if (chapter !== 4) {
      for (const ship of b.ships) if (ship.enemy) ship.hp = 0
      for (const group of ['Alpha', 'Bravo', 'Frigates'] as const)
        b.command(group, { type: 'Defend', target: b.carrier })
    }
    if (setup.meme) {
      this.phase = 'magnet'
      return
    }
    if (progress.outcome === 'rescued') {
      const ally = spawn('frigate', 'Valkyrie', 165, 5, 300)
      ally.power = 29
      ally.wing = 'Frigates'
      ally.index = 2
    }
    if (chapter === 2) {
      this.phase = 'race'
      this.pilot.pos.set(0, 12, 380)
      this.deadline = 80 * margin
      for (const [i, [x, y, z]] of [
        [-180, 46, 80],
        [255, 128, -245],
        [-215, -86, -515],
        [110, 40, -765],
      ].entries()) {
        this.beacon('Relay ' + (i + 1), x, y, z)
      }
      for (let i = 0; i < 4; i++) spawn('interceptor', 'Watcher', i * 106 - 145, 40, -80 - 110 * i, true)
      this.say('Venn', 'First relay locked. Tap each new relay to turn. Boost on the straights.', 6)
    } else if (chapter === 3) {
      this.phase = 'escort'
      this.pulse = true
      this.deadline = 90
      for (const side of [-1, 1]) {
        const ship = spawn('frigate', side < 0 ? 'Mercy' : 'Hope', side * 198, 10, 380)
        ship.speed = 0
        ship.max = ship.hp = 895
        ship.shield = ship.capacity = 200
        ship.power = 0
        ship.convoy = true
        this.convoy.push(ship)
      }
      b.command('Alpha', { type: 'Defend', target: this.convoy[0] })
      b.command('Bravo', { type: 'Defend', target: this.convoy[1] })
      b.command('Frigates', { type: 'Engage' })
      if (progress.route === 'open') {
        const ally = spawn('frigate', 'Beacon', 0, 0, 90)
        ally.wing = 'Frigates'
        ally.index = b.members('Frigates').length - 1
      }
      this.say(
        'Dr. Noor  /  Mercy',
        'Two surgery decks, one shield pulse. Use it when the torpedoes arrive.',
        7,
      )
    } else {
      this.phase = 'siege'
      this.deadline = 210 * margin
      b.dread.name = 'Warden'
      for (const g of b.gens) g.hp = g.max = 1550
      b.reactor.hp = b.reactor.max = 1750
      b.dread.max = b.dread.hp = 24000
      if (progress.escorts === 2) b.carrier.shield = b.carrier.capacity += 1250
      if (progress.route !== 'open') b.radar.hp = 0
      for (const group of ['Alpha', 'Bravo', 'Frigates'] as const) b.command(group, { type: 'Engage' })
      this.say('Venn', 'Bring down the two pylons. At 00:25 the Warden exposes its siege conduit.', 7)
    }
  }
  protected beacon(name: string, x: number, y: number, z: number) {
    const s = this.spawn('generator', name, x, y, z)
    s.beacon = true
    s.radius = 1
    this.anchors.push(s)
    return s
  }
  get intro() {
    const p = this.setup.progress
    if (this.setup.chapter === 2)
      return [
        'Your own voice. A date fourteen years ahead. Four relays still hold the rest of the message.',
        p.outcome === 'rescued'
          ? 'Ilyan  /  You brought us home. Now let us fly cover.'
          : 'Venn  /  No reply from Valkyrie. We’re going in alone.',
        'Fly within 70 m of each ring before the signal fades.',
      ]
    if (this.setup.chapter === 3)
      return [
        'Noor  /  We’ve got children in surgery. If we jump now, we lose power.',
        recap(p, 3),
        'Keep Mercy or Hope alive for 90 seconds. Target torpedo boats first.',
      ]
    return [
      'Sanctuary  /  Local date 2201. Your crew has aged six minutes.',
      'Venn  /  That invasion fleet was ours. Every jump sends the Warden back to Earth.',
      recap(p, 4) + ' Destroy both shield generators.',
    ]
  }
  get choice() {
    return this.setup.chapter === 2
      ? {
          title: 'An open channel',
          text: '“Do not reach the sanctuary. Every ship that crosses becomes part of the invasion.” Two hospital ships are asking for a safe route. The Warden is listening.',
          options: [
            ['Broadcast', 'Guide the hospitals in. A frigate joins the convoy, but more hunters hear you.'],
            [
              'Stay silent',
              'Smuggle the coordinates by courier. Delay the ambush and blind the Warden’s radar.',
            ],
          ],
        }
      : {
          title: 'Fourteen years',
          text: 'It was you who sent the warning. The core can carry one more message. Close the loop, or destroy it and strand the convoy in 2201.',
          options: [
            ['Send a new route', 'Pilot a fighter through two uplinks. Give Earth a different future.'],
            ['Break the loop', 'Destroy the exposed reactor with your fleet. No one goes back.'],
          ],
        }
  }
  get talking() {
    return this.b.time < this.until
  }
  get remaining() {
    return Math.max(0, this.deadline - this.b.time)
  }
  get flying() {
    return this.phase === 'race' || this.phase === 'upload'
  }
  get targets() {
    if (this.flying) return this.anchors.slice(this.cursor, this.cursor + 1)
    if (this.phase === 'escort')
      return this.raiders
        .filter((s) => s.alive)
        .sort((a, b) => a.pos.distanceToSquared(a.hunt!.pos) - b.pos.distanceToSquared(b.hunt!.pos))
        .slice(0, 3)
    if (this.phase === 'pursuit') return this.raiders.filter((s) => s.alive)
    if (this.phase === 'destroy') return [this.b.reactor]
    return this.b.gens
  }
  get goal() {
    switch (this.phase) {
      case 'race':
        return 'Trace signal · ' + this.cursor + '/4'
      case 'upload':
        return 'Transmit · ' + this.cursor + '/2'
      case 'pursuit':
        return 'Destroy the hunters'
      case 'escort':
        return 'Protect the convoy · ' + this.wave + '/3'
      case 'destroy':
        return 'Destroy the reactor'
      default:
        return 'Break the shields'
    }
  }
  get endingText() {
    if (this.setup.chapter === 2)
      return this.route === 'open'
        ? 'Beacon answers your broadcast. Behind her, six red signatures light up. The hospital ships are running out of time.'
        : 'Your courier slips between the patrols. The hospital ships have the coordinates. The Warden still thinks the belt is empty.'
    if (this.setup.chapter === 3)
      return (
        (this.saved === 2
          ? 'Both wards report green. Noor sends two shield cells to Ark Royal.'
          : 'One ward made it. Noor reads the names of the missing over the open channel.') +
        ' The gate opens. Every clock ticks forward fourteen years.'
      )
    return this.ending === 'home'
      ? 'Earth, 2187. A young Mara Venn hears your new coordinates and turns the convoy away. The invasion never arrives. In 2201 your radio goes quiet, then a child asks, “Are you coming home?”'
      : 'The Warden goes dark. The stars stay where they are. Fourteen years from home, 87,000 people wake to a permanent sunrise. Venn takes down the evacuation clock.'
  }
  protected say(who: string, line: string, t = 5) {
    this.speaker = who
    this.radio = line
    this.until = this.b.time + t
  }
  launch() {
    if (this.flying) {
      this.b.fly(this.pilot)
      this.b.track(this.anchors[0])
    }
  }
  decide(first: boolean) {
    if (this.phase !== 'choice') return
    const b = this.b
    b.stopTracking()
    if (this.setup.chapter === 2) {
      this.route = first ? 'open' : 'silent'
      this.phase = 'pursuit'
      this.deadline = b.time + (this.setup.difficulty === 'Story' ? 85 : 60)
      const ship = b.pilot!
      for (let i = 0; i < (first ? 3 : 2); i++) {
        const target = this.spawn('interceptor', 'Echo ' + (i + 1), -180 + i * 200, 55, -388, true)
        target.max = target.hp = 240
        target.shield = target.capacity = 50
        target.hunt = ship
        this.raiders.push(target)
      }
      for (const group of ['Alpha', 'Bravo', 'Frigates'] as const) b.command(group, { type: 'Engage' })
      b.track(this.raiders[0])
      this.say('Venn', 'Hunters on our tail. Clear them before they follow us to the convoy.')
    } else {
      const fighter =
        b.pilot ?? b.ships.filter((s) => s.kind === 'fighter' && s.alive).sort((a, b) => b.hp - a.hp)[0]
      if (first && !fighter) return
      this.ending = first ? 'home' : 'ashes'
      this.deadline = b.time + (this.setup.difficulty === 'Story' ? 110 : 75)
      if (first) {
        this.phase = 'upload'
        this.beacon('Uplink 1', 320, 98, -90)
        this.beacon('Uplink 2', 0, 70, -726)
        this.pilot = fighter!
        this.pilot.shield = this.pilot.capacity += 440
        this.launch()
        this.say('Venn', 'Shields overcharged. Fly to both rings. This time, tell me where to go.')
      } else {
        this.phase = 'destroy'
        if (b.pilot) b.track(b.reactor)
        this.say('Engineering', 'Reactor exposed. Target the core with every wing.')
      }
    }
  }
  repair() {
    if (this.phase !== 'escort' || !this.pulse) return
    this.pulse = false
    const b = this.b
    for (const s of this.convoy.filter((s) => s.alive)) {
      s.hp = Math.min(s.max, s.hp + 520)
      s.capacity += 360
      s.shield = s.capacity
      b.events.push({ type: 'emp', ship: s, at: s.pos.clone() })
    }
    b.shots = b.shots.filter((s) => !s.from.enemy)
    this.say('Engineering', 'Hull patches holding. Reserve shields online.')
  }
  private ambush() {
    const n = ++this.wave
    const side = n === 2 ? 1 : -1
    const amount = (this.setup.progress.route === 'open' ? 1 : 0) + (n === 3 ? 4 : 3)
    for (let i = 0; i < amount; i++) {
      const t = this.convoy[(n - 1 + (i >= 2 ? 1 : 0)) % 2]
      const s = this.spawn(
        'bomber',
        'Torp ' + n + String.fromCharCode(65 + i),
        side * (355 + i * 45),
        45 - i * 15,
        t.pos.z - 135 - i * 28,
        true,
      )
      s.hunt = t
      s.speed = 46
      s.max = s.hp = 270
      s.shield = s.capacity = 35
      s.power = 76
      s.period = 3.1
      this.raiders.push(s)
    }
    this.say(
      'Venn',
      [
        'Port side! Send Alpha after the first boats.',
        'Starboard ambush. Get Bravo across to Hope.',
        'Last wave. Keep those boats away from the wards.',
      ][n - 1],
    )
  }
  protected finish(reason = '') {
    this.reason = reason
    this.b.result = reason ? 'Defeat' : 'Victory'
  }
  update() {
    const b = this.b
    if (!b.carrier.alive) return this.finish('Ark Royal was destroyed.')
    if (!b.ships.some((s) => s.wing && s.alive)) return this.finish('No escorts survived.')
    if (this.phase === 'escort') {
      for (const [i, s] of this.convoy.entries()) {
        s.pos.z = 380 - b.time * 9.7
        s.pos.x = (i ? 1 : -1) * (198 - 1.48 * b.time)
        s.vel.set(i ? -1.48 : 1.48, 0, -9.7)
      }
      this.saved = this.convoy.filter((s) => s.alive).length
      if (!this.saved) return this.finish('Both hospital ships fell before the gate opened.')
      if (!this.remaining) {
        this.medal = this.saved === 2
        return this.finish()
      }
      if (this.wave < 3 && b.time >= [this.setup.progress.route === 'open' ? 5 : 12, 34, 61][this.wave])
        this.ambush()
      if (this.wave && this.raiders.every((s) => !s.alive) && !this.talking && this.speaker !== 'Mercy net')
        this.say(
          'Mercy net',
          this.wave < 3
            ? 'Scope clear. Regroup at the hospitals.'
            : 'Clear through the gate. Thank you, Admiral.',
          Math.min(4, this.remaining),
        )
      return
    }
    if (!this.remaining)
      return this.finish('The window closed. Boost on straight runs or direct all three wings to focus fire.')
    if (this.flying) {
      if (!this.pilot.alive) return this.finish('The uplink was lost with your fighter.')
      const mark = this.anchors[this.cursor]
      if (mark.pos.distanceTo(this.pilot.pos) < 70) {
        mark.hp = 0
        b.events.push({ type: 'emp', ship: mark, at: mark.pos.clone() })
        this.cursor++
        if (this.cursor === this.anchors.length) {
          b.stopTracking()
          if (this.phase === 'upload') {
            this.medal = b.interrupts > 0
            return this.finish()
          }
          this.raceTime = b.time
          this.phase = 'choice'
        } else {
          this.say(
            'Tap ' + this.anchors[this.cursor].name + '  /  T to track',
            this.phase === 'upload'
              ? 'Mara, turn back. Take the dark side of the Moon.'
              : ['…every ship that crosses…', '…becomes part of the invasion…', '…even yours, Admiral.'][
                  this.cursor - 1
                ],
            4,
          )
          b.stopTracking()
          b.throttle = 0
          b.events.push({
            type: 'alert',
            ship: mark,
            at: mark.pos.clone(),
            text: 'Select ' + this.anchors[this.cursor].name + ' or press T',
          })
        }
      }
    } else if (this.phase === 'pursuit' && this.raiders.every((s) => !s.alive)) {
      this.medal = this.raceTime <= 39
      this.finish()
    } else if (this.phase === 'siege' && !b.shielded) this.phase = 'choice'
    else if (this.phase === 'destroy' && !b.reactor.alive) {
      this.medal = b.interrupts > 0
      this.finish()
    }
  }
}
