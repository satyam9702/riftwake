import { descriptions, Battle, Ship, STEP, groups, neutral, clamp, type Wing } from './battle.ts'
import { HUD, el, icon, timestamp } from './hud.ts'
import { AudioBus } from './audio.ts'
import type { View } from './view.ts'

const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
document.body.classList.toggle('touch', touch)
const hud = new HUD(),
  audio = new AudioBus()
hud.touch = touch
const menu = el('menu'),
  game = el('game'),
  modal = el('modal'),
  film = el('cinematic')
const overlay = el<HTMLCanvasElement>('overlay'),
  launch = el<HTMLButtonElement>('launch')
const $ = (s: string) => document.querySelector<HTMLButtonElement>(s)!
type Stats = { best: number; wins: number; battles: number; damage: number; lost: number }
const saved = {
  volume: 56,
  mute: false,
  quality: 'Auto',
  sensitivity: 1,
  stats: { best: 0, wins: 0, battles: 0, damage: 0, lost: 0 } as Stats,
}
try {
  Object.assign(saved, JSON.parse(localStorage.getItem('riftwake-v1') || '{}'))
} catch {}
function store() {
  try {
    localStorage.setItem('riftwake-v1', JSON.stringify(saved))
  } catch {}
}
function sound() {
  audio.volume(saved.mute ? 0 : saved.volume / 100)
  const btn = $('[data-action=sound]')
  btn.innerHTML = icon(saved.mute ? 'mute' : 'sound')
  btn.setAttribute('aria-pressed', String(!saved.mute))
}
sound()
for (let i = 0; i < 48; i++) {
  const d = document.createElement('i')
  d.style.cssText =
    'left:' +
    Math.random() * 100 +
    '%;top:' +
    Math.random() * 100 +
    '%;animation-delay:-' +
    Math.random() * 8 +
    's;animation-duration:' +
    (3 + Math.random() * 5) +
    's'
  el('dust').appendChild(d)
}

let v: View,
  b = new Battle(),
  state: 'menu' | 'intro' | 'battle' | 'outro' | 'report' = 'menu'
let paused = false,
  wing: Wing = 'Alpha',
  chosen: Ship | undefined,
  dialog = '',
  controls = neutral()
let intro = 0,
  outro = 0,
  last = 0,
  acc = 0,
  slow = 0,
  elapsed = 0,
  frames = 0,
  loading = false
const keys = new Set<string>(),
  pointers = new Map<number, { x: number; y: number; dragged: boolean }>()
const rotated = () => innerWidth < innerHeight
const playing = () => state === 'battle' && modal.hidden && !rotated()
function clear() {
  keys.clear()
  pointers.clear()
  controls = neutral()
  hud.mouse.x = -1
  document.querySelectorAll('.held').forEach((e) => e.classList.remove('held'))
  el('stick').firstElementChild!.setAttribute('style', '')
}
function quality() {
  if (!v) return
  const gl = v.renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const soft = debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  const high = saved.quality === 'Cinematic' || (saved.quality === 'Auto' && !touch && !soft)
  v.quality(high)
  slow = elapsed = frames = 0
  if (soft && saved.quality === 'Auto') {
    v.ratio = Math.min(0.79, 850 / innerWidth)
    v.resize()
  }
}
function select(w: Wing, s?: Ship) {
  const members = b.members(w)
  if (!members.length) return
  wing = w
  chosen = s ?? members[0]
}
function pause(value: boolean) {
  paused = value
  el('paused').hidden = !value
  const btn = $('[data-action=pause]')
  btn.innerHTML = icon(value ? 'play' : 'pause')
  btn.setAttribute('aria-label', value ? 'Resume battle' : 'Tactical pause')
  clear()
}
function setMode(p?: Ship) {
  clear()
  b.fly(p)
  if (p) {
    select(p.wing!, p)
    pause(false)
    el<HTMLInputElement>('thrust').value = '44'
    hud.notify(
      touch
        ? 'Steer left · Hold Fire when locked'
        : 'Mouse to steer · W/S throttle · Hold click to fire · Tab returns',
      4,
    )
  } else hud.notify('Fleet command restored', 1.6)
}
function focus(s: Ship) {
  if (!s.alive) return
  v.point.copy(s.pos)
  v.distance = clamp(s.radius * 12, 335, 910)
}
function order(target: Ship) {
  if (!target.alive || !playing()) return
  if (target === b.reactor && b.shielded) {
    hud.notify('Destroy both shield generators first')
    return
  }
  if (b.pilot) {
    b.priority = target
    hud.notify('Guidance · ' + target.name)
    return
  }
  b.command(wing, { type: target.enemy ? 'Attack' : 'Defend', target })
  hud.notify(
    wing +
      (target.enemy ? ' attacking ' : ' defending ') +
      (target === b.dread && b.shielded ? 'shield generators' : target.name),
    2,
  )
}
function ready() {
  state = 'battle'
  film.hidden = true
  el('hud').hidden = false
  intro = 0
  acc = 0
  hud.notify(
    touch
      ? 'Select a squadron, then tap an enemy or destination'
      : 'Select a squadron · Right-click to move or attack · F to fly',
    5,
  )
}
async function start() {
  if (loading) return
  loading = true
  launch.disabled = true
  el('error').textContent = ''
  launch.querySelector('span')!.textContent = 'Deploying…'
  closeDialog()
  try {
    if (!v) {
      const { View } = await import('./view.ts')
      const scene = new View(el<HTMLCanvasElement>('space'))
      await scene.load()
      v = scene
      quality()
    }
    b = new Battle()
    select('Alpha')
    v.reset(b)
    pause(false)
    acc = 0
    outro = 0
    intro = 5.4
    state = 'intro'
    b.priority = undefined
    hud.notify('')
    el('hud').hidden = true
    film.hidden = false
    film.querySelector('h2')!.textContent = 'Operation Breakwater'
    el('cinemaText').innerText = 'Protect the carrier. Break the blockade.'
    menu.hidden = true
    game.hidden = false
    document.body.classList.add('playing')
    hud.resize()
    v.resize()
    hud.ctx.clearRect(0, 0, innerWidth, innerHeight)
    last = performance.now()
    v.draw(b, 0, 0, intro)
  } catch (error) {
    console.error(error)
    back()
    el('error').textContent =
      'Could not load the fleet. Check your connection and enable WebGL 2, then retry.'
  } finally {
    launch.disabled = false
    launch.querySelector('span')!.textContent = 'Launch mission'
    loading = false
  }
}
function back() {
  state = 'menu'
  clear()
  closeDialog()
  game.hidden = true
  menu.hidden = false
  document.body.classList.remove('playing')
  audio.update(false, false, 0)
}
const row = (a: string, value: string) => '<div class="row"><span>' + a + '</span><b>' + value + '</b></div>'
const button = (action: string, text: string, primary = false) =>
  '<button data-action="' + action + '" class="' + (primary ? 'primary' : '') + '">' + text + '</button>'
const actions = (...btn: string[]) => '<div class="actions">' + btn.join('') + '</div>'
function closeDialog() {
  modal.hidden = true
  dialog = ''
  clear()
  last = performance.now()
}
function show(kind: string) {
  const previous = dialog
  dialog = kind
  modal.hidden = false
  clear()
  audio.update(false, false, 0)
  el('close').hidden = kind === 'report'
  const inGame = state !== 'menu'
  let html = ''
  if (kind === 'systems') {
    const all = [...b.gens, ...b.systems]
    html =
      '<small>Dreadnought · ' +
      (b.pilot ? 'Mark for flight' : wing + ' attack order') +
      '</small><h2 id="modalName">Target systems</h2><div class="parts">' +
      all
        .map((part) => {
          const status =
            part === b.conduit && !part.alive
              ? 'Standby'
              : !part.alive
                ? 'Down'
                : !b.exposed(part)
                  ? 'Shielded'
                  : Math.ceil((100 * part.hp) / part.max) + '%'
          const detail =
            part.kind === 'generator'
              ? 'Break the hull shield'
              : descriptions[part.name as keyof typeof descriptions]
          return (
            '<button data-target="' +
            part.id +
            '" ' +
            (!b.exposed(part) ? 'disabled' : '') +
            '><b>' +
            part.name +
            '</b><span>' +
            status +
            '</span><em>' +
            detail +
            '</em></button>'
          )
        })
        .join('') +
      '</div>'
  } else if (kind === 'settings') {
    html =
      '<small>Riftwake</small><h2 id="modalName">' +
      (inGame ? 'Mission paused' : 'Settings') +
      '</h2>' +
      '<div class="row">Audio ' +
      button('sound', saved.mute ? 'Muted' : 'Sound on') +
      '</div>' +
      '<label class="row">Volume<input id="volume" type="range" min="0" max="100" value="' +
      saved.volume +
      '"></label>' +
      '<label class="row">Flight sensitivity<input id="sense" type="range" min="0.4" max="1.8" step="0.1" value="' +
      saved.sensitivity +
      '"></label>' +
      '<label class="row">Graphics<select id="quality">' +
      ['Auto', 'Performance', 'Cinematic']
        .map((q) => '<option ' + (saved.quality === q ? 'selected' : '') + '>' + q + '</option>')
        .join('') +
      '</select></label>' +
      (inGame
        ? actions(button('close', 'Resume', true), button('help', 'Controls')) +
          actions(button('restart', 'Restart'), button('quit', 'End mission'))
        : actions(button('close', 'Done', true)))
  } else if (kind === 'help') {
    const nav = touch
      ? [
          'Tap ship or card',
          'Tap space or enemy',
          'Drag / pinch',
          'Pause button',
          'Pilot button',
          'Left stick',
          'Left slider',
          'Fire / Missile',
          'Boost',
          'Fleet',
        ]
      : [
          'Click / 1, 2, 3',
          'Right click',
          'Drag / scroll',
          'Space',
          'F',
          'Mouse or arrows',
          'W / S',
          'Left / right click',
          'Shift',
          'Tab',
        ]
    html =
      '<div class="guide-head"><small>Field manual</small><h2 id="modalName">Controls</h2></div>' +
      '<p>Stop the bombers, then send all three groups forward. Destroy both generators to breach the dreadnought. Use Systems to target weak points. Every 80 seconds the siege cannon fires. Tap Target conduit during the 20-second charge to send your group or mark it for flight.</p>' +
      '<div class="guide"><section><small>Fleet command</small>' +
      ['Select group', 'Move / attack', 'Orbit / zoom', 'Tactical pause', 'Pilot fighter']
        .map((k, i) => row(k, nav[i]))
        .join('') +
      '</section><section><small>Fighter flight</small>' +
      ['Steer', 'Throttle', 'Plasma / missile', 'Boost', 'Return to fleet']
        .map((k, i) => row(k, nav[i + 5]))
        .join('') +
      '</section></div>' +
      '<p>Select a fighter directly to pilot it. Your wing follows its orders while you fly. Follow the amber marker and aim toward an enemy for missile lock.</p>' +
      actions(button(previous === 'settings' ? 'settings' : 'close', 'Got it', true))
  } else if (kind === 'report') {
    const loss = b.ships.filter((s) => !s.alive && !s.enemy).length,
      st = saved.stats
    const reason =
      b.result === 'Victory'
        ? 'Blockade broken. The carrier is safe.'
        : b.carrier.alive
          ? 'All combat ships were lost.'
          : 'The carrier was destroyed.'
    html =
      '<small>Operation Breakwater · Report</small><h2 id="modalName">' +
      b.result +
      '</h2><p>' +
      reason +
      '</p>' +
      row('Mission time', timestamp(b.time)) +
      row('Enemy ships destroyed', String(b.kills - b.gens.filter((s) => !s.alive).length)) +
      row('Siege shots stopped', String(b.interrupts)) +
      row('Allied ships lost', String(loss)) +
      row('Damage dealt', Math.floor(b.damage).toLocaleString()) +
      row('Fastest victory', st.best ? timestamp(st.best) : '—') +
      row('Career wins', st.wins + ' / ' + st.battles) +
      actions(button('launch', 'Replay', true), button('menu', 'Main menu'))
  } else {
    html =
      '<small>Confirm</small><h2 id="modalName">' +
      (kind === 'quit' ? 'End mission?' : 'Restart?') +
      '</h2><p>Current battle progress will be lost.</p>' +
      actions(
        button('settings', 'Cancel'),
        button(kind === 'quit' ? 'menu' : 'launch', kind === 'quit' ? 'End mission' : 'Restart', true),
      )
  }
  el('modalContent').innerHTML = html
  if (kind === 'settings') {
    el<HTMLInputElement>('volume').oninput = (e) => {
      saved.volume = +(e.target as HTMLInputElement).value
      sound()
      store()
    }
    el<HTMLInputElement>('sense').oninput = (e) => {
      saved.sensitivity = +(e.target as HTMLInputElement).value
      store()
    }
    el<HTMLSelectElement>('quality').onchange = (e) => {
      saved.quality = (e.target as HTMLSelectElement).value
      quality()
      store()
    }
  }
  modal.querySelector<HTMLButtonElement>('button:not([hidden])')?.focus({ preventScroll: true })
}
function finish() {
  state = 'outro'
  outro = 0.001
  el('hud').hidden = true
  hud.ctx.clearRect(0, 0, innerWidth, innerHeight)
  clear()
  const st = saved.stats
  st.battles++
  st.damage += Math.floor(b.damage)
  st.lost += b.ships.filter((s) => !s.enemy && !s.alive).length
  if (b.result === 'Victory') {
    st.wins++
    st.best = st.best ? Math.min(st.best, b.time) : b.time
  }
  store()
}
function action(a: string) {
  if (a === 'sound') {
    saved.mute = !saved.mute
    sound()
    store()
    if (dialog === 'settings') $('#modal [data-action=sound]').textContent = saved.mute ? 'Muted' : 'Sound on'
  } else if (a === 'launch') void start()
  else if (a === 'skip' && state === 'intro') ready()
  else if (a === 'menu') back()
  else if (a === 'close' && dialog !== 'report') closeDialog()
  else if (['help', 'settings', 'restart', 'quit'].includes(a)) show(a)
  else if (playing()) {
    if (a === 'systems') show('systems')
    else if (a === 'pause') pause(!paused)
    else if (a === 'fleet') setMode()
    else if (!b.pilot) {
      if (a === 'fly') {
        const s =
          chosen?.alive && chosen.kind === 'fighter'
            ? chosen
            : b.ships.find((s) => s.alive && s.kind === 'fighter')
        if (s) setMode(s)
      }
      if (a === 'engage' || a === 'regroup' || a === 'defend') {
        b.command(
          wing,
          a === 'defend'
            ? { type: 'Defend', target: b.carrier }
            : { type: a === 'engage' ? 'Engage' : 'Regroup' },
        )
        hud.notify(
          wing +
            ' · ' +
            { engage: 'Engage nearby enemies', regroup: 'Regroup at carrier', defend: 'Defend carrier' }[a],
          2,
        )
      }
      if (a === 'home') {
        v.distance = 1040
        v.yaw = 1.01
        v.tilt = 0.98
        v.point.set(0, 0, 62)
      }
      if (a === 'zoomIn' || a === 'zoomOut') {
        if (a === 'zoomIn' && v.distance > 1000 && chosen) v.point.copy(chosen.pos)
        v.distance = clamp(v.distance * (a === 'zoomIn' ? 0.76 : 1.32), 120, 2300)
      }
    }
  }
}
document.addEventListener('click', (e) => {
  const node = (e.target as HTMLElement).closest('button')
  if (!node) return
  audio.unlock()
  sound()
  audio.effect('click')
  if (node.dataset.action) action(node.dataset.action)
  if (node.dataset.wing && playing()) {
    const group = node.dataset.wing as Wing
    select(group)
    hud.notify(group + ' selected · Choose a target or destination', 1.65)
  }
  if (node.dataset.target && dialog === 'systems') closeDialog()
  if (node.dataset.target) order(b.ships[Number(node.dataset.target)])
})
modal.addEventListener('click', (e) => {
  if (e.target === modal && dialog !== 'report') closeDialog()
})
window.addEventListener('keydown', (e) => {
  const k = e.code
  if (!modal.hidden) {
    if (k === 'Escape' && dialog !== 'report') closeDialog()
    return
  }
  if (state === 'intro' && ['Space', 'Escape', 'Enter'].includes(k)) {
    e.preventDefault()
    ready()
    return
  }
  if (!playing()) return
  if (k === 'Tab' || k === 'Space' || k.startsWith('Arrow')) e.preventDefault()
  if (e.repeat) return
  keys.add(k)
  if (k === 'Escape') show('settings')
  if (k === 'Space') action('pause')
  if (b.pilot) {
    if (k === 'Tab' || k === 'KeyF') setMode()
  } else {
    if (k === 'KeyF') action('fly')
    if (['Digit1', 'Digit2', 'Digit3'].includes(k)) select(groups[Number(k.slice(-1)) - 1])
  }
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('resize', () => {
  hud.resize()
  v?.resize()
  clear()
})
window.addEventListener('blur', () => {
  clear()
  if (state === 'battle' && modal.hidden && !paused) pause(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clear()
    audio.update(false, false, 0)
    if (playing()) pause(true)
  }
})
game.addEventListener('contextmenu', (e) => e.preventDefault())
overlay.addEventListener(
  'wheel',
  (e) => {
    if (!playing() || b.pilot) return
    e.preventDefault()
    const dest = v.ground(e.clientX, e.clientY)
    if (dest && e.deltaY < 0) v.point.lerp(dest, 0.22)
    v.distance = clamp(v.distance * Math.exp(clamp(e.deltaY, -200, 200) * 0.0015), 120, 2300)
  },
  { passive: false },
)
overlay.addEventListener('pointerdown', (e) => {
  if (!playing()) return
  overlay.setPointerCapture(e.pointerId)
  if (b.pilot) {
    if (e.button === 0) controls.fire = true
    if (e.button === 2) controls.missile = true
    return
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, dragged: false })
})
overlay.addEventListener('pointermove', (e) => {
  if (!playing()) return
  const { clientX: x, clientY: y } = e
  if (e.pointerType === 'mouse') {
    hud.mouse = { x, y }
    if (b.pilot) {
      controls.fire = !!(e.buttons & 1)
      controls.missile = !!(e.buttons & 2)
    }
  }
  const p = pointers.get(e.pointerId)
  if (!p || b.pilot) return
  const dx = x - p.x,
    dy = y - p.y
  if (pointers.size > 1) {
    const r = [...pointers.values()].find((r) => r !== p)!
    v.distance = clamp(
      (v.distance * Math.hypot(r.x - p.x, r.y - p.y)) / Math.max(2, Math.hypot(r.x - x, r.y - y)),
      120,
      2300,
    )
    p.dragged = r.dragged = true
  } else if (p.dragged || Math.hypot(dx, dy) > 5) {
    p.dragged = true
    v.yaw -= dx * 0.006
    v.tilt = clamp(v.tilt + dy * 0.005, 0.22, 1.5)
  }
  if (p.dragged) {
    p.x = x
    p.y = y
  }
})
overlay.addEventListener('pointercancel', clear)
overlay.addEventListener('mousedown', (e) => {
  if (b.pilot) {
    controls.fire = !!(e.buttons & 1)
    controls.missile = !!(e.buttons & 2)
  }
})
overlay.addEventListener('mouseup', (e) => {
  if (b.pilot) {
    controls.fire = !!(e.buttons & 1)
    controls.missile = !!(e.buttons & 2)
  }
})
let previousTap = 0,
  previousShip: Ship | undefined
overlay.addEventListener('pointerup', (e) => {
  if (b.pilot) {
    controls.fire = controls.missile = false
    return
  }
  const p = pointers.get(e.pointerId)
  pointers.delete(e.pointerId)
  if (!playing() || !p || p.dragged) return
  const s = hud.pick(e.clientX, e.clientY),
    now = performance.now()
  if (s) {
    if (s === previousShip && now - previousTap < 340) {
      focus(s)
      previousTap = 0
      return
    }
    previousShip = s
    previousTap = now
    if (s.wing && e.button !== 2) {
      select(s.wing, s)
      hud.notify(s.name + ' · ' + (s.kind === 'fighter' ? 'Ready to pilot' : 'Frigates selected'), 1.7)
    } else if (s.wing !== wing) order(s)
  } else {
    const point = v.ground(e.clientX, e.clientY)
    if (point) {
      b.command(wing, { type: 'Move', point })
      hud.notify(wing + ' · Moving to waypoint', 1.5)
    }
  }
})
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-hold]')) {
  const key = btn.dataset.hold as 'boost' | 'missile' | 'fire'
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId)
    controls[key] = true
    btn.classList.add('held')
  }
  btn.onlostpointercapture =
    btn.onpointercancel =
    btn.onpointerup =
      () => {
        controls[key] = false
        btn.classList.remove('held')
      }
}
const stick = el('stick')
function moveStick(e: PointerEvent) {
  if (!stick.hasPointerCapture(e.pointerId)) return
  const rect = stick.getBoundingClientRect(),
    r = rect.width / 2
  const x = e.clientX - rect.left - r,
    y = e.clientY - rect.top - r,
    m = Math.max(r * 0.81, Math.hypot(x, y))
  controls.x = clamp((x / m) * saved.sensitivity, -1, 1)
  controls.y = clamp((-y / m) * saved.sensitivity, -1, 1)
  stick.firstElementChild!.setAttribute(
    'style',
    'transform:translate(' + (x / m) * r * 0.64 + 'px,' + (y / m) * r * 0.64 + 'px)',
  )
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  moveStick(e)
}
stick.onpointermove = moveStick
stick.onlostpointercapture = () => {
  controls.x = controls.y = 0
  stick.firstElementChild!.setAttribute('style', '')
}
el<HTMLInputElement>('thrust').oninput = (e) => (b.throttle = +(e.target as HTMLInputElement).value)
function readFlight() {
  if (touch) return
  const axis = (x: number) => Math.sign(x) * clamp((Math.abs(x) - 0.075) * 1.35 * saved.sensitivity, 0, 1)
  const hasMouse = hud.mouse.x >= 0
  controls.x =
    Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')) ||
    (hasMouse ? axis((hud.mouse.x * 2) / innerWidth - 1) : 0)
  controls.y =
    Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown')) ||
    (hasMouse ? axis(1 - (hud.mouse.y * 2) / innerHeight) : 0)
  controls.boost = keys.has('ShiftLeft') || keys.has('ShiftRight')
  controls.throttle = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
}
function frame(now: number) {
  requestAnimationFrame(frame)
  const dt = clamp((now - last) / 1000, 0, 0.45)
  last = now
  if (!v || state === 'menu' || state === 'report' || !modal.hidden || rotated()) {
    if (v && rotated() && state !== 'menu') audio.update(false, false, 0)
    return
  }
  const sim = paused ? 0 : dt
  if (state === 'intro') {
    intro -= dt
    if (intro < 2.6)
      el('cinemaText').innerText = 'Take out both shield generators, then destroy the dreadnought.'
    if (intro <= 0) ready()
  } else if (state === 'battle') {
    const piloting = !!b.pilot
    if (piloting) readFlight()
    acc += sim
    while (acc >= STEP && !b.result) {
      b.step(controls)
      acc -= STEP
    }
    if (piloting && !b.pilot) clear()
    for (const event of b.events) {
      if (event.text) hud.notify(event.text)
      audio.effect(event.type, event.ship === b.pilot)
      v.effect(event, b)
    }
    b.events.length = 0
    if (b.result) finish()
    else if (!chosen?.alive) select(b.members(wing).length ? wing : groups.find((g) => b.members(g).length)!)
  } else if (state === 'outro') {
    outro += dt
    if (outro >= 3.4) {
      state = 'report'
      show('report')
      return
    }
  }
  v.draw(b, dt, sim, intro, outro, state === 'battle' ? STEP - acc : 0)
  if (state === 'battle') hud.draw(b, v, wing, chosen)
  audio.update(!paused, !b.shielded || !!b.pilot, b.pilot?.vel.length() || 0)
  if (saved.quality === 'Auto' && state === 'battle' && !paused) {
    frames++
    elapsed += dt
    if (elapsed >= 2) {
      const rate = frames / elapsed
      slow = rate < (touch ? 27 : 43) ? slow + 1 : 0
      if (slow >= 2) {
        if (v.high) v.quality(false)
        else if (v.ratio > 0.59) {
          v.ratio = Math.max(0.58, v.ratio * 0.8)
          v.resize()
        }
        slow = 0
      }
      elapsed = frames = 0
    }
  }
}
requestAnimationFrame(frame)
