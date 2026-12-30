import assert from 'node:assert/strict'
import { test } from 'node:test'
import cohort from '../data/cohort.json' with { type: 'json' }
import { readLink, writeLink } from '../src/link.js'

const valid = [
  ['#lab/HHHRH/HRHRH', { section: 'lab', a: 'HHHRH', b: 'HRHRH' }],
  ['#lab/H/N', { section: 'lab', a: 'H', b: 'N' }],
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

test('readLink ignores everything else', () => {
  const invalid = [
    '', '#', '#lab', '#data', '#record', '#lab/', '#lab/HHH', '#lab/HHH/', '#lab//',
    'lab/HHH/HRH', '##lab/HHH/HRH', '#Lab/HHH/HRH', '#lab/hhh/hrh', '#lab/HHX/HRH',
    '#lab/HHH/HR', '#lab/HHHHHHHHHH/HHHHHHHHHH', '#lab/HHH/HRH/', '#lab/HHH/HRH/N',
    '#lab/HHH/HRH?x=1', '#lab/HHH/HRH\n', '\n#lab/HHH/HRH', '#lab/HHH/HRH ', '#lab/HHH%2FHRH',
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
  ]
  for (const state of out) assert.throws(() => writeLink(state), RangeError, JSON.stringify(state))
})
