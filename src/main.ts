import { chaiBrief, chaiHelp } from './chai.ts'
import { album, dispatch } from './stickers.ts'
import { chart } from './chart.ts'
import {
  transmission,
  bitCount,
  chapters,
  num,
  freshProgress,
  kits,
  record,
  restoreProgress,
  type Chapter,
  type Difficulty,
  type Kit,
} from './story.ts'
import { opening, endings, type Outcome } from './fall.ts'
import { steering } from './controls.ts'
import { descriptions, Battle, Ship, STEP, groups, neutral, clamp, type Wing } from './battle.ts'
import { HUD, el, icon, timestamp } from './hud.ts'
import { AudioBus } from './audio.ts'
import type { View } from './view.ts'

let touch =
  matchMedia('(pointer:coarse)').matches ||
  (navigator.maxTouchPoints > 0 && !matchMedia('(pointer:fine)').matches)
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
  progress: freshProgress(),
  stickers: 0,
  difficulty: 'Standard' as Difficulty,
  kit: 'Vanguard' as Kit,
  inverted: false,
  mouseSteer: true,
  follow: false,
  leftHand: false,
  volume: 56,
  mute: false,
  quality: 'Auto',
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  paint: '#ff642c',
  sensitivity: 1,
  autoFire: false,
  outcome: undefined as Outcome | undefined,
  stats: { best: 0, wins: 0, battles: 0, damage: 0, lost: 0 } as Stats,
}
try {
  Object.assign(saved, JSON.parse(localStorage.getItem('riftwake-v1') || '{}'))
} catch {}
saved.stickers = Number(saved.stickers) & 15
saved.progress = restoreProgress(saved.progress, saved.outcome)
if (!Object.hasOwn(kits, saved.kit) || (!saved.progress.medals && saved.kit === 'Echo'))
  saved.kit = 'Vanguard'
if (!['Story', 'Standard', 'Ace'].includes(saved.difficulty)) saved.difficulty = 'Standard'
document.body.classList.toggle('lefty', saved.leftHand)
function store() {
  try {
    localStorage.setItem('riftwake-v1', JSON.stringify(saved))
  } catch {}
}
let meme = false,
  story = true,
  chapter: Chapter = saved.progress.next,
  preview: Chapter = chapter
function chooseStory(useStory: boolean, useMeme = false) {
  story = useStory
  meme = useMeme
  menu.classList.toggle('meme', meme)
  el('album').hidden = !meme
  el('album').textContent = 'Stickers ' + bitCount(saved.stickers) + '/4'
  for (const button of document.querySelectorAll('#missions button'))
    button.setAttribute(
      'aria-pressed',
      String(button.getAttribute('data-action') === (story ? 'story' : meme ? 'meme' : 'battle')),
    )
  const mission = chapters[chapter - 1]
  el('chapter').textContent = story ? 'Chapter ' + num(chapter) + ' / 04' : meme ? 'PM parody' : 'Skirmish'
  el('duration').textContent = story ? mission.duration : meme ? '1–2 min' : '5–8 min'
  const [first, last] = mission.name.split(' ')
  $('#brief h1').innerHTML = story
    ? first + ' <strong>' + last + '</strong>'
    : meme
      ? 'Chai <strong>Crisis</strong>'
      : 'Operation<br><strong>Breakwater</strong>'
  $('#brief p').textContent = story
    ? mission.brief
    : meme
      ? chaiBrief
      : 'Break the enemy blockade and destroy the dreadnought. Keep your carrier alive.'
  $('.place div').innerHTML = story
    ? '<small>' + mission.year + '</small>' + mission.zone
    : meme
      ? '<small>Moon canteen</small>Chai One'
      : '<small>Sector 07</small>Vesper Reach'
  el('chartLink').hidden = !story
  const support =
    story && chapter > 1
      ? Number(saved.progress.outcome === 'rescued') +
        Number(chapter === 3 && saved.progress.route === 'open')
      : 0
  $('#manifest .ships span:nth-child(2) b').textContent = String(2 + support)
  el('record').textContent = saved.kit + '   /   ' + saved.difficulty + '   ·   Change loadout  ›'
  launch.querySelector('span')!.textContent = story
    ? saved.progress.completed & (1 << (chapter - 1))
      ? 'Replay chapter'
      : chapter === 1
        ? 'Start chapter'
        : 'Continue'
    : meme
      ? 'Play parody'
      : 'Launch mission'
}
const memeLink = location.hash === '#meme-ops'
chooseStory(!memeLink, memeLink)
function sound() {
  audio.volume(saved.mute ? 0 : saved.volume / 100)
  const btn = $('[data-action=sound]')
  btn.innerHTML = icon(saved.mute ? 'mute' : 'sound')
  btn.setAttribute('aria-pressed', String(!saved.mute))
}
sound()
const waves = document.querySelector('.waves')!
for (let i = 0; i < 73; i++) {
  const bar = document.createElement('i')
  bar.style.setProperty('--h', 4 + ((i * 17) % 27) + Math.floor(19 * (1 - Math.abs(i - 36) / 36)) + 'px')
  bar.style.setProperty('--d', -((i * 13) % 40) / 10 + 's')
  waves.appendChild(bar)
}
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
  state: 'hangar' | 'menu' | 'intro' | 'battle' | 'outro' | 'report' = 'menu'
let allWings = false
function toggleAll(value: boolean) {
  allWings = hud.all = value
  el('allWings').setAttribute('aria-pressed', String(value))
}
function command(order: Parameters<Battle['command']>[1]) {
  for (const w of allWings ? groups : [wing]) b.command(w, order)
}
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
let joystick = { x: 0, y: 0 },
  stickPointer: number | undefined
const held = new Set<string>()
let queuedFire = false,
  queuedMissile = false
const keys = new Set<string>(),
  pointers = new Map<number, { x: number; y: number; dragged: boolean }>()
const rotated = () => innerWidth < innerHeight
const playing = () => state === 'battle' && modal.hidden && !rotated()
function clear() {
  keys.clear()
  held.clear()
  joystick = { x: 0, y: 0 }
  stickPointer = undefined
  queuedFire = queuedMissile = false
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
  v.motion = saved.motion
  v.quality(high, high || (!soft && saved.quality === 'Auto'))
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
  if ((b.fall?.phase === 'rally' || b.arc?.flying) && !p) {
    hud.notify(
      b.chai
        ? 'Finish the chai delivery to return to Fleet'
        : b.arc
          ? 'Finish the relay run to unlock Fleet'
          : 'Reach Ark Royal to unlock Fleet',
    )
    return
  }
  clear()
  toggleAll(false)
  b.fly(p)
  if (p) {
    el('fireLabel').textContent = saved.autoFire ? 'Auto' : 'Fire'
    select(p.wing!, p)
    pause(false)
    el<HTMLInputElement>('thrust').value = '44'
    hud.notify(
      touch
        ? 'Tap an enemy to track · Steer to disengage'
        : 'Mouse or arrows to steer · T to track · Tab returns',
      4,
    )
  } else hud.notify('Fleet command restored', 1.6)
}
function focus(s: Ship) {
  if (!s.alive) return
  v.followMission = false
  v.point.copy(s.pos)
  v.distance = clamp(s.radius * 12, 335, 910)
}
function order(target: Ship) {
  if (!target.alive || !playing()) return
  if (target === b.dread && b.arc?.phase === 'destroy') target = b.reactor
  if (target === b.reactor && b.shielded) {
    hud.notify('Destroy both shield generators first')
    return
  }
  if (b.pilot) {
    if (target === b.dread && b.shielded) target = b.gens.find((g) => g.alive)!
    b.track(target)
    if (!b.tracking || b.priority !== target) return
    hud.mouse.x = -1
    hud.notify('Tracking · ' + target.name, 1.3)
    return
  }
  command({ type: target.enemy ? 'Attack' : 'Defend', target })
  hud.notify(
    (allWings ? 'All wings' : wing) +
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
  audio.stopOpening()
  if (b.arc) {
    b.arc.launch()
    el('fireLabel').textContent = saved.autoFire ? 'Auto' : 'Fire'
    el<HTMLInputElement>('thrust').value = String(b.throttle)
    return
  }
  if (b.fall) {
    b.fall.launch()
    el('fireLabel').textContent = saved.autoFire ? 'Auto' : 'Fire'
    el<HTMLInputElement>('thrust').value = '44'
    return
  }
  hud.notify(
    touch
      ? 'Select a squadron, then tap an enemy or destination'
      : 'Select a squadron · Right-click to move or attack · F to fly',
    5,
  )
}
async function loadFleet() {
  if (!v) {
    const { View } = await import('./view.ts')
    const scene = new View(el<HTMLCanvasElement>('space'))
    await scene.load()
    v = scene
    v.paintFleet(saved.paint)
    quality()
  }
}
function choosePaint(color: string) {
  saved.paint = color
  v.paintFleet(color)
  for (const button of document.querySelectorAll<HTMLButtonElement>('#paints button')) {
    const active = button.dataset.paint === color
    button.setAttribute('aria-pressed', String(active))
    if (active) el('paintLabel').textContent = 'Fleet paint  /  ' + button.getAttribute('aria-label')
  }
}
function inspect(pilot: boolean) {
  v.hangar!.focus(pilot)
  $('#hangar h2').textContent = pilot ? 'Flight suit' : 'Kestrel'
  $('[data-action=inspect]').textContent = pilot ? 'Inspect ship' : 'Inspect pilot'
}
async function hangar() {
  if (loading || state !== 'menu') return
  loading = true
  const link = el<HTMLButtonElement>('hangarLink')
  link.disabled = true
  link.querySelector('span')!.textContent = 'Loading…'
  el('error').textContent = ''
  try {
    await loadFleet()
    const deck = await v.loadHangar()
    closeDialog()
    choosePaint(saved.paint)
    inspect(false)
    clear()
    state = 'hangar'
    menu.hidden = true
    game.hidden = false
    film.hidden = el('hud').hidden = true
    document.body.classList.add('playing')
    el('hangar').hidden = false
    hud.resize()
    v.resize()
    hud.ctx.clearRect(0, 0, innerWidth, innerHeight)
    last = performance.now()
    deck.draw(v.renderer, 0)
  } catch (error) {
    console.error(error)
    back()
    el('error').textContent = 'The hangar could not load. Check WebGL 2 and your connection.'
  } finally {
    link.disabled = false
    link.querySelector('span')!.textContent = 'Hangar'
    loading = false
  }
}
async function start() {
  if (loading) return
  loading = true
  if (story && chapter === 1) audio.prepareOpening()
  launch.disabled = true
  el('error').textContent = ''
  launch.querySelector('span')!.textContent = 'Deploying…'
  closeDialog()
  try {
    await loadFleet()
    el('hangar').hidden = true
    b = new Battle({
      chapter: story ? chapter : 0,
      meme,
      kit: saved.kit,
      difficulty: saved.difficulty,
      progress: { ...saved.progress },
    })
    lastRadio = ''
    toggleAll(false)
    select('Alpha')
    v.reset(b)
    pause(false)
    acc = 0
    outro = 0
    intro = b.arc ? 10.5 : story ? 17 : 5.4
    if (b.fall) audio.syncOpening(0, false)
    state = 'intro'
    b.priority = undefined
    hud.notify('')
    el('hud').hidden = true
    film.hidden = false
    film.classList.toggle('story', story || meme)
    film.querySelector('small')!.textContent = story
      ? chapters[chapter - 1].zone + '  /  ' + chapters[chapter - 1].year
      : meme
        ? 'Meme Ops  /  PM parody'
        : 'Vesper Reach  /  Sector 07'
    film.querySelector('h2')!.textContent = story
      ? chapters[chapter - 1].name
      : meme
        ? 'Chai Crisis'
        : 'Operation Breakwater'
    film.querySelector('button')!.hidden = false
    el('jumpFlash').hidden = true
    film.style.setProperty('--fade', '0')
    el('cinemaText').innerText = b.arc
      ? b.arc.intro[0]
      : story
        ? opening[0][2]
        : 'Protect the carrier. Break the blockade.'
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
    chooseStory(story, meme)
    loading = false
  }
}
function back() {
  if (state === 'report' && story && b.result === 'Victory') chapter = saved.progress.next
  state = 'menu'
  audio.stopOpening()
  chooseStory(story, meme)
  clear()
  closeDialog()
  el('hangar').hidden = true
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
  el('close').hidden = kind === 'report' || kind === 'choice'
  const inGame = state !== 'menu'
  let html = ''
  if (kind === 'chart') {
    html = chart(saved.progress, preview, saved.difficulty, saved.kit)
  } else if (kind === 'album') {
    html = album(saved.stickers)
  } else if ((kind === 'choice' || kind === 'report') && b.chai) {
    if (kind === 'choice') {
      saved.stickers |= b.chai.stickers
      store()
    }
    html = dispatch(b.chai, kind === 'report', saved.stickers)
  } else if (kind === 'choice' && b.arc) {
    const c = b.arc.choice
    html =
      '<small>' +
      chapters[chapter - 1].name +
      ' / Decision</small><h2 id="modalName">' +
      c.title +
      '</h2><p>' +
      c.text +
      '</p><div class="choice">' +
      c.options
        .map(([name, desc], i) => {
          const disabled = i === 0 && chapter === 4 && !b.ships.some((s) => s.alive && s.kind === 'fighter')
          return (
            '<button data-action="' +
            (i ? 'second' : 'first') +
            '" ' +
            (disabled ? 'disabled' : '') +
            '><strong>' +
            name +
            '</strong><span>' +
            (disabled ? 'Requires a surviving fighter.' : desc) +
            '</span></button>'
          )
        })
        .join('') +
      '</div>'
  } else if (kind === 'choice') {
    html =
      '<small>Distress call  /  Valkyrie</small><h2 id="modalName">One ship short</h2><p>“Our jump drive is gone, Admiral. Take the civilians. We’ll hold the line.”</p><p>Captain Ilyan has 312 crew aboard. Holding the gate exposes Ark Royal to the next wave.</p><div class="choice">' +
      '<button data-action="rescue"><strong>Rescue Valkyrie</strong><span>Destroy three torpedo boats in 42 seconds. Miss the window and the whole convoy is lost.</span></button>' +
      '<button data-action="escape"><strong>Jump now</strong><span>Get 87,000 civilians clear. Leave Valkyrie behind.</span></button></div>'
  } else if (kind === 'systems') {
    const all = [...b.gens, ...b.systems]
    html =
      '<small>Dreadnought · ' +
      (b.pilot ? 'Mark for flight' : (allWings ? 'All wings' : wing) + ' attack order') +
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
              : part === b.reactor && b.arc
                ? 'Destroy the Warden'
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
      '<label class="row">Auto-fire plasma<select id="autoFire"><option value="no">Off</option><option value="yes" ' +
      (saved.autoFire ? 'selected' : '') +
      '>On lock</option></select></label>' +
      (
        [
          ['follow', 'Auto-track next target'],
          ['inverted', 'Invert vertical steering'],
          ['leftHand', 'Left-handed touch layout'],
          ['mouseSteer', 'Mouse steering'],
        ] as const
      )
        .map(
          ([id, name]) =>
            '<label class="row">' +
            name +
            '<select id="' +
            id +
            '"><option value="no">Off</option><option value="yes" ' +
            (saved[id] ? 'selected' : '') +
            '>On</option></select></label>',
        )
        .join('') +
      '<label class="row">Graphics<select id="quality">' +
      ['Auto', 'Performance', 'Cinematic']
        .map((q) => '<option ' + (saved.quality === q ? 'selected' : '') + '>' + q + '</option>')
        .join('') +
      '</select></label>' +
      '<label class="row">Motion blur<select id="motion"><option value="no">Off</option><option value="yes" ' +
      (saved.motion ? 'selected' : '') +
      '>When supported</option></select></label>' +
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
          saved.leftHand ? 'Right stick' : 'Left stick',
          saved.leftHand ? 'Right slider' : 'Left slider',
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
          'Mouse / arrows / A D',
          'W / S',
          'LMB / RMB or J / E',
          'Shift',
          'Tab',
        ]
    html =
      '<div class="guide-head"><small>Field manual</small><h2 id="modalName">Controls</h2></div>' +
      (meme
        ? '<p>' + chaiHelp + '</p>'
        : story && chapter !== 1
          ? '<p>' +
            chapters[chapter - 1].brief +
            ' ' +
            (chapter === 2
              ? 'Tap each relay or press T. Break tracking to fly manually. Boost on the straights.'
              : chapter === 3
                ? 'Tap a ward to assign an escort. Patch repairs and overcharges both ships once.'
                : 'Target the conduit during a siege charge. Save a fighter for the uplinks.') +
            '</p>'
          : story
            ? '<p>Tap Ark Royal or press T to fly home with the codes. After rendezvous, track each jammer and fire, or return to Fleet and order your squadrons to attack. If you attempt a rescue, use EMP (X) once to disable enemy weapons for nine seconds.</p>'
            : '<p>Stop the bombers, then send all three groups forward. Destroy both generators to breach the dreadnought. Use Systems to target weak points. Every 80 seconds the siege cannon fires. Tap Target conduit during the 20-second charge to send your group or track it in flight.</p>') +
      '<div class="guide"><section><small>Fleet command</small>' +
      ['Select group', 'Move / attack', 'Orbit / zoom', 'Tactical pause', 'Pilot fighter']
        .map((k, i) => row(k, nav[i]))
        .join('') +
      '</section><section><small>Fighter flight</small>' +
      ['Steer', 'Throttle', 'Plasma / missile', 'Boost', 'Return to fleet']
        .map((k, i) => row(k, nav[i + 5]))
        .join('') +
      '</section></div>' +
      '<p>' +
      (touch
        ? 'Tap an enemy to track it. Move the stick to disengage. Drag two fingers to pan in command. Double-tap a squadron card to focus.'
        : 'T toggles tracking. Arrows override tracking. Shift-drag to pan. Press a squadron number twice to focus. E engages, D defends, G regroups and C resets the fleet view. X opens Systems.') +
      (touch
        ? ' Next cycles targets. Dodge breaks incoming missile locks. All wings sends an order to every group.'
        : ' Q cycles targets. R dodges toward your turn. B toggles brakes. 4 selects all wings.') +
      ' Settings include auto-fire and auto-tracking.</p>' +
      actions(button(previous === 'settings' ? 'settings' : 'close', 'Got it', true))
  } else if (kind === 'report' && b.arc) {
    const m = b.arc,
      won = b.result === 'Victory',
      mission = chapters[chapter - 1]
    html =
      '<small>Chapter ' +
      num(chapter) +
      '  /  ' +
      mission.name +
      '</small><h2 id="modalName">' +
      (won
        ? chapter === 4
          ? m.ending === 'home'
            ? 'A new dawn'
            : 'Far from home'
          : 'Signal clear'
        : 'Signal lost') +
      '</h2><p>' +
      (won ? m.endingText : m.reason) +
      '</p>' +
      (won
        ? (chapter === 2
            ? row('Relay time', timestamp(m.raceTime))
            : chapter === 3
              ? row('Hospital ships saved', m.saved + ' / 2')
              : row('Siege shots stopped', String(b.interrupts))) +
          row('✦ ' + mission.badge, m.medal ? 'Medal earned' : mission.medal)
        : '') +
      (won && chapter === 4
        ? row('Endings discovered', bitCount(saved.progress.endings) + ' / 2')
        : row('Flight time', timestamp(b.time))) +
      actions(
        won && chapter < 4
          ? button('next', 'Next chapter', true)
          : button('launch', won ? 'Replay' : 'Retry', true),
        button('menu', 'Main menu'),
      )
  } else if (kind === 'report' && b.fall) {
    const f = b.fall,
      win = b.result === 'Victory' && f.outcome
    html =
      '<small>Chapter 01  /  The Fall</small><h2 id="modalName">' +
      (win ? 'Jump complete' : 'Signal lost') +
      '</h2><p>' +
      (win ? endings[f.outcome!] : f.reason) +
      '</p>' +
      (win
        ? row('Civilians evacuated', '87,000') +
          row('Valkyrie crew saved', f.outcome === 'rescued' ? '312' : '0')
        : '') +
      row('Time in orbit', timestamp(b.time)) +
      (win ? row('Transmission origin', 'Earth · 2201') : '') +
      actions(
        button(win ? 'next' : 'launch', win ? 'Next chapter' : 'Try again', true),
        button('menu', 'Main menu'),
      )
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
  if (kind === 'report' && echoUnlocked)
    html = html.replace(
      '<div class="actions">',
      '<div class="earned">✦ Echo fighter unlocked · Select in Chapters</div><div class="actions">',
    )
  el('modalContent').innerHTML = html
  modal.querySelector('section')!.scrollTop = 0
  if (kind === 'chart') {
    if (!story) {
      modal.querySelector('.chart')!.classList.add('skirmish')
      modal.querySelector('.chart .primary')!.textContent = meme ? 'Play Chai Crisis' : 'Launch Breakwater'
      modal.querySelector('.briefing p')!.textContent = meme
        ? chaiBrief
        : 'Destroy the dreadnought. Keep Ark Royal safe.'
      modal.querySelector('.mapart strong')!.textContent = meme ? 'Moon canteen' : 'Vesper Reach'
      modal.querySelector('.mapart small')!.textContent = meme ? 'Meme Ops' : 'Breakwater'
    }
    el<HTMLSelectElement>('level').onchange = (e) => {
      saved.difficulty = (e.target as HTMLSelectElement).value as Difficulty
      store()
      chooseStory(story, meme)
    }
    el<HTMLSelectElement>('kit').onchange = (e) => {
      saved.kit = (e.target as HTMLSelectElement).value as Kit
      el('kitInfo').textContent = kits[saved.kit]
      store()
      chooseStory(story, meme)
    }
  }
  if (kind === 'settings') {
    for (const id of ['follow', 'inverted', 'leftHand', 'mouseSteer'] as const) {
      el<HTMLSelectElement>(id).onchange = (e) => {
        saved[id] = (e.target as HTMLSelectElement).value === 'yes'
        document.body.classList.toggle('lefty', saved.leftHand)
        store()
      }
    }
    el<HTMLInputElement>('volume').oninput = (e) => {
      saved.volume = +(e.target as HTMLInputElement).value
      sound()
      store()
    }
    el<HTMLInputElement>('sense').oninput = (e) => {
      saved.sensitivity = +(e.target as HTMLInputElement).value
      store()
    }
    el<HTMLSelectElement>('autoFire').onchange = (e) => {
      saved.autoFire = (e.target as HTMLSelectElement).value === 'yes'
      el('fireLabel').textContent = saved.autoFire ? 'Auto' : 'Fire'
      store()
    }
    el<HTMLSelectElement>('motion').onchange = (e) => {
      saved.motion = (e.target as HTMLSelectElement).value === 'yes'
      if (v) v.motion = saved.motion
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
  echoUnlocked = false
  state = 'outro'
  outro = 0.001
  el('hud').hidden = true
  hud.ctx.clearRect(0, 0, innerWidth, innerHeight)
  clear()
  if (b.chai) {
    saved.stickers |= b.chai.stickers
    store()
    audio.effect(b.result === 'Victory' ? 'shaadi' : 'oops')
    return
  }
  if (b.arc) {
    if (b.result === 'Victory') {
      const p = saved.progress
      if (chapter === 2) p.route = b.arc.route
      if (chapter === 3) p.escorts = b.arc.saved
      if (chapter === 4) {
        p.ending = b.arc.ending
        el('jumpFlash').hidden = false
      }
      echoUnlocked = !p.medals && b.arc.medal
      record(p, chapter, b.arc.medal)
      store()
      audio.effect('jump')
    }
    return
  }
  if (b.fall) {
    if (b.result === 'Victory') {
      saved.progress.outcome = b.fall.outcome
      echoUnlocked = !saved.progress.medals && b.fall.outcome === 'rescued'
      record(saved.progress, 1, b.fall.outcome === 'rescued')
      saved.outcome = b.fall.outcome
      store()
      audio.effect('jump')
      el('jumpFlash').hidden = false
    }
    return
  }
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
  if (a === 'chart' && state === 'menu' && !loading) {
    preview = chapter
    show('chart')
    return
  }
  if (a === 'deploy' && dialog === 'chart') {
    chapter = preview
    chooseStory(story, meme)
    void start()
    return
  }
  if (a === 'next' && dialog === 'report') {
    chapter = saved.progress.next
    chooseStory(true)
    void start()
    return
  }
  if (a === 'hangar') {
    void hangar()
    return
  }
  if (state === 'hangar' && a === 'inspect') {
    inspect(!v.hangar!.inspecting)
    return
  }
  if (a === 'report' && state === 'outro') {
    endTransmission()
    return
  }
  if (a === 'album' && state === 'menu' && meme && !loading) {
    show('album')
    return
  }
  if ((a === 'story' || a === 'battle' || a === 'meme') && state === 'menu' && !loading) {
    chooseStory(a === 'story', a === 'meme')
    return
  }
  if (dialog === 'choice') {
    if (b.arc && (a === 'first' || a === 'second')) {
      b.arc.decide(a === 'first')
      if (!b.choosing) {
        closeDialog()
        if (b.pilot) {
          toggleAll(false)
          select(b.pilot.wing!, b.pilot)
        }
        acc = 0
      }
      return
    }
    if (a === 'rescue' || a === 'escape') {
      b.fall!.decide(a === 'rescue')
      closeDialog()
      acc = 0
    }
    return
  }
  if (a === 'sound') {
    saved.mute = !saved.mute
    sound()
    store()
    if (dialog === 'settings') $('#modal [data-action=sound]').textContent = saved.mute ? 'Muted' : 'Sound on'
  } else if (a === 'launch') void start()
  else if (a === 'skip' && state === 'intro') ready()
  else if (a === 'menu') back()
  else if (a === 'close' && dialog !== 'report' && dialog !== 'choice') closeDialog()
  else if (['help', 'settings', 'restart', 'quit'].includes(a)) show(a)
  else if (playing()) {
    if (a === 'all' && !b.pilot) {
      toggleAll(!allWings)
      hud.notify(allWings ? 'All wings · Choose an order' : wing + ' selected', 1.6)
      return
    }
    if (a === 'cycle' && b.pilot) {
      b.cycle()
      hud.mouse.x = -1
      return
    }
    if (a === 'dodge' && b.pilot && !paused) {
      b.dodge(controls.x)
      return
    }
    if ((a === 'systems' || a === 'emp') && b.arc && !b.canSiege) {
      if (!paused) b.arc.repair()
      return
    }
    if ((a === 'systems' || a === 'emp') && b.fall) {
      if (!paused) b.fall.emp()
      return
    }
    if (a === 'track' && b.pilot) {
      if (b.tracking) b.stopTracking()
      else b.track()
      hud.mouse.x = -1
    } else if (a === 'systems') show('systems')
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
        command(
          a === 'defend'
            ? { type: 'Defend', target: b.carrier }
            : { type: a === 'engage' ? 'Engage' : 'Regroup' },
        )
        hud.notify(
          (allWings ? 'All wings' : wing) +
            ' · ' +
            { engage: 'Engage nearby enemies', regroup: 'Regroup at carrier', defend: 'Defend carrier' }[a],
          2,
        )
      }
      if (a === 'home') {
        v.center(b)
      }
      if (a === 'zoomIn' || a === 'zoomOut') {
        if (a === 'zoomIn' && v.distance > 1000 && chosen) v.point.copy(chosen.pos)
        v.distance = clamp(v.distance * (a === 'zoomIn' ? 0.76 : 1.32), 120, 2300)
      }
    }
  }
}
let lastWing: Wing | undefined,
  lastSelect = 0
function chooseWing(group: Wing) {
  toggleAll(false)
  const now = performance.now()
  if (!b.members(group).length) return
  const center = group === lastWing && now - lastSelect < 410
  select(group)
  if (center && chosen) focus(chosen)
  lastWing = group
  lastSelect = center ? 0 : now
  hud.notify(group + (center ? ' · Camera centered' : ' selected · Choose a target or destination'), 1.3)
}
document.addEventListener('click', (e) => {
  const node = (e.target as HTMLElement).closest('button')
  if (!node) return
  audio.unlock()
  sound()
  audio.effect('click')
  if (node.dataset.chapter && dialog === 'chart') {
    chapter = preview = Number(node.dataset.chapter) as Chapter
    chooseStory(true)
    show('chart')
    return
  }
  if (node.dataset.action) action(node.dataset.action)
  if (state === 'hangar' && node.dataset.paint) {
    choosePaint(node.dataset.paint)
    store()
  }
  if (node.dataset.wing && playing()) {
    const group = node.dataset.wing as Wing
    chooseWing(group)
  }
  if (node.dataset.target && dialog === 'systems') closeDialog()
  if (node.dataset.target) order(b.ships[Number(node.dataset.target)])
})
modal.addEventListener('click', (e) => {
  if (e.target === modal && dialog !== 'report' && dialog !== 'choice') closeDialog()
})
window.addEventListener('keydown', (e) => {
  const k = e.code
  if (state === 'hangar' && k === 'Escape') {
    back()
    return
  }
  if (!modal.hidden) {
    if (k === 'Escape' && dialog !== 'report' && dialog !== 'choice') closeDialog()
    return
  }
  if (!el('transmission').hidden && ['Space', 'Escape', 'Enter'].includes(k)) {
    e.preventDefault()
    endTransmission()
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
  if (k === 'KeyX') action('systems')
  if (k === 'Escape') show('settings')
  if (k === 'Space') action('pause')
  if (b.pilot) {
    if (k === 'KeyQ') action('cycle')
    if (k === 'KeyR') action('dodge')
    if (k === 'KeyB') b.throttle = b.throttle ? 0 : 44
    if (k === 'KeyT') action('track')
    if (k === 'KeyJ') queuedFire = true
    if (k === 'KeyE') queuedMissile = true
    if (k === 'Tab' || k === 'KeyF') setMode()
  } else {
    if (k === 'Digit4') action('all')
    if (k === 'KeyG') action('regroup')
    if (k === 'KeyD') action('defend')
    if (k === 'KeyE') action('engage')
    if (k === 'KeyC') action('home')
    if (k === 'KeyF') action('fly')
    if (['Digit1', 'Digit2', 'Digit3'].includes(k)) chooseWing(groups[Number(k.slice(-1)) - 1])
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
    if (state === 'intro') audio.stopOpening()
    if (playing()) pause(true)
  }
})
game.addEventListener('contextmenu', (e) => e.preventDefault())
overlay.addEventListener(
  'wheel',
  (e) => {
    if (state === 'hangar') {
      e.preventDefault()
      v.hangar!.dolly(e.deltaY)
      return
    }
    if (!playing() || b.pilot) return
    e.preventDefault()
    v.followMission = false
    const dest = v.ground(e.clientX, e.clientY)
    if (dest && e.deltaY < 0) v.point.lerp(dest, 0.22)
    v.distance = clamp(v.distance * Math.exp(clamp(e.deltaY, -200, 200) * 0.0015), 120, 2300)
  },
  { passive: false },
)
function pan(dx: number, dy: number) {
  v.followMission = false
  const scale = (v.distance / innerHeight) * 1.06
  const a = v.yaw,
    sz = dy / Math.max(0.48, Math.sin(v.tilt))
  v.point.x -= scale * (Math.cos(a) * dx + Math.sin(a) * sz)
  v.point.z -= scale * (-Math.sin(a) * dx + Math.cos(a) * sz)
  v.point.clampLength(0, 950)
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'mouse') return
    const useTouch = e.pointerType === 'touch'
    if (touch !== useTouch) {
      clear()
      touch = useTouch
      hud.touch = touch
      document.body.classList.toggle('touch', touch)
    }
  },
  true,
)
function weaponPress(key: string) {
  held.add(key)
  if (key === 'fire') queuedFire = true
  if (key === 'missile') {
    queuedMissile = true
    if (!b.lock && !b.pilot?.missile) hud.notify('Aim toward an enemy for missile lock', 1)
  }
}
overlay.addEventListener('pointerdown', (e) => {
  if (state === 'hangar') {
    overlay.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, dragged: true })
    return
  }
  if (!playing()) return
  overlay.setPointerCapture(e.pointerId)
  if (b.pilot && e.pointerType === 'mouse') return
  if (pointers.size) for (const p of pointers.values()) p.dragged = true
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, dragged: pointers.size > 0 })
})
overlay.addEventListener('pointermove', (e) => {
  if (state === 'hangar') {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const second = [...pointers.values()].find((p) => p !== prev)
    if (second) {
      const a = Math.hypot(second.x - prev.x, second.y - prev.y)
      const d = Math.hypot(second.x - e.clientX, second.y - e.clientY)
      v.hangar!.dolly((a - d) * 3)
    } else v.hangar!.orbit(e.clientX - prev.x, e.clientY - prev.y)
    prev.x = e.clientX
    prev.y = e.clientY
    return
  }
  if (!playing()) return
  const { clientX: x, clientY: y } = e
  if (e.pointerType === 'mouse' && !b.tracking && (!b.pilot || saved.mouseSteer)) hud.mouse = { x, y }
  const p = pointers.get(e.pointerId)
  if (!p) return
  const dx = x - p.x,
    dy = y - p.y
  if (pointers.size > 1 && !b.pilot) {
    const r = [...pointers.values()].find((q) => q !== p)!
    v.distance = clamp(
      (v.distance * Math.hypot(r.x - p.x, r.y - p.y)) / Math.max(2, Math.hypot(r.x - x, r.y - y)),
      120,
      2300,
    )
    pan(dx / 2, dy / 2)
    p.dragged = r.dragged = true
  } else if (p.dragged || Math.hypot(dx, dy) > (touch ? 10 : 5)) {
    p.dragged = true
    if (!b.pilot) {
      if (e.shiftKey || e.buttons === 4) pan(dx, dy)
      else {
        v.yaw -= dx * 0.006
        v.tilt = clamp(v.tilt + dy * 0.005, 0.22, 1.5)
      }
    }
  }
  if (p.dragged) {
    p.x = x
    p.y = y
  }
})
overlay.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId)
  if (e.pointerType === 'mouse') {
    held.delete('fire')
    held.delete('missile')
  }
})
overlay.addEventListener('pointerleave', () => {
  hud.mouse.x = -1
})
overlay.addEventListener('mousedown', (e) => {
  if (!playing() || !b.pilot || touch) return
  if (e.button === 0) weaponPress('fire')
  if (e.button === 2) weaponPress('missile')
})
window.addEventListener('mouseup', (e) => {
  if (!touch) held.delete(e.button === 2 ? 'missile' : 'fire')
})
let previousTap = 0,
  previousShip: Ship | undefined
overlay.addEventListener('pointerup', (e) => {
  const p = pointers.get(e.pointerId)
  pointers.delete(e.pointerId)
  if (!playing() || !p || p.dragged) return
  if (b.pilot) {
    const target = hud.pick(e.clientX, e.clientY, true)
    if (target) order(target)
    return
  }
  if (e.button === 1) return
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
      toggleAll(false)
      select(s.wing, s)
      hud.notify(s.name + ' · ' + (s.kind === 'fighter' ? 'Ready to pilot' : 'Frigates selected'), 1.7)
    } else if (s.wing !== wing) order(s)
  } else {
    const point = v.ground(e.clientX, e.clientY)
    if (point) {
      command({ type: 'Move', point })
      hud.notify((allWings ? 'All wings' : wing) + ' · Moving to waypoint', 1.5)
    }
  }
})
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-hold]')) {
  const key = btn.dataset.hold as 'boost' | 'missile' | 'fire'
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId)
    weaponPress(key)
    btn.classList.add('held')
  }
  btn.onlostpointercapture =
    btn.onpointercancel =
    btn.onpointerup =
      () => {
        held.delete(key)
        btn.classList.remove('held')
      }
}
const stick = el('stick')
function moveStick(e: PointerEvent) {
  if (stickPointer !== e.pointerId) return
  const rect = stick.getBoundingClientRect(),
    r = rect.width / 2
  const x = e.clientX - rect.left - r,
    y = e.clientY - rect.top - r,
    m = Math.max(r * 0.81, Math.hypot(x, y))
  joystick = steering(x / m, -y / m, saved.sensitivity)
  stick.firstElementChild!.setAttribute(
    'style',
    'transform:translate(' + (x / m) * r * 0.64 + 'px,' + (y / m) * r * 0.64 + 'px)',
  )
}
stick.onpointerdown = (e) => {
  if (stickPointer !== undefined) return
  stickPointer = e.pointerId
  stick.setPointerCapture(e.pointerId)
  moveStick(e)
}
stick.onpointermove = moveStick
stick.onlostpointercapture =
  stick.onpointerup =
  stick.onpointercancel =
    (e) => {
      if (e.pointerId !== stickPointer) return
      stickPointer = undefined
      joystick = { x: 0, y: 0 }
      stick.firstElementChild!.setAttribute('style', '')
    }
el<HTMLInputElement>('thrust').oninput = (e) => (b.throttle = +(e.target as HTMLInputElement).value)
function readFlight() {
  const keyboard = {
    x: Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA')),
    y: Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown')),
  }
  const mouse =
    saved.mouseSteer && hud.mouse.x >= 0 && !b.tracking
      ? steering(
          (hud.mouse.x * 2 - innerWidth) / innerHeight,
          1 - (hud.mouse.y * 2) / innerHeight,
          saved.sensitivity,
        )
      : { x: 0, y: 0 }
  const axes = keyboard.x || keyboard.y ? keyboard : stickPointer !== undefined ? joystick : mouse
  controls.x = axes.x
  controls.y = axes.y * (saved.inverted ? -1 : 1)
  controls.boost = held.has('boost') || keys.has('ShiftLeft') || keys.has('ShiftRight')
  controls.throttle = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
  controls.autoFire = saved.autoFire
  controls.fire = held.has('fire') || keys.has('KeyJ') || queuedFire
  controls.missile = held.has('missile') || keys.has('KeyE') || queuedMissile
}
function endTransmission() {
  el('transmission').hidden = true
  state = 'report'
  show('report')
}
let echoUnlocked = false
let lastRadio = ''
function frame(now: number) {
  requestAnimationFrame(frame)
  const dt = clamp((now - last) / 1000, 0, 0.45)
  last = now
  if (b.fall && state === 'intro') audio.syncOpening(17 - intro, rotated() || document.hidden)
  if (!v || state === 'menu' || state === 'report' || !modal.hidden || rotated()) {
    if (v && rotated() && state !== 'menu') audio.update(false, false, 0)
    return
  }
  if (state === 'hangar') {
    v.hangar!.draw(v.renderer, dt)
    return
  }
  const sim = paused ? 0 : dt
  if (state === 'intro') {
    if (document.hidden) return
    intro -= dt
    if (b.arc) {
      const time = 10.5 - intro
      el('cinemaText').textContent = b.arc.intro[Math.min(2, Math.floor(time / 3.5))]
      film.style.setProperty('--fade', String(clamp(time * 1.6, 0, 1)))
    } else if (b.fall) {
      const time = 17 - intro
      const cue = [...opening].reverse().find((line) => line[0] <= time) ?? opening[0]
      film.querySelector('small')!.textContent = cue[1]
      el('cinemaText').textContent = cue[2]
      film.style.setProperty('--fade', String(clamp((time - 1.7) / 2.4, 0, 1)))
    } else if (intro < 2.6)
      el('cinemaText').innerText = 'Take out both shield generators, then destroy the dreadnought.'
    if (intro <= 0) ready()
  } else if (state === 'battle') {
    const piloting = !!b.pilot
    if (piloting && !paused) readFlight()
    acc += sim
    while (acc >= STEP && !b.result && !b.choosing) {
      const wasTracking = b.tracking && b.priority?.enemy
      b.step(controls)
      if (
        saved.follow &&
        wasTracking &&
        !b.tracking &&
        b.pilot &&
        !b.choosing &&
        !b.result &&
        Math.hypot(controls.x, controls.y) < 0.08
      )
        b.track()
      queuedFire = queuedMissile = false
      acc -= STEP
    }
    const comms = b.arc ?? b.fall
    if (comms?.talking && comms.radio !== lastRadio) {
      lastRadio = comms.radio
      audio.effect('radio')
    }
    if (piloting && !b.pilot) clear()

    for (const event of b.events) {
      if (event.text) hud.notify(event.text)
      if (event.type === 'emp') audio.effect('alert')
      audio.effect(event.type, event.ship === b.pilot)
      v.effect(event, b)
    }
    b.events.length = 0
    if (b.choosing) {
      acc = 0
      show('choice')
      audio.effect(b.chai ? 'shaadi' : 'alert')
    } else if (b.result) finish()
    else if (!chosen?.alive) select(b.members(wing).length ? wing : groups.find((g) => b.members(g).length)!)
  } else if (state === 'outro') {
    outro += dt
    const signalEnding = (!!b.fall || !!b.arc?.ending) && b.result === 'Victory'
    if (signalEnding) {
      el('jumpFlash').style.opacity = String(
        clamp((outro - 2.75) * 1.35, 0, 1) * clamp((4.65 - outro) * 1.1, 0, 1),
      )
    }
    if (signalEnding && outro >= 4.3) {
      el('jumpFlash').hidden = true
      const signal = el('transmission')
      if (signal.hidden) {
        const [source, quote, signature, reply] = transmission(saved.progress, !!b.arc)
        signal.querySelector('.signal>small')!.textContent = source
        signal.querySelector('p')!.textContent = quote
        signal.querySelector('.decode small')!.textContent = signature
        signal.querySelector('.decode b')!.textContent = reply
        signal.hidden = false
        audio.update(false, false, 0)
        audio.effect('transmission')
      }
      if (outro >= 15.5) endTransmission()
      return
    }
    if (outro >= 3.4 && !signalEnding) {
      el('jumpFlash').hidden = true
      state = 'report'
      show('report')
      return
    }
  }
  v.draw(b, dt, sim, intro, outro, state === 'battle' ? STEP - acc : 0)
  if (state === 'battle') hud.draw(b, v, wing, chosen)
  audio.update(
    !paused && modal.hidden && !((story || meme) && state === 'intro'),
    !b.shielded || !!b.pilot,
    b.pilot?.vel.length() || 0,
  )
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
