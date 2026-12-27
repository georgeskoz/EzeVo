import { expect, test } from 'vitest'
import { display, fromText, problemWith, toText } from './settings'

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

test('Express and after-hours settings have the limits of the database', () => {
  expect(fromText('150', '%')).toBe(15000)
  expect(fromText('17', 'clock')).toBe(17)
  expect(problemWith('express_fee', 0)).toBeNull()
  expect(problemWith('after_hours_rate', 15000)).toBeNull()
  expect(problemWith('after_hours_rate', 9000)).toBeTruthy()
  expect(problemWith('after_hours_start', 9)).toBeTruthy()
  expect(problemWith('after_hours_end', 12)).toBeTruthy()
  expect(display('after_hours_start', '17')).toBe('5\u00a0PM')
})
