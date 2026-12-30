// Original, self-contained comic panels. No external embeds needed for offline play.
import { bitCount } from './story.ts'
import type { ChaiOps } from './chai.ts'

const heart =
  '<path fill="#ff497c" d="M0 16C-43 -12 -11 -24 0 -11C11 -24 43 -12 0 16Z"/><path stroke="white" stroke-width="3" d="M-16 -6q0 -5 6 -5"/>'
const ship = (color: string) => `
  <path fill="#ffbc43" d="M-31 -14L-70 -6L-56 1L-78 10L-32 17Z"/>
  <path fill="#fffac0" stroke="none" d="M-32 -8L-54 -4L-44 2L-58 7L-31 10Z"/>
  <path fill="${color}" d="M-19 -11L-43 -39L-20 -38L19 -8ZM-33 12L-41 36L-21 32L16 9Z"/>
  <rect x="-48" y="-16" width="28" height="33" rx="6" fill="#778dbe"/>
  <path fill="#fff8dd" d="M-34 -20Q7 -40 50 0Q16 39 -34 21Z"/>
  <path fill="${color}" d="M-34 -20L-16 -24L-16 25L-34 21Z"/>
  <path fill="#102442" d="M-4 -19Q20 -20 38 0Q18 16 -4 12Q-14 -8 -4 -19Z"/>
  <path stroke="#92fcff" d="M3 -6q4 -9 9 0M18 -6q4 -9 8 0"/>
  <path stroke="#ff6986" d="M-1 3h4M22 3h4"/>`
const panels = [
  {
    top: 'Came to fight',
    bottom: 'Left with a plus-one',
    tone: '#a41759',
    hint: 'Tap Rishta in time.',
    art: `<g transform="translate(101 83) rotate(-12)">${ship('#38dff6')}</g>
    <g transform="translate(259 83) scale(-1 1) rotate(-12)">${ship('#ff6580')}</g>
    <g transform="translate(180 34) scale(1.18)">${heart}</g>
    <path stroke="#fffaed" d="M179 110v13m-16 -18l-7 10m39 -10l7 10"/>`,
  },
  {
    top: 'Saved the galaxy',
    bottom: 'Chai mein cheeni kam hai',
    tone: '#974314',
    hint: 'Finish Chai Express.',
    art: `<g transform="rotate(-12 180 80)">
     <path stroke="#ffea9f" d="M53 57h57M21 82h95M67 106h65M91 32h39"/>
     <path fill="#f98034" d="M228 52C295 36 284 117 215 101L219 87C259 99 279 55 226 67Z"/>
     <path fill="#ffe39b" d="M120 41L136 107Q179 142 221 109L237 42Z"/>
     <path fill="#ff9147" d="M129 87Q158 124 226 88L221 109Q179 142 136 107Z"/>
     <ellipse cx="178" cy="42" rx="59" ry="15" fill="#fff4d5"/>
     <ellipse cx="178" cy="44" rx="46" ry="9" fill="#b66028" stroke="none"/>
     <path d="M146 68l18 5M195 73l17 -5M170 90q10 -10 20 0"/>
     <path d="M174 41C150 21 193 25 166 6M198 39C180 20 212 27 195 8" stroke="#fff" stroke-width="6"/>
     <path d="M227 67q-15 13 -4 18q14 -2 4 -18" fill="#4fddff"/>
    </g><path fill="#ffe488" d="M290 18l5 18 14 2 -14 6 -4 14 -4 -14 -15 -6 14 -2Z"/>`,
  },
  {
    top: 'Muted the family group',
    bottom: 'Dad created family 2',
    tone: '#3342a9',
    hint: 'Defeat the group admin.',
    art: `<g transform="rotate(12 174 72)">
     <rect x="113" y="5" width="102" height="133" rx="17" fill="#6387bf"/>
     <rect x="121" y="12" width="86" height="115" rx="11" fill="#69f4c5"/>
     <path stroke-width="7" d="M150 19h24M137 57l15 13m0 -13l-15 13m39 -13l15 13m0 -13l-15 13M146 99q16 -22 33 0"/>
     </g>
     <path fill="#ff4464" d="M211 14H271Q297 14 297 36Q297 58 269 58H235L218 74L218 58Q185 59 185 36Q185 14 211 14Z"/>
     <text x="241" y="47" text-anchor="middle" font-family="Rajdhani,sans-serif" font-size="32" font-weight="700" stroke="none" fill="white">999+</text>
     <path d="M84 39q-34 14 -10 46m-7 -57q-43 22 -12 65m195 -9q23 15 2 32m18 -39q28 20 -2 48" stroke="#fff" stroke-width="7"/>`,
  },
  {
    top: 'Two seconds to impact',
    bottom: 'Bas, ek selfie',
    tone: '#6332a6',
    hint: 'Match in the final two seconds and win.',
    art: `<path d="M27 89l96 -9M47 115l78 -15M235 22l59 -8M233 45l98 -7" stroke="#ffea86"/>
     <circle cx="180" cy="74" r="60" fill="#ffbc37"/><circle cx="180" cy="74" r="49" fill="#fff1ae"/>
     <path d="M180 31v10m-38 32h9m59 0h9m-39 34v9M179 72l10 -29" stroke-width="7"/>
     <path fill="#101129" d="M121 59H238L231 83Q206 107 189 78L183 67H173L166 82Q139 101 125 79Z"/>
     <path stroke="white" d="M142 67l-7 9m18 -9l-8 10m64 -10l-8 9m18 -9l-7 10"/>
     <path d="M174 95q11 12 22 -2"/><path fill="#fffa9a" d="M263 52l7 21 21 6 -22 6 -6 24 -6 -24 -22 -6 22 -6Z"/>`,
  },
  {
    top: 'Mission failed',
    bottom: 'Mummy ko mat batana',
    tone: '#953046',
    hint: '',
    art: `<g transform="translate(152 87) rotate(25)">${ship('#ff7d4f')}</g>
     <g transform="translate(237 41) rotate(13)"><path d="M0 16L-21 -5C-44 -30 -10 -38 0 -20C14 -40 45 -24 21 -5Z" fill="#ff6d89"/><path d="M0 -20L-6 -8L3 -6L-3 9"/></g>
     <path fill="#69e7fb" d="M196 102q-26 20 -10 28q16 0 10 -28Z"/>`,
  },
]
export function sticker(index: number) {
  const { top, bottom, tone, art } = panels[index]
  return `<div class="sticker" style="--tone:${tone}"><b>${top}</b>
  <svg aria-hidden="true" viewBox="0 0 360 145" stroke="#101129" stroke-width="4.5">${art}</svg>
  <b>${bottom}</b></div>`
}

export function album(bits: number) {
  return `<small>Meme Ops · ${bitCount(bits)} / 4</small><h2 id="modalName">Sticker book</h2>
    <div class="stickerBook">${panels
      .slice(0, 4)
      .map(({ hint }, i) =>
        bits & (1 << i)
          ? sticker(i)
          : `<div class="lockedSticker"><b>0${i + 1}</b><span>${hint}</span></div>`,
      )
      .join('')}</div>`
}

export function dispatch(m: ChaiOps, report: boolean, bits: number) {
  const won = m.b.result === 'Victory'
  const panel = !report ? 0 : !won ? 4 : m.flying ? 1 : 2
  const { title, text, options } = m.choice
  const decisions = options
    .map(([name, desc], i) => {
      const disabled = !i && !m.b.ships.some((s) => s.kind === 'fighter' && s.alive)
      return `<button data-action="${i ? 'second' : 'first'}" ${disabled ? 'disabled' : ''}><strong>${name}</strong><span>${disabled ? 'Requires a surviving fighter.' : desc}</span></button>`
    })
    .join('')
  return `<div class="dispatch">${sticker(panel)}<div>
    <small>${report ? 'Meme Ops · ' + bitCount(bits) + '/4 stickers' : 'PM group chat · Parody'}</small>
    <h2 id="modalName">${!report ? title : !won ? 'Kalesh!' : m.flying ? 'Chai delivered' : 'Inbox zero'}</h2>
    <p>${!report ? text : won ? m.endingText : m.reason}</p>
    ${
      !report
        ? `<div class="choice">${decisions}</div>`
        : `
      ${won && m.perfect ? '<strong class="clutch">✦ Last-second match · Selfie sticker earned</strong>' : ''}
      <div class="actions"><button data-action="launch" class="primary">${won ? 'Replay' : 'Try again'}</button><button data-action="menu">Main menu</button></div>`
    }
    </div></div>`
}
