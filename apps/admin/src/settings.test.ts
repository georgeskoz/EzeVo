import { expect, test } from 'vitest'
import { fromText, problemWith, toText } from './settings'

test('typed amounts become exact cents and basis points', () => {
  expect(fromText('195', '$')).toBe(19500)
  expect(fromText('19.99', '$')).toBe(1999)
  expect(fromText('19,99', '$')).toBe(1999)
  expect(fromText('12.5', '%')).toBe(1250)
  expect(toText(1250, '%')).toBe('12.5')
  for (const bad of ['', '-5', '1.234', '1e3', 'abc']) expect(fromText(bad, '$')).toBeNull()
  expect(fromText('1.5', 'hours')).toBeNull()
})

test('empty and zero prices are refused', () => {
  expect(problemWith('base_1', null)).toBeTruthy()
  expect(problemWith('base_1', 0)).toBeTruthy()
  expect(problemWith('late_cancel_fee', 0)).toBeTruthy()
  expect(problemWith('repeat_weekly', 0)).toBeNull()
  expect(problemWith('base_1', 16500)).toBeNull()
})
