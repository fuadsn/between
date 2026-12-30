// Share-link codec: the URL hash <-> a deep-linked experiment state. Pure, no globals.

const LAB = /^#lab\/([HRN]{1,9})\/([HRN]{1,9})$/
const DATA = /^#data\/(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(latest|change|score)\/([1-9]\d?))?$/
const RECORD = /^#record\/([0-2])$/
const FIRST_MONTH = '2024-08'
const LAST_MONTH = '2026-11'

/**
 * @typedef {{section: 'lab', a: string, b: string}
 *   | {section: 'data', month: string, clock?: 'latest' | 'change' | 'score', day?: number}
 *   | {section: 'record', step: number}} LinkState
 */

// The last change on day 1 is the default view. Its only spelling is the bare month.
function readData([, month, clock, digits]) {
  if (month < FIRST_MONTH || month > LAST_MONTH) return null
  if (!clock) return { section: 'data', month }
  const day = Number(digits)
  const days = new Date(Date.UTC(month.slice(0, 4), month.slice(5), 0)).getUTCDate()
  return day > days || (clock === 'change' && day === 1) ? null : { section: 'data', month, clock, day }
}

/** @param {string} hash including the leading `#` @returns {LinkState | null} null unless canonical */
export function readLink(hash) {
  if (typeof hash !== 'string') return null
  let m
  if ((m = LAB.exec(hash))) return m[1].length === m[2].length ? { section: 'lab', a: m[1], b: m[2] } : null
  if ((m = DATA.exec(hash))) return readData(m)
  if ((m = RECORD.exec(hash))) return { section: 'record', step: Number(m[1]) }
  return null
}

/** @param {LinkState} state @returns {string} canonical hash, `#` included @throws {TypeError | RangeError} */
export function writeLink(state) {
  if (state === null || typeof state !== 'object') throw new TypeError('link state must be an object')
  const { section, a, b, month, clock = 'change', day = 1, step } = state
  let typed, hash
  if (section === 'lab') (typed = typeof a === 'string' && typeof b === 'string'), (hash = `#lab/${a}/${b}`)
  else if (section === 'data') {
    typed = typeof month === 'string' && typeof clock === 'string' && typeof day === 'number'
    hash = `#data/${month}` + (clock === 'change' && day === 1 ? '' : `/${clock}/${day}`)
  }
  else if (section === 'record') (typed = typeof step === 'number'), (hash = `#record/${step}`)
  else if (typeof section === 'string') throw new RangeError(`unknown link section: ${section}`)
  if (!typed) throw new TypeError('link state has a missing or mistyped field')
  // The reader is the single source of truth for what is in range.
  const read = readLink(hash)
  // A month must not smuggle in its own clock and day.
  if (!read || (section === 'data' && read.month !== month)) throw new RangeError(`link state out of range: ${hash}`)
  return hash
}
