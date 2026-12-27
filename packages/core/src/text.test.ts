import { expect, test } from 'vitest'
import {
  addDays,
  citySiteAt,
  cityForPostalCode,
  formatArrival,
  formatDate,
  formatMoney,
  formatWindow,
  normalizePhone,
  normalizePostalCode,
  today,
} from '.'
import { demoCatalogue } from './demo'

test('postal codes', () => {
  expect(normalizePostalCode(' m6k3p6')).toBe('M6K 3P6')
  expect(normalizePostalCode('M6K 3P')).toBeNull()
  expect(cityForPostalCode(demoCatalogue, 'M6K 3P6')).toBe('toronto')
  expect(cityForPostalCode(demoCatalogue, 'J8X 1A1')).toBe('gatineau')
  expect(cityForPostalCode(demoCatalogue, 'H7A 1A1')).toBeNull()
})

test('each city site offers its own cities', () => {
  expect(citySiteAt('ottawa.ezevo.ca')?.cities).toEqual(['ottawa', 'gatineau'])
  expect(citySiteAt('ezevo.ca')).toBeUndefined()
  expect(citySiteAt('admin.ezevo.ca')).toBeUndefined()
})

test('phone numbers', () => {
  expect(normalizePhone('(416) 555-0123')).toBe('+14165550123')
  expect(normalizePhone('1 416 555 0123')).toBe('+14165550123')
  expect(normalizePhone('555-0123')).toBeNull()
})

test('money and times read naturally in both languages', () => {
  expect(formatMoney(19500, 'en')).toBe('$195')
  expect(formatMoney(25425, 'en')).toBe('$254.25')
  expect(formatMoney(100000, 'en', true)).toBe('$1,000.00')
  expect(formatMoney(25425, 'fr')).toBe('254,25\u00a0$')
  expect(formatWindow(9, 'en')).toBe('9:00 to 11:00\u00a0AM')
  expect(formatWindow(11, 'en')).toBe('11:00\u00a0AM to 1:00\u00a0PM')
  expect(formatWindow(13, 'fr')).toBe('13\u00a0h à 15\u00a0h')
  expect(formatWindow(23, 'en')).toBe('11:00\u00a0PM to 1:00\u00a0AM')
  expect(formatWindow(23, 'fr')).toBe('23\u00a0h à 1\u00a0h')
  expect(formatArrival({ window_start: 14, asap: true }, 'en')).toBe('as soon as possible')
  expect(formatArrival({ window_start: 17, asap: false }, 'fr')).toBe('17\u00a0h à 19\u00a0h')
})

test('dates follow Toronto, not UTC', () => {
  expect(today(new Date('2026-12-24T03:00:00Z'))).toBe('2026-12-23')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(formatDate('2027-01-01', 'fr')).toBe('vendredi 1 janvier')
})
