import { MAX_DAYS_AHEAD, addDays, formatDate, today } from '@marketplace/core'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { capital, useLanguage, useSharedStrings } from './language'
import { FOCUS, RoundButton } from './ui'

const monthOf = (date: string) => date.slice(0, 7)

function shiftMonth(month: string, by: number) {
  const [year = 0, m = 0] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/** What is on a day, for a calendar that shows more than a choice. */
export interface DayMark {
  look: 'job' | 'off' | 'free'
  /** Dots under the number, such as one for each job. */
  dots: number
  /** One more dot, in orange. */
  offer: boolean
  /** The same in words. */
  label: string
}

const MARKED = {
  job: { box: 'bg-sun', text: 'font-bold text-ink' },
  off: { box: 'bg-quiet', text: 'font-medium text-muted line-through' },
  free: { box: '', text: 'font-medium text-ink' },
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
  /** With `marks`, the month is that of `value`, and the page picks a day when it changes. */
  marks?: Record<string, DayMark>
  onMonth?: (month: string) => void
}) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const { many, marks } = props
  const first = props.first ?? addDays(today(), 1)
  const last = addDays(today(), MAX_DAYS_AHEAD)
  const [own, setOwn] = useState(monthOf(props.value ?? first))
  const month = props.onMonth && props.value ? monthOf(props.value) : own
  const setMonth = props.onMonth ?? setOwn

  const start = `${month}-01`
  const blanks = new Date(`${start}T12:00:00Z`).getUTCDay()
  const days: string[] = []
  for (let d = start; monthOf(d) === month; d = addDays(d, 1)) days.push(d)

  const name = formatDate(start, lang, { month: 'long', year: 'numeric' })

  return (
    <View className="gap-2 rounded-[26px] bg-white p-3.5">
      <View className="flex-row items-center justify-between">
        <Text aria-live="polite" className="flex-1 pl-2 font-title text-lg text-ink">
          {capital(name)}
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
          const mark = marks?.[day]
          const plain = mark && MARKED[mark.look]
          const on = many ? many.includes(day) : day === props.value
          return (
            <View key={day} className={`w-[14.28%] items-center ${marks ? 'py-0.5' : ''}`}>
              <Pressable
                role={many ? 'checkbox' : 'radio'}
                aria-checked={on}
                aria-disabled={!open}
                aria-label={[formatDate(day, lang), mark?.label].filter(Boolean).join(', ')}
                disabled={!open}
                onPress={() => props.onChange(day)}
                className={`h-11 w-11 items-center justify-center rounded-[15px] ${on ? 'bg-pick' : (plain?.box ?? '')} ${
                  marks && day === today() && !on ? 'border-2 border-ink' : ''
                } ${FOCUS}`}
              >
                <Text
                  className={`text-base ${on ? 'font-bold text-white' : !open ? 'font-body text-field' : (plain?.text ?? 'font-medium text-ink')}`}
                >
                  {Number(day.slice(8))}
                </Text>
                {mark && (mark.dots > 0 || mark.offer) && (
                  <View className="absolute bottom-1 flex-row gap-0.5" aria-hidden>
                    {Array.from({ length: Math.min(mark.dots, 4) }, (_, i) => (
                      <View key={i} className={`h-[5px] w-[5px] rounded-full ${on ? 'bg-sun' : 'bg-ink'}`} />
                    ))}
                    {mark.offer && <View className="h-[5px] w-[5px] rounded-full bg-express" />}
                  </View>
                )}
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}
