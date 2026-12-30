import { ChaiOps } from './chai.ts'
import { Arc } from './arc.ts'
import { difficultyScale, type Setup, type Kit } from './story.ts'
import { Fall } from './fall.ts'
import { Vector3 as V, MathUtils } from 'three'
export const STEP = 1 / 60
export const groups = ['Alpha', 'Bravo', 'Frigates'] as const
export type Wing = (typeof groups)[number]
export type Order =
  | { type: 'Engage' | 'Regroup' }
  | { type: 'Move'; point: V }
  | { type: 'Attack' | 'Defend'; target: Ship }
export type Control = {
  x: number
  y: number
  throttle: number
  boost: boolean
  fire: boolean
  missile: boolean
  autoFire?: boolean
}
export const neutral = (): Control => ({ x: 0, y: 0, throttle: 0, boost: false, fire: false, missile: false })
export const clamp = MathUtils.clamp
export const vec = (x = 0, y = 0, z = 0) => new V(x, y, z)
const stats = {
  // hull, shields, radius, speed, weapon range, damage, interval
  fighter: [205, 115, 8, 67, 315, 4.6, 0.42],
  frigate: [1750, 410, 27, 28, 365, 23, 1.35],
  carrier: [5100, 750, 62, 0, 360, 20, 1.25],
  dread: [7400, 0, 79, 0, 415, 19, 1.1],
  system: [1, 0, 12, 0, 0, 0, 1],
  generator: [1740, 0, 16, 0, 0, 0, 1],
  destroyer: [1080, 240, 26, 15, 320, 13, 1.6],
  interceptor: [190, 35, 8, 48, 240, 2.6, 0.48],
  bomber: [350, 85, 13, 24, 290, 44, 3.6],
}
export type Kind = keyof typeof stats
export type Shot = {
  p: V
  v: V
  from: Ship
  target?: Ship
  dmg: number
  life: number
  missile: boolean
  siege?: boolean
}
export type GameEvent = {
  type: 'emp' | 'burst' | 'impact' | 'plasma' | 'missile' | 'alert' | 'breach'
  ship: Ship
  at: V
  text?: string
}
export const forward = (yaw: number, pitch: number) =>
  vec(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
export class Ship {
  id: number
  kind: Kind
  name: string
  wing?: Wing
  beacon = false
  convoy = false
  hunt?: Ship
  pos: V
  enemy: boolean
  hp: number
  max: number
  shield: number
  capacity: number
  radius: number
  speed: number
  range: number
  power: number
  period: number
  vel = vec()
  yaw = 0
  pitch = 0
  roll = 0
  shot = 0
  last = -50
  missile = 0
  fuel = 100
  target?: Ship
  think = 0
  index = 0
  get alive() {
    return this.hp > 0
  }
  get dir() {
    return forward(this.yaw, this.pitch)
  }
  constructor(id: number, kind: Kind, name: string, pos: V, enemy: boolean, wing?: Wing) {
    this.id = id
    this.kind = kind
    this.name = name
    this.pos = pos
    this.enemy = enemy
    this.wing = wing
    const [h, s, r, v, range, pow, cd] = stats[kind]
    this.hp = this.max = kind === 'carrier' ? h : h * 1.85
    this.shield = this.capacity = s * 1.6
    this.radius = r
    this.speed = v
    this.range = range
    this.power = pow
    this.period = cd
    this.shot = id * 0.081
    this.yaw = enemy ? Math.PI : 0
  }
}
export const descriptions = {
  Engines: 'Stop the dreadnought’s patrol',
  Launchers: 'Silence guided missile volleys',
  Radar: 'Disrupt enemy targeting',
  Hangar: 'Stop interceptor reinforcements',
  Reactor: 'Deal 40% of maximum hull damage',
  Conduit: 'Interrupt this siege shot',
}
export class Battle {
  fall?: Fall
  arc?: Arc
  get chai() {
    return this.arc instanceof ChaiOps ? this.arc : undefined
  }
  kit: Kit = 'Vanguard'
  dodgeWait = 0
  private dodgeTime = 0
  private slip = vec()
  private enemyScale = 1
  private siegeTicks = 4800
  get choosing() {
    return this.fall?.phase === 'choice' || this.arc?.phase === 'choice'
  }
  get missileDelay() {
    return this.kit === 'Echo' ? 3 : this.kit === 'Bulwark' ? 6 : 5
  }
  get objectives() {
    return this.arc?.targets ?? this.fall?.targets ?? (this.shielded ? this.gens : [this.dread])
  }
  get canSiege() {
    return !this.fall && (!this.arc || this.arc.setup.chapter === 4)
  }
  cycle() {
    if (!this.pilot) return
    const targets = [
      ...new Set([
        ...(this.conduit.alive ? [this.conduit] : []),
        ...this.objectives,
        ...this.ships.filter((s) => s.enemy && s.kind !== 'system'),
      ]),
    ].filter((s) => this.exposed(s))
    const previous = targets.indexOf(this.priority ?? this.lock!)
    if (targets.length) this.track(targets[(previous + 1) % targets.length])
  }
  dodge(direction: number) {
    const s = this.pilot
    if (!s || this.dodgeWait > 0 || this.result || this.choosing) return
    this.dodgeWait = 6
    this.dodgeTime = 0.42
    this.slip.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).multiplyScalar(direction < 0 ? -1 : 1)
    this.shots = this.shots.filter((shot) => !shot.missile || shot.target !== s)
    this.event('emp', s)
  }
  systems: Ship[]
  engines: Ship
  launchers: Ship
  radar: Ship
  hangar: Ship
  reactor: Ship
  conduit: Ship
  priority?: Ship
  tracking = false
  private turnX = 0
  private turnY = 0
  track(target?: Ship) {
    const p = this.pilot
    if (!p) return
    const rank = (s: Ship) => {
      const delta = s.pos.clone().sub(p.pos)
      return delta.length() - delta.normalize().dot(p.dir) * 220
    }
    const chosen =
      target ??
      this.priority ??
      (this.arc ?? this.fall)?.targets.find((s) => s.alive) ??
      this.lock ??
      this.ships
        .filter((s) => s.enemy && this.exposed(s) && s.kind !== 'system')
        .sort((a, b) => rank(a) - rank(b))[0]
    if (
      !chosen ||
      (chosen.beacon && this.arc?.anchors[this.arc.cursor] !== chosen) ||
      (!chosen.enemy && !chosen.beacon && !(this.fall?.phase === 'rally' && chosen === this.carrier)) ||
      !this.exposed(chosen)
    )
      return
    if ((this.fall || this.arc) && this.throttle === 0) this.throttle = 44
    this.priority = chosen
    this.tracking = true
  }
  stopTracking() {
    this.tracking = false
    this.priority = undefined
    this.turnX = this.turnY = 0
  }
  interrupts = 0
  get countdown() {
    return this.conduit.alive ? (this.siegeTicks - (this.tick % this.siegeTicks)) / 60 : 0
  }
  exposed(s: Ship) {
    return (
      s.alive &&
      !(s === this.dread && this.arc) &&
      !((s === this.dread || s === this.reactor) && this.shielded)
    )
  }
  private release(s: Ship) {
    if (this.priority === s) this.stopTracking()
    for (const w of groups) {
      const o = this.orders[w]
      if ('target' in o && o.target === s) this.command(w, { type: 'Engage' })
    }
  }
  private systemsStep() {
    // Modules and generator pylons share the dreadnought's lateral motion.
    const dx = this.engines.alive ? Math.cos(this.time * 0.058) * 5 * STEP : 0
    for (const part of [this.dread, ...this.gens, ...this.systems]) {
      part.pos.x += dx
      part.vel.x = dx / STEP
    }
    if (this.tick % this.siegeTicks === this.siegeTicks - 1200) {
      this.conduit.hp = this.conduit.max
      this.event('alert', this.conduit, this.conduit.pos, 'Siege charging · Target the exposed conduit')
    }
    if (this.hangar.alive && this.tick % 6000 === 0 && this.tick <= 24000) {
      const ship = new Ship(
        this.ships.length,
        'interceptor',
        'Interceptor',
        this.hangar.pos.clone().add(vec(0, 14, 44)),
        true,
      )
      this.ships.push(ship)
      this.event('alert', ship, ship.pos, 'Hangar launched an interceptor')
    }
    if (this.launchers.alive && this.tick % 1080 === 0) {
      const t = this.ships
        .filter((s) => s.alive && s.wing && s.pos.distanceTo(this.dread.pos) < 550)
        .sort((a, b) => a.pos.distanceTo(this.dread.pos) - b.pos.distanceTo(this.dread.pos))[0]
      if (t) this.shoot(this.launchers, t, true)
    }
  }
  ships: Ship[] = []
  shots: Shot[] = []
  events: GameEvent[] = []
  carrier: Ship
  dread: Ship
  gens: Ship[]
  pilot?: Ship
  lock?: Ship
  time = 0
  result: '' | 'Victory' | 'Defeat' = ''
  damage = 0
  kills = 0
  throttle = 44
  orders: Record<Wing, Order>
  private tick = 0
  private danger = false
  get shielded() {
    return this.gens.some((g) => g.alive)
  }
  members(w: Wing) {
    return this.ships.filter((s) => s.wing === w && s.alive)
  }
  constructor(campaign: boolean | Setup = false) {
    const add = (kind: Kind, name: string, x: number, y: number, z: number, enemy = false, wing?: Wing) => {
      const ship = new Ship(this.ships.length, kind, name, vec(x, y, z), enemy, wing)
      if (wing) ship.index = this.members(wing).length
      this.ships.push(ship)
      return ship
    }
    this.carrier = add('carrier', 'Ark Royal', 0, 0, 505)
    for (const side of [-1, 1]) {
      const w = side < 0 ? 'Alpha' : 'Bravo'
      for (let i = 0; i < 3; i++)
        add(
          'fighter',
          w + ' ' + (i + 1),
          side * (218 + 44 * (i - 1)),
          24 + i * 4,
          295 + Math.abs(i - 1) * 42,
          false,
          w,
        )
      add('frigate', side < 0 ? 'Vigil' : 'Aegis', side * 89, 0, 222, false, 'Frigates')
    }
    this.dread = add('dread', 'Dreadnought', 0, 0, -535, true)
    this.gens = [
      add('generator', 'Generator A', -105, 25, -510, true),
      add('generator', 'Generator B', 105, 25, -510, true),
    ]
    for (const side of [-1, 1]) {
      add('destroyer', 'Destroyer', side * 220, -10, -285, true)
      for (let i = 0; i < 3; i++)
        add('interceptor', 'Interceptor', side * (115 + 50 * i), 20 * i - 18, -155 - 35 * i, true)
    }
    for (let i = -1; i <= 1; i++) add('bomber', 'Bomber', i * 85, 45, -335 - 25 * Math.abs(i), true).index = i
    const part = (name: keyof typeof descriptions, x: number, y: number, z: number, hp: number) => {
      const m = add('system', name, x, y, z - 535, true)
      m.hp = m.max = hp
      return m
    }
    this.engines = part('Engines', 0, 9, -113, 540)
    this.launchers = part('Launchers', 57, 17, -50, 620)
    this.launchers.power = 39
    this.radar = part('Radar', 0, 46, -41, 450)
    this.hangar = part('Hangar', -43, 13, 51, 670)
    this.reactor = part('Reactor', 0, 24, 20, 1250)
    this.conduit = part('Conduit', 0, 24, 111, 205)
    this.conduit.hp = 0
    this.systems = [this.engines, this.launchers, this.radar, this.hangar, this.reactor, this.conduit]
    this.orders = {
      Alpha: { type: 'Defend', target: this.carrier },
      Bravo: { type: 'Engage' },
      Frigates: { type: 'Engage' },
    }
    const setup = typeof campaign === 'boolean' ? undefined : campaign
    if (campaign === true || setup?.chapter === 1) this.fall = new Fall(this, add)
    else if (setup?.meme) this.arc = new ChaiOps(this, setup, add)
    else if (setup?.chapter) this.arc = new Arc(this, setup, add)
    if (setup) {
      this.kit = setup.kit
      this.enemyScale = difficultyScale[setup.difficulty]
      if (setup.chapter === 4) this.siegeTicks = 2700
      if (this.fall && setup.difficulty === 'Story') this.fall.deadline += 20
      for (const s of this.ships)
        if (s.kind === 'fighter') {
          s.shield = s.capacity *= this.kit === 'Bulwark' ? 1.6 : this.kit === 'Wasp' ? 0.7 : 1
        }
    }
  }
  command(w: Wing, order: Order) {
    if (
      'target' in order &&
      ((order.target === this.reactor && this.shielded) ||
        !order.target.alive ||
        (order.type === 'Attack') !== order.target.enemy)
    )
      return
    this.orders[w] = order
    for (const s of this.members(w)) s.think = 0
  }
  fly(s?: Ship) {
    if (s && (!s.alive || s.kind !== 'fighter')) return
    if (this.pilot) this.pilot.think = 0
    this.dodgeTime = 0
    this.stopTracking()
    this.pilot = s
    this.lock = undefined
    this.throttle = 44
    if (s) {
      const order = this.orders[s.wing!]
      const target =
        order.type === 'Attack' && this.exposed(order.target)
          ? order.target
          : s.target?.alive
            ? s.target
            : this.shielded
              ? this.closestGen(s)
              : this.dread
      if (target.kind === 'system') this.priority = target
      const aim = target.pos.clone().sub(s.pos).normalize()
      s.yaw = Math.atan2(-aim.x, -aim.z)
      s.pitch = Math.asin(aim.y)
      s.roll = 0
      s.shot = Math.min(0.15, s.shot)
      s.vel.copy(s.dir.multiplyScalar(this.throttle))
    }
  }
  private event(type: GameEvent['type'], ship: Ship, at = ship.pos, text?: string) {
    this.events.push({ type, ship, at: at.clone(), text })
  }
  private hit(s: Ship, damage: number, p: V) {
    this.event('impact', s, p)
    if (s.beacon || (s === this.dread && this.arc)) return
    if (!s.enemy) damage *= this.enemyScale
    if (!this.exposed(s) || (s === this.fall?.valkyrie && this.fall.phase !== 'rescue')) return
    if (s.enemy) this.damage += Math.min(s.hp + s.shield, damage)
    s.last = this.time
    const soak = Math.min(s.shield, damage)
    s.shield -= soak
    s.hp = Math.max(0, s.hp - damage + soak)
    if (!s.alive) {
      this.event('burst', s)
      if (s.kind === 'system') {
        if (s === this.conduit) this.interrupts++
        this.event(
          'breach',
          s,
          s.pos,
          s === this.conduit ? 'Siege interrupted · Carrier safe' : s.name + ' destroyed',
        )
        if (s === this.reactor && this.arc?.phase === 'destroy') {
          this.dread.hp = 0
          this.event('burst', this.dread)
        } else if (s === this.reactor) this.hit(this.dread, this.dread.max * 0.4, s.pos)
      } else if (s.enemy) this.kills++
      if (
        this.canSiege &&
        s.kind === 'bomber' &&
        !this.ships.some((t) => t.alive && t.kind === 'bomber') &&
        this.orders.Alpha.type === 'Defend'
      )
        this.event('alert', s, s.pos, 'Bombers cleared · Send Alpha forward with Engage')
      if (s === this.pilot) {
        this.fly()
        this.event('alert', s, s.pos, 'Fighter lost · Command restored')
      }
      if (s.kind === 'generator')
        this.event(
          'breach',
          s,
          s.pos,
          this.shielded ? 'Generator down · One remaining' : 'Shields down · Attack the dreadnought',
        )
      this.release(s)
    }
  }
  private choose(s: Ship) {
    const order = s.wing && this.orders[s.wing]
    if (order?.type === 'Attack' && order.target.alive)
      return order.target === this.dread && this.shielded ? this.closestGen(s) : order.target
    if (s.hunt?.alive) return s.hunt
    if (s.kind === 'bomber' && this.arc?.phase === 'escort')
      return this.arc.convoy.find((s) => s.alive) ?? this.carrier
    if (s.kind === 'bomber')
      return this.fall?.valkyrie.alive && this.fall.hunters.includes(s) ? this.fall.valkyrie : this.carrier
    let best: Ship | undefined,
      score = Infinity
    for (const t of this.ships) {
      if (
        t.beacon ||
        t.kind === 'system' ||
        !t.alive ||
        s.enemy === t.enemy ||
        (t === this.dread && this.shielded)
      )
        continue
      let d = s.pos.distanceTo(t.pos)
      if (order?.type === 'Move' && t.pos.distanceTo(order.point) > 230) continue
      if (order?.type === 'Regroup' && t.pos.distanceTo(this.carrier.pos) > 320) continue
      if (order?.type === 'Defend') {
        const dist = order.target.pos.distanceTo(t.pos)
        if (dist > 460) continue
        d = dist * 0.65 + d * 0.35 - (t.kind === 'bomber' ? 130 : 0)
      }
      if (s === this.dread && t.kind === 'frigate' && d < 410) d *= 0.32
      if (s.kind === 'interceptor' && t.kind === 'fighter') d *= 0.75
      if (d < score) {
        best = t
        score = d
      }
    }
    return best
  }
  private closestGen(s: Ship) {
    return this.gens
      .filter((g) => g.alive)
      .sort((a, b) => s.pos.distanceTo(a.pos) - s.pos.distanceTo(b.pos))[0]
  }
  private shoot(s: Ship, target: Ship | undefined, missile = false, player = false) {
    const speed = missile ? 162 : 380
    let dir = s.dir
    if (target) {
      const lead = s.pos.distanceTo(target.pos) / speed
      dir = target.pos.clone().addScaledVector(target.vel, lead).sub(s.pos).normalize()
    }
    if (s.enemy && !this.radar.alive && !missile && (!this.arc || this.canSiege)) {
      const phase = this.tick * 1.77 + s.id
      dir.add(vec(Math.sin(phase) * 0.135, Math.cos(phase) * 0.135, 0)).normalize()
    }
    const p = s.pos.clone().addScaledVector(dir, s.radius * 0.82)
    if (player) p.addScaledVector(vec(Math.cos(s.yaw), 0, -Math.sin(s.yaw)), this.tick % 2 ? 2.2 : -2.2)
    this.shots.push({
      p,
      v: dir.multiplyScalar(speed),
      from: s,
      target,
      dmg: player
        ? missile
          ? this.kit === 'Bulwark'
            ? 165
            : 100
          : this.kit === 'Wasp'
            ? 8
            : 6.4
        : s.power,
      life: missile ? 4 : player ? 1.55 : (s.range + 130) / speed,
      missile,
    })
    if (player || missile || s.radius > 20) this.event(missile ? 'missile' : 'plasma', s, p)
  }
  private steer(s: Ship, goal: V, speed: number) {
    const delta = goal.clone().sub(s.pos),
      d = delta.length()
    const desired = delta.normalize().multiplyScalar(Math.min(speed, d * 1.3))
    for (const other of this.ships) {
      if (other.kind === 'system' || !other.alive || other === s) continue
      const min = s.radius + other.radius + 17
      if (s.pos.distanceToSquared(other.pos) < min * min) {
        const diff = s.pos.clone().sub(other.pos)
        desired.addScaledVector(diff.normalize(), (min - s.pos.distanceTo(other.pos)) * 3)
      }
    }
    s.vel.lerp(desired, STEP * (s.radius > 20 ? 1.4 : 3))
    const facing =
      s.target && s.pos.distanceTo(s.target.pos) < s.range ? s.target.pos.clone().sub(s.pos) : s.vel
    if (facing.lengthSq() > 1) {
      const yaw = Math.atan2(-facing.x, -facing.z) - s.yaw
      const turn = Math.atan2(Math.sin(yaw), Math.cos(yaw))
      s.yaw += turn * STEP * (s.radius > 20 ? 1.5 : 4)
      s.pitch += (Math.asin(clamp(facing.y / facing.length(), -1, 1)) - s.pitch) * 3 * STEP
      s.roll += (clamp(turn, -0.52, 0.52) - s.roll) * 2 * STEP
    }
  }
  private ai(s: Ship) {
    if (s.convoy || s.kind === 'generator' || s.kind === 'system') return
    if ((s.think -= STEP) <= 0 || (s.target && !s.target.alive)) {
      s.target = this.choose(s)
      s.think = 0.37 + 0.031 * (s.id % 7)
    }
    const t = s.target,
      o = s.wing && this.orders[s.wing]
    if (s.speed) {
      const home = o?.type === 'Defend' ? o.target.pos : this.carrier.pos
      const offset = (s.index - (s.wing === 'Frigates' ? 0.5 : 1)) * 55
      let goal = home.clone().add(vec(offset, 25, -120))
      if (t) {
        const a = this.time * (s.radius > 20 ? 0.055 : 0.32) + s.id * 2.4
        const range = s.range * (s.radius > 20 ? 0.65 : 0.48)
        const side = s.enemy ? -1 : 1
        const angle = s.radius > 20 ? (s.id % 2 ? -0.45 : 0.45) : Math.sin(a) * 0.99
        goal = t.pos
          .clone()
          .add(
            vec(
              range * Math.sin(angle),
              s.radius > 20 ? 0 : Math.cos(a) * 54,
              side * range * Math.cos(angle),
            ),
          )
        goal.y = clamp(goal.y, -95, 95)
        if (s.kind === 'destroyer') goal.z = Math.min(goal.z, -115)
      }
      if (o?.type === 'Move') goal = o.point.clone().add(vec(offset, 10, Math.abs(offset) * 0.35))
      if (o?.type === 'Regroup')
        goal = home
          .clone()
          .add(vec(offset + (s.wing === 'Alpha' ? -155 : s.wing === 'Bravo' ? 155 : 0), 15, -100))
      this.steer(s, goal, s.speed)
    }
    if (t && s.shot <= 0 && s.pos.distanceTo(t.pos) <= s.range + t.radius) {
      this.shoot(s, t, s.kind === 'bomber')
      s.shot = s.period * (s.enemy && !this.radar.alive && (!this.arc || this.canSiege) ? 1.35 : 1)
    }
  }
  private manual(s: Ship, c: Control) {
    let x = c.x,
      y = c.y
    if (this.tracking && (!this.priority?.alive || Math.hypot(x, y) > 0.08)) this.stopTracking()
    const tracked = this.tracking ? this.priority : undefined
    let speedLimit = 87
    if (tracked) {
      const aim = tracked.pos.clone().sub(s.pos)
      const range = aim.length()
      aim.addScaledVector(tracked.vel, Math.min(0.45, range / 380)).normalize()
      const diff = Math.atan2(-aim.x, -aim.z) - s.yaw
      const angle = Math.atan2(Math.sin(diff), Math.cos(diff))
      x = clamp(-angle * 2.6, -1, 1)
      y = clamp((Math.asin(aim.y) - s.pitch) * 3, -1, 1)
      speedLimit =
        clamp((range - tracked.radius - (tracked.beacon ? 4 : 85)) * 0.65, 0, 87) *
        clamp(aim.dot(s.dir) * 1.6, 0, 1)
    }
    // Smooth the initial turn while braking quickly on release.
    this.turnX += (x - this.turnX) * (x === 0 ? 0.45 : 0.2)
    this.turnY += (y - this.turnY) * (y === 0 ? 0.45 : 0.2)
    const agility = this.kit === 'Wasp' ? 1.28 : this.kit === 'Bulwark' ? 0.84 : 1
    s.yaw -= this.turnX * STEP * 2.35 * agility
    s.pitch = clamp(s.pitch + this.turnY * STEP * 2.05 * agility, -1.49, 1.49)
    if (!tracked && Math.abs(y) < 0.02 && Math.abs(s.pitch) < 0.22) s.pitch *= 1 - STEP * 0.85
    s.roll += (-this.turnX * 0.9 - s.roll) * 7 * STEP
    this.throttle = clamp(this.throttle + c.throttle * 55 * STEP, 0, 87)
    const boost = c.boost && s.fuel > 1
    s.fuel = clamp(s.fuel + (boost ? (this.kit === 'Echo' ? -13 : -26) : c.boost ? 0 : 13) * STEP, 0, 100)
    const dir = s.dir
    const top = this.kit === 'Wasp' ? 183 : this.kit === 'Bulwark' ? 125 : 148
    s.vel.lerp(dir.clone().multiplyScalar(boost ? top : Math.min(speedLimit, this.throttle)), STEP * 6)
    if (this.dodgeTime > 0) {
      this.dodgeTime -= STEP
      s.pos.addScaledVector(this.slip, STEP * 250 * Math.sin((Math.PI * Math.max(0, this.dodgeTime)) / 0.42))
    }
    const previous = this.lock
    let score = 0.92
    this.lock = undefined
    for (const other of this.ships) {
      if (!other.enemy || !this.exposed(other)) continue
      const d = other.pos.clone().sub(s.pos)
      if (d.length() > 560) continue
      const dot = d.normalize().dot(dir)
      const sticky = previous === other
      if (dot < (sticky ? 0.93 : 0.953)) continue
      if (tracked?.enemy && tracked !== other) continue
      const a =
        dot + (sticky ? 0.014 : 0) + (this.priority === other ? 0.1 : other === this.conduit ? 0.009 : 0)
      if (a > score) {
        score = a
        this.lock = other
      }
    }
    if ((c.fire || (c.autoFire && this.lock)) && s.shot <= 0) {
      this.shoot(s, this.lock, false, true)
      s.shot = 0.13
    }
    if (c.missile && s.missile <= 0 && this.lock) {
      this.shoot(s, this.lock, true, true)
      s.missile = this.missileDelay
    }
    s.target = this.lock
  }
  private advanceShots() {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const b = this.shots[i],
        t = b.target
      if (b.missile && t?.alive)
        b.v.lerp(t.pos.clone().sub(b.p).normalize().multiplyScalar(162), 0.11).setLength(162)
      b.p.addScaledVector(b.v, STEP)
      b.life -= STEP
      for (const s of this.ships) {
        if (
          s.beacon ||
          (s === this.pilot && this.dodgeTime > 0) ||
          (b.siege && s !== this.carrier) ||
          (s.kind === 'system' && t !== s && b.from !== this.pilot) ||
          (s === this.dread && t?.kind === 'system') ||
          (s.kind === 'system' && t && t !== s) ||
          s.enemy === b.from.enemy ||
          !s.alive ||
          s.pos.distanceToSquared(b.p) > (s.radius + 1.8) ** 2
        )
          continue
        this.hit(s, b.dmg, b.p)
        b.life = 0
        break
      }
      if (b.life <= 0) {
        this.shots[i] = this.shots[this.shots.length - 1]
        this.shots.pop()
      }
    }
  }
  step(c: Control) {
    if (this.result || this.choosing) return
    this.dodgeWait = Math.max(0, this.dodgeWait - STEP)
    this.tick++
    this.time = this.tick * STEP
    if (this.canSiege) this.systemsStep()
    for (const s of this.ships) {
      if (!s.alive) continue
      s.shot -= STEP
      s.missile = Math.max(0, s.missile - STEP)
      if (this.time - s.last > 8)
        s.shield = Math.min(s.capacity, s.shield + STEP * (s === this.pilot ? 8 : 1.5))
      if (s === this.pilot) this.manual(s, c)
      else this.ai(s)
      if (s.speed) {
        s.pos.addScaledVector(s.vel, STEP)
        if (s === this.pilot) {
          const outside = s.pos.length() > 1010 || Math.abs(s.pos.y) > 440
          if (outside && !this.danger) this.event('alert', s, s.pos, 'Sector edge · Turn back')
          this.danger = outside
          s.pos.clampLength(0, 1100)
          s.pos.y = clamp(s.pos.y, -480, 480)
        }
        for (const other of this.ships) {
          if (other === s || !other.alive || other.radius < 16) continue
          const limit = s.radius + other.radius
          if (s.pos.distanceToSquared(other.pos) < limit ** 2)
            s.pos
              .sub(other.pos)
              .setLength(limit + 0.1)
              .add(other.pos)
        }
      }
    }
    this.advanceShots()
    if (this.dread.alive && this.conduit.alive && this.tick % this.siegeTicks === 0) {
      this.conduit.hp = 0
      this.release(this.conduit)
      this.event('alert', this.dread, this.dread.pos, 'Siege cannon fired')
      this.event('missile', this.dread)
      this.shots.push({
        from: this.dread,
        p: this.conduit.pos.clone(),
        target: this.carrier,
        v: vec(0, 0, 162),
        dmg: 940,
        life: 10,
        missile: true,
        siege: true,
      })
    }
    if (this.arc) {
      this.arc.update()
      return
    }
    if (this.fall) {
      this.fall.update()
      return
    }
    if (!this.carrier.alive || !this.ships.some((s) => s.alive && s.wing)) this.result = 'Defeat'
    else if (!this.dread.alive) this.result = 'Victory'
  }
}
