import { MAX_DAYS_AHEAD, addDays, formatDate, today } from '@marketplace/core'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useStrings } from '../store'

const monthOf = (date: string) => date.slice(0, 7)

function shiftMonth(month: string, by: number) {
  const [year = 0, m = 0] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/** A month at a time, from tomorrow to the furthest day we take bookings. */
export function Calendar(props: { value: string | null; onChange: (date: string) => void }) {
  const { lang, t } = useStrings()
  const first = addDays(today(), 1)
  const last = addDays(today(), MAX_DAYS_AHEAD)
  const [month, setMonth] = useState(monthOf(props.value ?? first))

  const start = `${month}-01`
  const blanks = new Date(`${start}T12:00:00Z`).getUTCDay()
  const days: string[] = []
  for (let d = start; monthOf(d) === month; d = addDays(d, 1)) days.push(d)

  const arrow = (label: string, by: number, enabled: boolean) => (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={!enabled}
      disabled={!enabled}
      onPress={() => setMonth(shiftMonth(month, by))}
      className="h-11 w-11 items-center justify-center rounded-xl"
    >
      <View
        className={`h-2.5 w-2.5 border-ink ${by < 0 ? '-rotate-45 border-l-2' : 'rotate-45 border-r-2'} border-t-2 ${enabled ? '' : 'opacity-20'}`}
      />
    </Pressable>
  )

  return (
    <View className="gap-1 rounded-2xl border border-line bg-white p-2.5">
      <View className="flex-row items-center justify-between">
        {arrow(t.previousMonth, -1, month > monthOf(first))}
        <Text aria-live="polite" className="font-semibold text-base text-ink">
          {formatDate(start, lang, { month: 'long', year: 'numeric' })}
        </Text>
        {arrow(t.nextMonth, 1, month < monthOf(last))}
      </View>
      <View className="flex-row" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={i} className="w-[14.28%] text-center font-body text-[13px] text-muted">
            {formatDate(addDays('2023-01-01', i), lang, { weekday: 'short' }).replace('.', '')}
          </Text>
        ))}
      </View>
      <View role="radiogroup" aria-label={t.date} className="flex-row flex-wrap">
        {Array.from({ length: blanks }, (_, i) => (
          <View key={i} className="w-[14.28%]" />
        ))}
        {days.map((day) => {
          const open = day >= first && day <= last
          const on = day === props.value
          return (
            <View key={day} className="w-[14.28%] items-center">
              <Pressable
                role="radio"
                aria-checked={on}
                aria-disabled={!open}
                aria-label={formatDate(day, lang)}
                disabled={!open}
                onPress={() => props.onChange(day)}
                className={`h-11 w-11 items-center justify-center rounded-full ${on ? 'bg-brand' : ''}`}
              >
                <Text
                  className={`text-base ${on ? 'font-bold text-white' : open ? 'font-medium text-ink' : 'font-body text-field'}`}
                >
                  {Number(day.slice(8))}
                </Text>
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}
