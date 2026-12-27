import { type CalendarEvent, calendarFile, googleCalendarUrl } from '@marketplace/core'
import { Linking } from 'react-native'
import type { ListItem } from './List'
import type { SharedStrings } from './strings'
import { isWeb } from './website'

function download(event: CalendarEvent) {
  const url = URL.createObjectURL(new Blob([calendarFile(event)], { type: 'text/calendar' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'ezevo.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** In a browser, a file for any calendar. The phone apps open Google Calendar instead. */
export const addToCalendar = (event: CalendarEvent, t: SharedStrings): ListItem => ({
  icon: 'calendar',
  title: isWeb ? t.addToCalendar : t.addToGoogle,
  action: true,
  onPress: () => (isWeb ? download(event) : Linking.openURL(googleCalendarUrl(event))),
})
