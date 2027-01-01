// Share-link codec: the URL hash <-> a deep-linked experiment state. Pure, no globals.
import { example, variants } from './fields.js'

const LAB = /^#lab\/([HRN]{1,9})\/([HRN]{1,9})(?:\/([1-8]))?$/
const DATA = /^#data\/(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(latest|change|score)\/([1-9]\d?))?$/
const COMPARE = /^#compare\/(\d{4}-(?:0[1-9]|1[0-2]))\/(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(departures))?$/
const RECORD = /^#record\/([0-2])$/
const EXTRA = /^#extra\/([a-z]+)(?:\/([HRN]{9}))?$/
const FIRST_MONTH = '2024-08'
const LAST_MONTH = '2026-11'
const inRange = month => month >= FIRST_MONTH && month <= LAST_MONTH

/**
 * @typedef {{section: 'lab', a: string, b: string, step?: number}
 *   | {section: 'data', month: string, clock?: 'latest' | 'change' | 'score', day?: number}
 *   | {section: 'compare', left: string, right: string, view?: 'returns' | 'departures'}
 *   | {section: 'extra', field: keyof typeof variants, trace?: string}
 *   | {section: 'record', step: number}} LinkState
 */

// The last change on day 1 is the default view. Its only spelling is the bare month.
function readData([, month, clock, digits]) {
  if (!inRange(month)) return null
  if (!clock) return { section: 'data', month }
  const day = Number(digits)
  const days = new Date(Date.UTC(month.slice(0, 4), month.slice(5), 0)).getUTCDate()
  return day > days || (clock === 'change' && day === 1) ? null : { section: 'data', month, clock, day }
}

/** @param {string} hash including the leading `#` @returns {LinkState | null} null unless canonical */
export function readLink(hash) {
  if (typeof hash !== 'string') return null
  let m
  if ((m = LAB.exec(hash))) {
    const [, a, b, digits] = m
    // The pair alone always shows the final record. Only earlier steps have a suffix.
    if (a.length !== b.length || Number(digits) >= a.length) return null
    return digits ? { section: 'lab', a, b, step: Number(digits) } : { section: 'lab', a, b }
  }
  if ((m = DATA.exec(hash))) return readData(m)
  if ((m = COMPARE.exec(hash))) {
    const [, left, right, view] = m
    if (!inRange(left) || !inRange(right) || left === right) return null
    const pair = { section: 'compare', left, right }
    return view ? { ...pair, view } : pair
  }
  if ((m = RECORD.exec(hash))) return { section: 'record', step: Number(m[1]) }
  if ((m = EXTRA.exec(hash))) {
    const [, field, trace] = m
    if (!Object.hasOwn(variants, field) || trace === example[0]) return null
    return trace ? { section: 'extra', field, trace } : { section: 'extra', field }
  }
  return null
}

/** @param {LinkState} state @returns {string} canonical hash, `#` included @throws {TypeError | RangeError} */
export function writeLink(state) {
  if (state === null || typeof state !== 'object') throw new TypeError('link state must be an object')
  const { section, a, b, month, clock = 'change', day = 1, step, left, right, view = 'returns' } = state
  let typed, hash
  if (section === 'lab') {
    typed = typeof a === 'string' && typeof b === 'string' && (step === undefined || typeof step === 'number')
    hash = `#lab/${a}/${b}` + (step === undefined || step === a?.length ? '' : `/${step}`)
  }
  else if (section === 'compare') {
    typed = typeof left === 'string' && typeof right === 'string' && typeof view === 'string'
    hash = `#compare/${left}/${right}` + (view === 'returns' ? '' : `/${view}`)
  }
  else if (section === 'data') {
    typed = typeof month === 'string' && typeof clock === 'string' && typeof day === 'number'
    hash = `#data/${month}` + (clock === 'change' && day === 1 ? '' : `/${clock}/${day}`)
  }
  else if (section === 'record') (typed = typeof step === 'number'), (hash = `#record/${step}`)
  else if (section === 'extra') {
    const { field, trace = example[0] } = state
    typed = typeof field === 'string' && typeof trace === 'string'
    hash = `#extra/${field}` + (trace === example[0] ? '' : `/${trace}`)
  }
  else if (typeof section === 'string') throw new RangeError(`unknown link section: ${section}`)
  if (!typed) throw new TypeError('link state has a missing or mistyped field')
  // The reader is the single source of truth for what is in range.
  const read = readLink(hash)
  // Reject fields that smuggle in another segment (like a day or replay step).
  if (!read || (section === 'data' && read.month !== month) || (section === 'lab' && read.b !== b)
      || (section === 'compare' && read.right !== right) || (section === 'extra' && read.field !== state.field)) {
    throw new RangeError(`link state out of range: ${hash}`)
  }
  return hash
}
