import {
  chapters,
  num,
  bitCount,
  kits,
  recap,
  type Chapter,
  type Progress,
  type Difficulty,
  type Kit,
} from './story.ts'

export function chart(p: Progress, chapter: Chapter, difficulty: Difficulty, kit: Kit) {
  const current = chapters[chapter - 1]
  const options = (values: string[], current: string) =>
    values.map((value) => `<option ${value === current ? 'selected' : ''}>${value}</option>`).join('')
  return `<div class="chart"><div class="maplist">
 <small>Ark Royal &nbsp; / &nbsp; Campaign</small>
 <h2 id="modalName">Flight plan</h2>
 <nav aria-label="Select a chapter">${chapters
   .map(
     ({ name, zone }, i) => `<button data-chapter="${i + 1}" aria-pressed="${i + 1 === chapter}">
 <i>${num(i + 1)}</i><span>${name}<em>${zone}</em></span><b aria-label="${p.medals & (1 << i) ? 'Medal earned' : p.completed & (1 << i) ? 'Complete' : 'Unplayed'}">${p.medals & (1 << i) ? '✦' : p.completed & (1 << i) ? '✓' : ''}</b></button>`,
   )
   .join('')}</nav>
 <div class="tally">${bitCount(p.completed)} / 4 complete &nbsp; · &nbsp; ${p.medals ? bitCount(p.medals) + ' / 4 medals' : 'Medal unlocks Echo'}</div></div>
 <div class="briefing"><div class="mapart system${chapter}"><i></i><strong>${current.zone}</strong><small>${current.year}</small></div>
 <p>${current.brief} ${chapter === 1 ? '' : recap(p, chapter)}</p>
 <div class="bonus"><b>✦ ${current.badge}</b> ${current.medal} ${chapter === 4 ? ' · ' + bitCount(p.endings) + '/2 endings' : ''}</div>
 <section class="selects">
 <label>Difficulty<select id="level">${options(['Story', 'Standard', 'Ace'], difficulty)}</select></label>
 <label>Fighter<select id="kit">${options(
   Object.keys(kits).filter((x) => p.medals || x !== 'Echo'),
   kit,
 )}</select></label>
 </section>
 <p id="kitInfo">${kits[kit]}</p>
 <button class="primary" data-action="deploy">Launch &nbsp; / &nbsp; ${current.name} &nbsp; ›</button>
 </div></div>`
}
