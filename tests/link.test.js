import assert from 'node:assert/strict'
import { test } from 'node:test'
import cohort from '../data/cohort.json' with { type: 'json' }
import { readLink, writeLink } from '../src/link.js'

const valid = [
  ['#lab/HHHRH/HRHRH', { section: 'lab', a: 'HHHRH', b: 'HRHRH' }],
  ['#lab/H/N', { section: 'lab', a: 'H', b: 'N' }],
  ['#lab/HHHRH/HRHRH/3', { section: 'lab', a: 'HHHRH', b: 'HRHRH', step: 3 }],
  ['#lab/HRNHRNHRN/NNNNNNNNN/8', { section: 'lab', a: 'HRNHRNHRN', b: 'NNNNNNNNN', step: 8 }],
  ['#compare/2024-09/2024-12', { section: 'compare', left: '2024-09', right: '2024-12' }],
  ['#compare/2024-09/2024-12/departures', { section: 'compare', left: '2024-09', right: '2024-12', view: 'departures' }],
  ['#extra/none', { section: 'extra', field: 'none' }],
  ['#extra/three/HRHRHRHNH', { section: 'extra', field: 'three', trace: 'HRHRHRHNH' }],
  ['#lab/HRNHRNHRN/NNNNNNNNN', { section: 'lab', a: 'HRNHRNHRN', b: 'NNNNNNNNN' }],
  ['#data/2024-08', { section: 'data', month: '2024-08' }],
  ['#data/2024-09', { section: 'data', month: '2024-09' }],
  ['#data/2025-12', { section: 'data', month: '2025-12' }],
  ['#data/2026-11', { section: 'data', month: '2026-11' }],
  ['#data/2024-09/score/12', { section: 'data', month: '2024-09', clock: 'score', day: 12 }],
  ['#data/2024-09/latest/1', { section: 'data', month: '2024-09', clock: 'latest', day: 1 }],
  ['#data/2024-09/change/2', { section: 'data', month: '2024-09', clock: 'change', day: 2 }],
  ['#record/0', { section: 'record', step: 0 }],
  ['#record/1', { section: 'record', step: 1 }],
  ['#record/2', { section: 'record', step: 2 }],
]

test('valid hashes read to their state and round-trip', () => {
  for (const [hash, state] of valid) {
    assert.deepEqual(readLink(hash), state, hash)
    assert.equal(writeLink(state), hash)
    assert.equal(writeLink(readLink(hash)), hash)
  }
})

test('the default view has one spelling: the bare month', () => {
  const month = '2024-09'
  for (const extra of [{}, { clock: 'change' }, { day: 1 }, { clock: 'change', day: 1 }]) {
    assert.equal(writeLink({ section: 'data', month, ...extra }), '#data/2024-09')
  }
  assert.equal(writeLink({ section: 'data', month, clock: 'score' }), '#data/2024-09/score/1')
  assert.equal(writeLink({ section: 'data', month, day: 2 }), '#data/2024-09/change/2')
})

test('links reach exactly the days in the chart', () => {
  for (const { month, days } of cohort.months) {
    const linked = Array.from({ length: 100 }, (_, day) => day)
      .filter(day => readLink(`#data/${month}/score/${day}`))
    assert.deepEqual(linked, days.map(({ day }) => day), month)
  }
})

test('both views of every ordered pair of distinct creation months have unique links', () => {
  const links = new Set()
  for (const { month: left } of cohort.months) for (const { month: right } of cohort.months) {
    const state = { section: 'compare', left, right }
    const hash = `#compare/${left}/${right}`
    for (const [url, selection] of [[hash, state], [hash + '/departures', { ...state, view: 'departures' }]]) {
      if (left === right) {
        assert.equal(readLink(url), null)
        assert.throws(() => writeLink(selection), RangeError)
      } else {
        assert.equal(writeLink(selection), url)
        assert.deepEqual(readLink(url), selection)
        links.add(url)
      }
    }
    if (left !== right) assert.equal(writeLink({ ...state, view: 'returns' }), hash)
  }
  assert.equal(links.size, 1512)
})

test('only earlier scoring steps carry a suffix; the final record keeps its original URL', () => {
  for (let n = 1; n <= 9; n++) {
    const pair = { section: 'lab', a: 'H'.repeat(n), b: 'N'.repeat(n) }
    const final = writeLink(pair)
    assert.equal(writeLink({ ...pair, step: n }), final)
    assert.deepEqual(readLink(final), pair)
    for (let step = 0; step <= 10; step++) {
      const hash = `${final}/${step}`
      if (step > 0 && step < n) {
        assert.deepEqual(readLink(hash), { ...pair, step })
        assert.equal(writeLink({ ...pair, step }), hash)
      } else assert.equal(readLink(hash), null)
    }
  }
})

test('readLink ignores everything else', () => {
  const invalid = [
    '', '#', '#lab', '#data', '#record', '#lab/', '#lab/HHH', '#lab/HHH/', '#lab//',
    'lab/HHH/HRH', '##lab/HHH/HRH', '#Lab/HHH/HRH', '#lab/hhh/hrh', '#lab/HHX/HRH',
    '#lab/HHH/HR', '#lab/HHHHHHHHHH/HHHHHHHHHH', '#lab/HHH/HRH/', '#lab/HHH/HRH/N',
    '#lab/HHH/HRH?x=1', '#lab/HHH/HRH\n', '\n#lab/HHH/HRH', '#lab/HHH/HRH ', '#lab/HHH%2FHRH',
    '#lab/HHH/HRH/01', '#lab/HHH/HRH/1/', '#lab/HHH/HRH/1.0', '#lab/HHH/HRH/-1',
    '#compare', '#compare/2024-09', '#compare/2024-09/2024-12/', '#compare/2024-07/2024-08',
    '#compare/2024-09/2026-12', '#compare/2025-00/2025-13', '#compare/2024-9/2024-12',
    '#compare/2024-09/2024-12/returns', '#compare/2024-09/2024-12/Departures',
    '#compare/2024-09/2024-12/departures/', '#compare/2024-09/2024-12/departures/1',
    '#extra', '#extra/', '#extra/two', '#extra/constructor', '#extra/entries/', '#extra/Time',
    '#extra/three/HNRNHHHHH', '#extra/three/hhhhhhhhh', '#extra/time/R', '#extra/time/RRRRRRRRRR',
    '#extra/label/HNRNNHHHN/1', '#extra/none/HHHHXHHHH', '#extra/entries/HRHRHRHRH\n',
    '#lab/%48HH/HRH', '#data/2024-07', '#data/2026-12', '#data/2025-00', '#data/2025-13',
    '#data/2025-1', '#data/2025-01-01', '#data/2025-01\n', '#data/2025%2D01', '#data/٢٠٢٥-01',
    '#data/2024-09/change/1', '#data/2024-09/score/0', '#data/2024-09/score/01', '#data/2024-09/score/31',
    '#data/2025-02/score/29', '#data/2024-09/score/100', '#data/2024-09/score', '#data/2024-09/score/',
    '#data/2024-09/', '#data/2024-09/12', '#data/2024-09/Score/12', '#data/2024-09/other/12',
    '#data/2024-09/score/12/', '#data/2024-09/score/12\n', '#data/2024-09/score/+2', '#data/2024-09/score/1.0',
    '#data/2024-07/score/2', '#data/2026-12/score/2',
    '#record/3', '#record/-1', '#record/01', '#record/1.0', '#record/', '#record/1\n',
    '#record/1/', '#record/%31', '#other/1',
  ]
  for (const hash of invalid) assert.equal(readLink(hash), null, JSON.stringify(hash))
  for (const hash of [undefined, null, 1, {}, ['#record/1']]) assert.equal(readLink(hash), null)
})

test('writeLink throws TypeError for mistyped input', () => {
  const mistyped = [
    undefined, null, '#record/1', 1, {}, { section: 1 }, { section: 'lab', a: 'HHH' },
    { section: 'lab', a: 'HHH', b: 3 }, { section: 'data' }, { section: 'data', month: 202409 },
    { section: 'data', month: '2024-09', clock: 1 }, { section: 'data', month: '2024-09', clock: null },
    { section: 'data', month: '2024-09', day: '2' },
    { section: 'record' }, { section: 'record', step: '1' },
    { section: 'lab', a: 'HHH', b: 'HRH', step: '1' }, { section: 'lab', a: 'H', b: 'H', step: null },
    { section: 'compare', left: '2024-08' }, { section: 'compare', left: 202409, right: '2024-12' },
    { section: 'compare', left: '2024-09', right: '2024-12', view: ['departures'] },
    { section: 'extra' }, { section: 'extra', field: ['none'] }, { section: 'extra', field: 'three', trace: null },
  ]
  for (const state of mistyped) assert.throws(() => writeLink(state), TypeError, JSON.stringify(state))
})

test('writeLink throws RangeError for out-of-range input', () => {
  const out = [
    { section: 'nope' }, { section: 'lab', a: '', b: '' }, { section: 'lab', a: 'HHH', b: 'HR' },
    { section: 'lab', a: 'hhh', b: 'hrh' }, { section: 'lab', a: 'HHHHHHHHHH', b: 'HHHHHHHHHH' },
    { section: 'lab', a: 'H/H', b: 'H' }, { section: 'lab', a: 'HHH', b: 'HRH\n' },
    { section: 'data', month: '2024-07' }, { section: 'data', month: '2026-12' },
    { section: 'data', month: '2025-13' }, { section: 'data', month: '2025-01/x' },
    { section: 'data', month: '2025-01/score/2' }, { section: 'data', month: '2024-09', clock: 'other' },
    { section: 'data', month: '2024-09', clock: 'score', day: 31 }, { section: 'data', month: '2024-09', day: 0 },
    { section: 'data', month: '2024-09', day: 1.5 }, { section: 'data', month: '2024-09', day: NaN },
    { section: 'record', step: 3 }, { section: 'record', step: -1 }, { section: 'record', step: 1.5 },
    { section: 'record', step: NaN },
    { section: 'lab', a: 'HHH', b: 'HRH/1' }, { section: 'lab', a: 'HHH', b: 'HRH', step: 1.5 },
    { section: 'lab', a: 'HHH', b: 'HRH', step: 0 }, { section: 'lab', a: 'HHH', b: 'HRH', step: 4 },
    { section: 'compare', left: '2024-07', right: '2024-09' }, { section: 'compare', left: '2025-10', right: '2025-13' },
    { section: 'compare', left: '2024-09', right: '2024-12/departures' },
    { section: 'compare', left: '2024-09', right: '2024-12', view: 'other' },
    { section: 'extra', field: 'constructor' }, { section: 'extra', field: 'time/RRRRRRRRR' },
    { section: 'extra', field: 'entries', trace: '' }, { section: 'extra', field: 'label', trace: 'HHHHH' },
  ]
  for (const state of out) assert.throws(() => writeLink(state), RangeError, JSON.stringify(state))
})
