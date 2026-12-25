export interface CalendarEvent {
  id: string
  title: string
  /** ISO times. */
  start: string
  end: string
  place: string
  details: string
}

const stamp = (iso: string) => iso.slice(0, 19).replace(/[-:]/g, '') + 'Z'
const utc = (iso: string) => stamp(new Date(iso).toISOString())

/** Lines longer than 75 bytes must be folded, and an accent takes two. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  let out = ''
  let room = 75
  for (const char of line) {
    const size = encoder.encode(char).length
    if (size > room) {
      out += '\r\n '
      room = 74
    }
    out += char
    room -= size
  }
  return out
}

const plain = (text: string) =>
  text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')

/** A file that every calendar opens. Adding the same event again replaces it. */
export const calendarFile = (event: CalendarEvent, now = new Date()): string =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EzeVo//Visits//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@ezevo.ca`,
    `DTSTAMP:${utc(now.toISOString())}`,
    `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
    `DTSTART:${utc(event.start)}`,
    `DTEND:${utc(event.end)}`,
    `SUMMARY:${plain(event.title)}`,
    `LOCATION:${plain(event.place)}`,
    `DESCRIPTION:${plain(event.details)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')

/** A page of Google Calendar with everything filled in, for the person to save. */
export const googleCalendarUrl = (event: CalendarEvent): string =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${utc(event.start)}/${utc(event.end)}`,
    location: event.place,
    details: event.details,
  })}`

/** From the start of the arrival window to the latest the clean can end. */
export const visitTimes = (startsAt: string, minutes: number) => ({
  start: startsAt,
  end: new Date(Date.parse(startsAt) + (120 + minutes) * 60_000).toISOString(),
})
