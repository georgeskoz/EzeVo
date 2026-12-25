import { addDays, formatDate, formatMoney, today, weekStart } from '@marketplace/core'
import { Body, Button, Card, Field, Heading, Progress } from '@marketplace/mobile'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { useStrings } from '../data'

/** A private aim, kept on this device and never sent to us. */
const useGoal = create<{ cents: number; setCents(cents: number): void }>()(
  persist((set) => ({ cents: 0, setCents: (cents) => set({ cents }) }), {
    name: 'weekly-goal',
    storage: createJSONStorage(() => AsyncStorage),
  }),
)

const HEIGHT = 112

/** This week against the goal, and the last eight weeks as bars. */
export function Weeks({ income }: { income: { date: string; cents: number }[] }) {
  const { lang, t } = useStrings()
  const { cents: goal, setCents } = useGoal()
  const [typed, setTyped] = useState<string | null>(null)
  const current = weekStart(today())
  const [chosen, setChosen] = useState(current)

  const weeks = Array.from({ length: 8 }, (_, i) => addDays(current, (i - 7) * 7)).map((start) => ({
    start,
    cents: income
      .filter((x) => weekStart(x.date) === start)
      .reduce((sum, x) => sum + x.cents, 0),
  }))
  const now = weeks.at(-1)?.cents ?? 0
  const shown = weeks.find((w) => w.start === chosen)
  const top = Math.max(goal, ...weeks.map((w) => w.cents), 1)
  const money = (cents: number) => formatMoney(cents, lang)
  const short = (date: string) => formatDate(date, lang, { month: 'short', day: 'numeric' })
  const amount = Math.round(Number((typed ?? '').replace(',', '.').replace(/[$\s]/g, '')) * 100)
  const badAmount = !(amount >= 0 && amount < 10_000_000)

  return (
    <>
      <Card>
        <Heading>{t.thisWeek}</Heading>
        <Text className="font-display text-[32px] leading-10 text-ink">{money(now)}</Text>
        {goal > 0 && (
          <>
            <Progress label={t.goal} value={now} max={goal} />
            <Body>
              {now >= goal ? t.goalReached(money(goal)) : t.goalLeft(money(goal - now), money(goal))}
            </Body>
          </>
        )}
        {typed === null ? (
          <Button
            kind="plain"
            label={goal > 0 ? t.goalChange : t.goalSet}
            onPress={() => setTyped(goal > 0 ? String(goal / 100) : '')}
          />
        ) : (
          <>
            <Field
              label={t.goal}
              help={t.goalHelp}
              value={typed}
              onChangeText={setTyped}
              keyboardType="decimal-pad"
              maxLength={8}
              autoFocus
              error={badAmount && t.amountInvalid}
            />
            <Button
              label={t.save}
              disabled={badAmount}
              onPress={() => {
                setCents(amount)
                setTyped(null)
              }}
            />
          </>
        )}
      </Card>
      {weeks.some((w) => w.cents > 0) && (
        <Card>
          <Heading>{t.lastWeeks}</Heading>
          <Body>
            {t.weekOf(short(chosen))}
            {lang === 'fr' ? ' : ' : ': '}
            {money(shown?.cents ?? 0)}
          </Body>
          <View>
            <View className="flex-row items-end border-b border-field" style={{ height: HEIGHT }}>
              {weeks.map((week) => (
                <Pressable
                  key={week.start}
                  role="button"
                  aria-pressed={week.start === chosen}
                  aria-label={`${t.weekOf(short(week.start))}, ${money(week.cents)}`}
                  onPress={() => setChosen(week.start)}
                  onHoverIn={() => setChosen(week.start)}
                  className="h-full flex-1 items-center justify-end web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-sun"
                >
                  <View
                    className={`w-5 rounded-t ${week.start === chosen ? 'bg-brand' : 'bg-field'}`}
                    style={{ height: Math.round((week.cents / top) * (HEIGHT - 8)) }}
                  />
                </Pressable>
              ))}
              {goal > 0 && (
                <View
                  className="absolute left-0 right-0 border-t-2 border-dashed border-ink"
                  style={{ bottom: Math.round((goal / top) * (HEIGHT - 8)), pointerEvents: 'none' }}
                />
              )}
            </View>
            <View className="flex-row justify-between pt-1" aria-hidden>
              <Text className="font-body text-[13px] text-muted">{short(weeks[0]?.start ?? current)}</Text>
              <Text className="font-body text-[13px] text-muted">{t.thisWeek}</Text>
            </View>
          </View>
          {goal > 0 && <Body muted>{t.goalLine(money(goal))}</Body>}
          <Body muted>{t.lastWeeksHelp}</Body>
        </Card>
      )}
    </>
  )
}
