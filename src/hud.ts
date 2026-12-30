import { rescueHull } from './fall.ts'
import { Battle, Ship, groups, vec, clamp, type Wing } from './battle.ts'
import type { View } from './view.ts'
export function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}
export const icon = (name: string) => '<svg><use href="#' + name + '"/></svg>'
export function timestamp(t: number) {
  return [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
}
export function bar(id: string, hp: number) {
  el(id).style.width = clamp(hp, 0, 1) * 100 + '%'
}
const cyan = '#70f7ff',
  danger = '#ff7868',
  gold = '#ffc386'
export class HUD {
  ctx = el<HTMLCanvasElement>('overlay').getContext('2d')!
  mouse = { x: -1, y: -1 }
  touch = false
  all = false
  anchors: { x: number; y: number; ship: Ship; radius: number }[] = []

  private lastTargets = ''
  private lastFlash = 0
  private lastMode = ''
  constructor() {
    this.resize()
    el('squadrons').innerHTML = groups
      .map(
        (w, i) =>
          '<button data-wing="' +
          w +
          '" title="' +
          (i + 1) +
          ' · Select ' +
          w +
          '">' +
          icon(i === 2 ? 'frigate' : 'fighter') +
          '<b></b><small></small></button>',
      )
      .join('')
  }
  resize() {
    const scale = Math.min(devicePixelRatio, 2)
    this.ctx.canvas.width = innerWidth * scale
    this.ctx.canvas.height = innerHeight * scale
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }
  notify(text: string, sec = 3) {
    el('flash').innerText = text
    clearTimeout(this.lastFlash)
    this.lastFlash = window.setTimeout(() => (el('flash').innerText = ''), sec * 1000)
  }
  pick(x: number, y: number, hostileOnly = false) {
    let best: Ship | undefined,
      dist = Infinity
    for (const a of this.anchors) {
      if (!a.ship.alive || (hostileOnly && !a.ship.enemy && !a.ship.beacon)) continue
      const d = Math.hypot(a.x - x, a.y - y)
      if (d < dist && d < Math.max(this.touch ? 30 : 21, a.radius + 7)) {
        best = a.ship
        dist = d
      }
    }
    return best
  }
  private drawRing(x: number, y: number, r: number, color: string, square = false) {
    const c = this.ctx
    c.strokeStyle = color
    c.lineWidth = 1.45
    c.beginPath()
    if (square) {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          c.moveTo(x + i * r, y + j * r * 0.46)
          c.lineTo(x + i * r, y + j * r)
          c.lineTo(x + i * r * 0.46, y + j * r)
        }
    } else c.arc(x, y, r, 0, 2 * Math.PI)
    c.stroke()
  }
  private magnet(b: Battle, v: View) {
    const m = b.chai
    if (!m || m.phase !== 'magnet') return
    const [a, z] = m.convoy.map((s) => v.project(s.pos))
    if (a.back || z.back) return
    const c = this.ctx
    const pink = m.pulse ? '#ff4f8c' : '#b3dfff'
    c.save()
    c.strokeStyle = pink
    c.lineWidth = 2
    c.setLineDash([4, 7])
    c.lineDashOffset = -b.time * 27
    c.beginPath()
    c.moveTo(a.x, a.y)
    c.lineTo(z.x, z.y)
    c.stroke()
    c.setLineDash([])
    c.translate((a.x + z.x) / 2, (a.y + z.y) / 2)
    const scale = (innerHeight < 500 ? 0.72 : 1) * (m.pulse ? 1.2 + 0.11 * Math.sin(b.time * 7) : 0.82)
    c.scale(scale, scale)
    c.shadowColor = pink
    c.shadowBlur = m.pulse ? 14 : 5
    c.fillStyle = m.pulse ? pink : '#112135'
    c.beginPath()
    c.moveTo(0, 14)
    c.bezierCurveTo(-33, -5, -11, -23, 0, -10)
    c.bezierCurveTo(11, -23, 33, -5, 0, 14)
    c.fill()
    c.strokeStyle = m.pulse ? '#fff' : pink
    c.stroke()
    c.restore()
  }
  private route(b: Battle, v: View, w: Wing) {
    const c = this.ctx,
      order = b.orders[w]
    for (const s of b.members(w)) {
      const p = v.project(s.pos)
      const dest =
        order.type === 'Move'
          ? order.point
          : 'target' in order
            ? order.target.pos
            : order.type === 'Regroup'
              ? b.carrier.pos
              : s.target?.pos
      if (!dest || !p.on) continue
      const q = v.project(dest)
      if (q.back) continue
      c.beginPath()
      c.moveTo(p.x, p.y)
      c.lineTo(q.x, q.y)
      c.strokeStyle = '#8ce9ff88'
      c.lineWidth = 1
      c.setLineDash([5, 6])
      c.stroke()
      c.setLineDash([])
      if (order.type === 'Move') this.drawRing(q.x, q.y, 10, cyan)
    }
  }
  private label(text: string, x: number, y: number, color: string, size = 13) {
    const c = this.ctx
    c.font = '700 ' + size + 'px Rajdhani'
    c.textAlign = 'center'
    c.fillStyle = color
    c.lineWidth = 3
    c.strokeStyle = '#030c18df'
    c.strokeText(text, x, y)
    c.fillText(text, x, y)
  }
  private updateUI(b: Battle, w: Wing, chosen?: Ship) {
    const pilot = b.pilot
    if (this.lastMode !== (pilot?.name || 'fleet')) {
      this.lastMode = pilot?.name || 'fleet'
      el('tactical').hidden = !!pilot
      el('flight').hidden = !pilot
      el('modeLabel').innerText = pilot?.name || 'Fleet command'
    }
    const stamp = timestamp(b.time)
    if (el('clockText').textContent !== stamp) el('clockText').textContent = stamp
    const pct = (b.carrier.hp + b.carrier.shield) / (b.carrier.max + b.carrier.capacity)
    el('status').querySelector('i')!.style.width = 100 * pct + '%'
    el('status').querySelector('strong')!.textContent = Math.ceil(pct * 100) + '%'
    const warning = el('intercept')
    warning.hidden = !b.conduit.alive
    if (!warning.hidden) {
      warning.dataset.target = String(b.conduit.id)
      warning.querySelector('strong')!.textContent = b.countdown.toFixed(1) + 's'
      warning.querySelector('i')!.style.width = (100 * b.conduit.hp) / b.conduit.max + '%'
      const order = b.orders[w]
      warning.querySelector('b')!.textContent = pilot
        ? b.priority === b.conduit
          ? 'Marked'
          : 'Mark conduit'
        : order.type === 'Attack' && order.target === b.conduit
          ? (this.all ? 'All wings' : w) + ' attacking'
          : 'Target conduit'
    }
    const f = b.fall,
      arc = b.arc,
      mission = arc ?? f
    el('systems').hidden = !b.canSiege
    el('return').hidden = f?.phase === 'rally' || !!arc?.flying
    el('cycle').hidden = f?.phase === 'rally' || !!arc?.flying
    const emp = el<HTMLButtonElement>('pulse')
    emp.hidden =
      f?.phase !== 'rescue' && arc?.phase !== 'escort' && arc?.phase !== 'magnet' && arc?.phase !== 'spam'
    emp.classList.toggle('rishta', arc?.phase === 'magnet')
    if (b.chai && !emp.hidden && emp.textContent !== b.chai.ability) emp.textContent = b.chai.ability
    emp.disabled = !mission?.pulse
    if (arc?.phase === 'escort') {
      const [left, right] = arc.convoy.map((s) =>
        s.alive ? Math.ceil(((s.hp + s.shield) * 100) / (s.max + s.capacity)) + '%' : 'Lost',
      )
      emp.innerHTML =
        (arc.pulse ? 'Patch · X' : 'Patch spent') + '<small>' + left + ' / ' + right + '</small>'
    }
    const radio = el('radio')
    radio.hidden = !mission?.talking || !el('paused').hidden
    if (mission) {
      if (radio.querySelector('div')!.textContent !== mission.radio) {
        radio.querySelector('small')!.textContent = mission.speaker
        radio.querySelector('div')!.textContent = mission.radio
      }
      el('goal').textContent = mission.goal + '  ·  ' + timestamp(Math.ceil(mission.remaining))
      el('goal').classList.toggle('urgent', mission.remaining < 10)
    }
    if (pilot) el<HTMLInputElement>('thrust').value = String(b.throttle)
    if (f) {
      if (f.phase === 'rescue')
        emp.innerHTML =
          (f.pulse ? 'EMP · X' : 'EMP spent') +
          '<small>Valkyrie ' +
          Math.ceil((100 * f.valkyrie.hp) / rescueHull) +
          '%</small>'
    }
    const targets = b.objectives
    const key = (mission?.phase ?? 'battle') + targets.map((s) => s.name + s.alive + s.id).join('')
    if (this.lastTargets !== key) {
      this.lastTargets = key
      el('targets').classList.toggle('rally', f?.phase === 'rally' || !!arc?.flying)
      if (!mission) {
        el('goal').classList.remove('urgent')
        el('goal').innerText = b.shielded ? 'Destroy shield generators' : 'Destroy the dreadnought'
      }
      el('targets').innerHTML = targets
        .map(
          (s) =>
            '<button data-target="' +
            s.id +
            '" ' +
            (s.alive ? '' : 'disabled') +
            '>' +
            s.name +
            ' <span></span><i></i></button>',
        )
        .join('')
    }
    el('targets')
      .querySelectorAll('button')
      .forEach((node, i) => {
        const pct = targets[i].hp / targets[i].max
        node.classList.toggle('marked', targets[i] === b.priority)
        node.disabled = !targets[i].alive
        node.querySelector('span')!.textContent =
          pilot && (f?.phase === 'rally' || targets[i].beacon)
            ? Math.ceil(pilot.pos.distanceTo(targets[i].pos)) + ' m'
            : pct > 0
              ? Math.ceil(pct * 100) + '%'
              : 'DOWN'
        node.querySelector('i')!.style.width = pct * 100 + '%'
      })
    if (!pilot) {
      el('squadrons')
        .querySelectorAll('button')
        .forEach((btn, i) => {
          const name = groups[i],
            num = b.members(name).length
          btn.classList.toggle('active', this.all || name === w)
          btn.disabled = !num
          btn.querySelector('b')!.textContent = name + ' · ' + num
          const order = b.orders[name]
          btn.querySelector('small')!.textContent = num ? order.type : 'Lost'
        })
      const fly = el('commands').querySelector<HTMLButtonElement>('[data-action="fly"]')!
      fly.disabled = !b.ships.some((s) => s.kind === 'fighter' && s.alive)
      fly.title = 'Pilot ' + (chosen?.alive ? chosen.name : 'next fighter') + ' (F)'
    } else {
      const s = pilot
      el('track').setAttribute('aria-pressed', String(b.tracking))
      el('track').querySelector('span')!.textContent = b.tracking ? 'Release' : 'Track'
      const dodge = el<HTMLButtonElement>('dodge')
      dodge.disabled = b.dodgeWait > 0
      const text = b.dodgeWait > 0 ? 'Dodge ' + Math.ceil(b.dodgeWait) + 's' : 'Dodge'
      if (dodge.firstChild!.textContent !== text) dodge.firstChild!.textContent = text
      el('missile').style.setProperty('--fill', (1 - s.missile / b.missileDelay) * 100 + '%')
      el('missile').classList.toggle('locked', !!b.lock && !s.missile)
      el('missile').querySelector('span')!.textContent =
        s.missile > 0 ? s.missile.toFixed(1) + 's' : 'Missile'
      el('boost').style.setProperty('--fill', s.fuel + '%')
      el('boost').classList.toggle('low', s.fuel < 15)
      bar('pilotHull', s.hp / s.max)
      bar('pilotShield', s.shield / s.capacity)
      el('pilotName').textContent =
        'Shield ' +
        Math.ceil((s.shield / s.capacity) * 100) +
        '% · Hull ' +
        Math.ceil((s.hp / s.max) * 100) +
        '%'
      el('velocity').textContent = Math.round(s.vel.length()) + ' m/s  ·  Boost ' + Math.round(s.fuel) + '%'
      el('weapons').innerText =
        (b.lock
          ? 'LOCK · ' + b.lock.name.toUpperCase()
          : b.tracking && b.priority
            ? 'TRACK · ' + b.priority.name.toUpperCase()
            : 'SEEKING TARGET') +
        '\n' +
        (s.missile > 0 ? 'MISSILE · ' + s.missile.toFixed(1) + 's' : b.lock ? 'MISSILE READY' : 'NO LOCK')
    }
  }
  draw(b: Battle, v: View, w: Wing, chosen?: Ship) {
    const c = this.ctx,
      W = innerWidth,
      H = innerHeight,
      small = W <= 1020 || H <= 560,
      p = b.pilot
    c.clearRect(0, 0, W, H)
    this.updateUI(b, w, chosen)
    this.anchors = []
    c.save()
    c.shadowColor = '#02111e'
    c.shadowBlur = 3
    this.magnet(b, v)
    if (!p) for (const wing of this.all ? groups : [w]) this.route(b, v, wing)
    const order = b.orders[w]
    const marking = 'target' in order ? order.target : undefined
    const gen = b.objectives.find((s) => s.alive) ?? b.dread
    const objective = b.priority?.alive ? b.priority : b.conduit.alive ? b.conduit : gen
    const targets: { x: number; y: number; w: number }[] = []
    const labels: { x: number; y: number; text: string; color: string; rank: number }[] = []
    for (const s of b.ships) {
      if (!s.alive || p === s || (s.beacon && s !== b.arc?.anchors[b.arc.cursor])) continue
      const { x, y, on, back } = v.project(s.pos)
      if (p && s === objective && (!on || y < (small ? 65 : 92) || y > H - 47)) {
        const a = Math.atan2(y - H / 2, x - W / 2) + (back ? Math.PI : 0)
        const dx = Math.cos(a),
          dy = Math.sin(a)
        const dist = Math.min((W / 2 - 71) / Math.abs(dx), (H / 2 - (small ? 76 : 112)) / Math.abs(dy))
        const px = W / 2 + dx * dist,
          py = H / 2 + dy * dist
        c.save()
        c.translate(px, py)
        c.rotate(a)
        c.fillStyle = gold
        c.beginPath()
        c.moveTo(11, 0)
        c.lineTo(-6, 6)
        c.lineTo(-6, -6)
        c.fill()
        c.restore()
        this.label(s.name.toUpperCase(), px, py + 21, gold, 12)
      }
      if (!on) continue
      if (s.kind === 'system' && s !== b.conduit && s !== marking && s !== b.priority && s !== b.lock)
        continue
      const objectiveShip = s.beacon || s.convoy || b.fall?.targets.includes(s) || b.fall?.valkyrie === s
      const selected = (this.all ? !!s.wing : s.wing === w) && (!p || p.target === s),
        isGen = s.kind === 'generator' && !s.beacon && !b.fall
      const color = objectiveShip
        ? s.enemy
          ? gold
          : cyan
        : s.kind === 'system'
          ? '#ffe176'
          : isGen
            ? gold
            : s.enemy
              ? danger
              : selected
                ? cyan
                : '#a3daff'
      const active = s === b.conduit || (p ? b.lock === s || s === b.priority : s === chosen || s === marking)
      const d = v.camera.position.distanceTo(s.pos)
      const radius = clamp(((s.radius * H) / d) * 0.94, small ? 5 : 8, Math.min(68, H * 0.15))
      if (!p || s.enemy || s.beacon) this.anchors.push({ x, y, ship: s, radius })
      if (p && !s.enemy && d > 320 && !objectiveShip) continue
      if (selected || active || isGen || objectiveShip)
        this.drawRing(x, y, radius + (active ? 5 : 3), color, active || isGen)
      if (!p || s.enemy) {
        c.beginPath()
        const r = small ? 3.4 : 4.2,
          py = y - radius - 6
        c.moveTo(x - r, py)
        c.lineTo(x, py + (s.enemy ? r : -r))
        c.lineTo(x + r, py)
        c.strokeStyle = color
        c.lineWidth = 2
        c.stroke()
        if (s.hp < s.max || isGen || s.radius > 24) {
          const len = clamp(radius * 2, small ? 14 : 21, 72)
          c.fillStyle = '#05121ddd'
          c.fillRect(x - len / 2 - 1, y + radius + 4, len + 2, 4)
          c.fillStyle = color
          c.fillRect(x - len / 2, y + radius + 5, (len * s.hp) / s.max, 2)
        }
      }
      const tag =
        objectiveShip ||
        isGen ||
        active ||
        (!p && (s === b.carrier || s === b.dread || (s.kind === 'bomber' && s.index === 0)))
      if (tag) {
        let text =
          s === b.carrier
            ? b.chai
              ? 'CHAI ONE'
              : b.fall
                ? 'ARK ROYAL'
                : 'CARRIER'
            : isGen
              ? small
                ? 'GEN ' + s.name.at(-1)
                : s.name.toUpperCase()
              : s.name.toUpperCase()
        if (s === b.dread && b.shielded) text = 'SHIELDED'
        if (p && b.tracking && s === b.priority) text = '◆ ' + text
        if (p) text += ' · ' + Math.round(s.pos.distanceTo(p.pos)) + ' M'
        const ty = y - radius - (small ? 11 : 16)
        labels.push({ text, x, y: ty, color, rank: active ? 0 : isGen ? 1 : s.kind === 'bomber' ? 3 : 2 })
      }
    }
    for (const label of labels.sort((a, b) => a.rank - b.rank)) {
      const { text, x, color, rank } = label,
        tw = text.length * (small ? 2.95 : 3.65)
      let y = label.y
      while (targets.some((t) => Math.abs(t.y - y) < 15 && Math.abs(t.x - x) < tw + t.w + 5)) y -= 15
      if (y < (small ? 70 : 100) || y > H - 54 || label.y - y > (rank < 2 ? 31 : 10)) continue
      this.label(text, x, y, color, small ? 11 : 13)
      targets.push({ x, y, w: tw })
    }
    if (!p && !this.touch) {
      const s = this.pick(this.mouse.x, this.mouse.y)
      if (s) {
        const { x, y } = v.project(s.pos)
        const prompt = s.enemy ? 'Attack' : s.wing ? 'Select' : 'Defend'
        this.label(
          prompt + ' · ' + s.name + '  ' + Math.ceil((s.hp / s.max) * 100) + '%',
          x,
          y + 36,
          '#ffffff',
          15,
        )
      }
    }
    if (p) {
      const at = v.project(p.pos.clone().addScaledVector(p.dir, 265))
      const speed = clamp((p.vel.length() - 85) / 65, 0, 1)
      if (speed > 0) {
        c.save()
        c.shadowBlur = 0
        c.strokeStyle = 'rgba(177,230,255,' + speed * 0.42 + ')'
        c.lineWidth = 1.25
        c.beginPath()
        for (let i = 0; i < 56; i++) {
          const a = i * 2.4,
            r = 0.21 + ((i * 0.1247 + b.time * 0.76) % 1) * 0.5
          c.moveTo(W * (0.5 + Math.cos(a) * r), H * (0.5 + Math.sin(a) * r))
          c.lineTo(W * (0.5 + Math.cos(a) * r * 1.13), H * (0.5 + Math.sin(a) * r * 1.13))
        }
        c.stroke()
        c.restore()
      }
      const x = at.x,
        y = at.y
      if (at.on) {
        const color = b.lock ? gold : '#d8fcff'
        this.drawRing(x, y, 15, color)
        this.drawRing(x, y, 1.5, color)
        for (const a of [0, Math.PI, -Math.PI / 2]) {
          c.beginPath()
          c.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11)
          c.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22)
          c.stroke()
        }
        if (!this.touch && !b.tracking && this.mouse.x > 0)
          this.drawRing(this.mouse.x, this.mouse.y, 6, '#b5feffb5')
      }
      if (b.time - p.last < 0.45) {
        c.strokeStyle = 'rgba(255,80,55,' + (0.45 - b.time + p.last) + ')'
        c.lineWidth = 16
        c.strokeRect(0, 0, W, H)
      }
    }
    c.restore()
  }
}
