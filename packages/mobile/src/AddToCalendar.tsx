import { type CalendarEvent, calendarFile, googleCalendarUrl } from '@marketplace/core'
import { Linking } from 'react-native'
import { useSharedStrings } from './language'
import { Button } from './ui'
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
export function AddToCalendar({ event }: { event: CalendarEvent }) {
  const t = useSharedStrings()
  return (
    <Button
      kind="plain"
      label={isWeb ? t.addToCalendar : t.addToGoogle}
      onPress={() => (isWeb ? download(event) : Linking.openURL(googleCalendarUrl(event)))}
    />
  )
}
