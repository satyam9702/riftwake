import type { Outcome } from './fall.ts'

export type Chapter = 1 | 2 | 3 | 4
export type Difficulty = 'Story' | 'Standard' | 'Ace'
export type Kit = 'Vanguard' | 'Wasp' | 'Bulwark' | 'Echo'
export type Route = 'open' | 'silent'
export type Ending = 'home' | 'ashes'
export interface Progress {
  outcome?: Outcome
  route?: Route
  escorts?: number
  ending?: Ending
  endings: number
  completed: number
  medals: number
  next: Chapter
}
export type Setup = {
  chapter: Chapter | 0
  meme?: boolean
  difficulty: Difficulty
  kit: Kit
  progress: Progress
}
export const freshProgress = (): Progress => ({ completed: 0, medals: 0, endings: 0, next: 1 })
export const chapters = [
  {
    name: 'The Fall',
    zone: 'Earth orbit',
    year: 'Sol  /  2187',
    duration: '1–2 min',
    brief:
      'Earth has fallen. Carry the jump codes to Ark Royal before the invasion fleet cuts off your escape.',
    medal: 'Rescue Valkyrie and all 312 crew.',
    badge: 'Lifeline',
  },
  {
    name: 'Dead Air',
    zone: 'Sable Rift',
    year: 'Relay  /  2187',
    duration: '1–2 min',
    brief:
      'A warning from your future self is scattered across four relays. Race the blackout and recover the missing words.',
    medal: 'Pass all four relays in 39 seconds.',
    badge: 'Slipstream',
  },
  {
    name: 'Night Watch',
    zone: 'Ember Belt',
    year: 'Convoy  /  2187',
    duration: '2 min',
    brief:
      'The last two hospital ships are crossing the belt. Keep at least one alive until the jump gate opens.',
    medal: 'Bring both hospital ships through.',
    badge: 'Guardian',
  },
  {
    name: 'Last Light',
    zone: 'Sanctuary',
    year: 'The gate  /  2201',
    duration: '2–4 min',
    brief:
      'Fourteen years vanished in the jump. Break the shields around Sanctuary and decide which future survives.',
    medal: 'Interrupt a siege shot and win.',
    badge: 'Gatekeeper',
  },
] as const
export const kits = {
  Vanguard: 'Balanced fighter. Full shields and 100-damage missiles.',
  Wasp: 'Faster turns and boost. Plasma hits 25% harder. 30% less shielding.',
  Bulwark: '60% more shielding and heavy missiles. Slower turns and boost.',
  Echo: 'Relay drive. Boost lasts twice as long and missiles reload in 3 seconds.',
}
export const difficultyScale = { Story: 0.6, Standard: 1, Ace: 1.4 }
export function restoreProgress(data: Partial<Progress> | undefined, outcome?: Outcome): Progress {
  const p = freshProgress()
  p.outcome = data?.outcome ?? outcome
  p.route = data?.route
  p.escorts = data?.escorts
  p.ending = data?.ending
  p.endings = (Number(data?.endings) & 3) | (p.ending === 'home' ? 1 : p.ending === 'ashes' ? 2 : 0)
  p.completed = (Number(data?.completed) & 15) | (p.outcome ? 1 : 0)
  p.medals = (Number(data?.medals) & 15) | (p.outcome === 'rescued' ? 1 : 0)
  p.next = data?.completed && data.next && [1, 2, 3, 4].includes(data.next) ? data.next : p.outcome ? 2 : 1
  return p
}
export function record(p: Progress, ch: Chapter, medal: boolean) {
  const flag = 1 << (ch - 1)
  if (ch === 4 && p.ending) p.endings |= p.ending === 'home' ? 1 : 2
  p.completed |= flag
  if (medal) p.medals |= flag
  p.next = ch === 4 ? 4 : ((ch + 1) as Chapter)
}
export function bitCount(n: number) {
  return n.toString(2).split('1').length - 1
}
export const num = (ch: number) => String(ch).padStart(2, '0')
export function recap(p: Progress, ch: Chapter) {
  if (ch === 2) return p.outcome === 'rescued' ? 'Ilyan is flying cover.' : 'The relays are unguarded.'
  if (ch === 3)
    return p.route === 'open'
      ? 'Your broadcast brought reinforcements.'
      : 'Running silent. The first ambush is delayed.'
  if (ch === 4)
    return p.escorts === 2
      ? 'Both hospital ships sent shield cells.'
      : 'The gate is drawing power from Earth.'
  return p.outcome
    ? 'Valkyrie ' + { rescued: 'rescued', left: 'left behind', lost: 'lost' }[p.outcome]
    : 'Carry the codes to Ark Royal.'
}

export function transmission(p: Progress, finale: boolean) {
  if (!finale)
    return [
      'Incoming transmission  /  Earth',
      '“Whatever happens, do not reach the sanctuary.”',
      'Voice match  /  Admiral  ·  2201',
      '“That’s your voice. Fourteen years from now.”',
    ]
  if (p.ending === 'home')
    return [
      'Incoming transmission  /  Earth  ·  2187',
      '“We took the dark side of the Moon. The sky is clear.”',
      'Mara Venn  /  Ark Royal',
      p.outcome === 'rescued'
        ? '“Ilyan says you owe him a race. Come home, Admiral.”'
        : '“I don’t know how you knew. But you saved us.”',
    ]
  return [
    'Fleet channel  /  Sanctuary  ·  2201',
    '“All decks, open the shutters. This is our first morning.”',
    'Mara Venn  /  Ark Royal',
    p.escorts === 2
      ? '“Mercy and Hope have the first landing slots. You kept your promise.”'
      : '“No orders today, Admiral. Just look at that sun.”',
  ]
}
