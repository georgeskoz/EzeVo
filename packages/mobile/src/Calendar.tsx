import { MAX_DAYS_AHEAD, addDays, formatDate, today } from '@marketplace/core'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useLanguage, useSharedStrings } from './language'
import { FOCUS, RoundButton } from './ui'

const monthOf = (date: string) => date.slice(0, 7)

function shiftMonth(month: string, by: number) {
  const [year = 0, m = 0] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/**
 * A month at a time, up to the furthest day we take bookings. One day is chosen, or with `many`,
 * any number of them.
 */
export function Calendar(props: {
  label: string
  value: string | null
  many?: string[]
  /** Tomorrow, unless given. */
  first?: string
  onChange: (date: string) => void
}) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const { many } = props
  const first = props.first ?? addDays(today(), 1)
  const last = addDays(today(), MAX_DAYS_AHEAD)
  const [month, setMonth] = useState(monthOf(props.value ?? first))

  const start = `${month}-01`
  const blanks = new Date(`${start}T12:00:00Z`).getUTCDay()
  const days: string[] = []
  for (let d = start; monthOf(d) === month; d = addDays(d, 1)) days.push(d)

  const name = formatDate(start, lang, { month: 'long', year: 'numeric' })

  return (
    <View className="gap-2 rounded-[26px] bg-white p-3.5">
      <View className="flex-row items-center justify-between">
        <Text aria-live="polite" className="flex-1 pl-2 font-title text-lg text-ink">
          {name.charAt(0).toUpperCase() + name.slice(1)}
        </Text>
        <View className="flex-row gap-2">
          <RoundButton
            kind="ground"
            icon="left"
            label={t.previousMonth}
            disabled={month <= monthOf(first)}
            onPress={() => setMonth(shiftMonth(month, -1))}
          />
          <RoundButton
            kind="ground"
            icon="right"
            label={t.nextMonth}
            disabled={month >= monthOf(last)}
            onPress={() => setMonth(shiftMonth(month, 1))}
          />
        </View>
      </View>
      <View className="flex-row" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={i} className="w-[14.28%] text-center font-semibold text-[13px] text-muted">
            {formatDate(addDays('2023-01-01', i), lang, { weekday: 'short' }).replace('.', '')}
          </Text>
        ))}
      </View>
      <View role={many ? 'group' : 'radiogroup'} aria-label={props.label} className="flex-row flex-wrap">
        {Array.from({ length: blanks }, (_, i) => (
          <View key={i} className="w-[14.28%]" />
        ))}
        {days.map((day) => {
          const open = day >= first && day <= last
          const on = many ? many.includes(day) : day === props.value
          return (
            <View key={day} className="w-[14.28%] items-center">
              <Pressable
                role={many ? 'checkbox' : 'radio'}
                aria-checked={on}
                aria-disabled={!open}
                aria-label={formatDate(day, lang)}
                disabled={!open}
                onPress={() => props.onChange(day)}
                className={`h-11 w-11 items-center justify-center rounded-[15px] ${on ? 'bg-pick' : ''} ${FOCUS}`}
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
