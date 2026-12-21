import { describe, expect, it } from 'vitest'
import { oibState, parseOib, validOib } from '../oib'

const OIB = '69435151530'

describe('parseOib', () => {
  it.each([
    OIB,
    'HR69435151530',
    'hr 694 351 515 30',
    'HR-694-351-515-30',
    '  6943 5151 530 ',
    'OIB: 69435151530',
    'HR 69.435.151.530',
  ])('reads %j', input => expect(parseOib(input)).toBe(OIB))
})

describe('validOib', () => {
  it('accepts a valid OIB', () => expect(validOib(OIB)).toBe(true))
  it('rejects a wrong check digit', () => expect(validOib('69435151531')).toBe(false))
  it('rejects wrong length', () => expect(validOib('6943515153')).toBe(false))
})

describe('oibState', () => {
  it('tracks progress', () => {
    expect(oibState('')).toBe('empty')
    expect(oibState('HR 694')).toBe('typing')
    expect(oibState('HR 694 351 515 31')).toBe('invalid')
    expect(oibState('694351515301')).toBe('invalid')
    expect(oibState('hr69435151530')).toBe('valid')
  })
})
