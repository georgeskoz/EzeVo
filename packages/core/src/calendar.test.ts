import { expect, test } from 'vitest'
import { calendarFile, googleCalendarUrl, visitTimes } from './calendar'
import { daysUntil, typeDate, weekStart } from './dates'

const event = {
  id: 'b1',
  title: 'EzeVo, ménage régulier',
  ...visitTimes('2027-01-15T16:00:00+00:00', 180),
  place: '4 - 1 rue de l’Exemple, Montréal',
  details: 'Réservation HC-1\nArrivée de 11 h à 13 h; merci',
}

test('a calendar file has the right times, and escapes and folds its text', () => {
  const file = calendarFile(event, new Date('2027-01-01T00:00:00Z'))
  expect(file).toContain('DTSTART:20270115T160000Z\r\n')
  expect(file).toContain('DTEND:20270115T210000Z\r\n')
  expect(file).toContain('SUMMARY:EzeVo\\, ménage régulier\r\n')
  expect(file.replace(/\r\n /g, '')).toContain('HC-1\\nArrivée de 11 h à 13 h\\; merci')
  const longest = Math.max(...file.split('\r\n').map((l) => new TextEncoder().encode(l).length))
  expect(longest).toBeLessThanOrEqual(75)
})

test('the Google link carries the same event', () => {
  const url = new URL(googleCalendarUrl(event))
  expect(url.searchParams.get('dates')).toBe('20270115T160000Z/20270115T210000Z')
  expect(url.searchParams.get('text')).toBe(event.title)
})

test('days are counted, and weeks start on Monday, across a new year', () => {
  expect(daysUntil('2027-01-02', '2026-12-31')).toBe(2)
  expect(weekStart('2027-01-03')).toBe('2026-12-28')
  expect(weekStart('2027-01-04')).toBe('2027-01-04')
})

test('a typed date gets its dashes, and can be deleted again', () => {
  expect(typeDate('1990')).toBe('1990')
  expect(typeDate('19900')).toBe('1990-0')
  expect(typeDate('19900531')).toBe('1990-05-31')
  expect(typeDate('1990-05-31')).toBe('1990-05-31')
  expect(typeDate('1990-05-')).toBe('1990-05')
  expect(typeDate('1990/05/31')).toBe('1990-05-31')
})
