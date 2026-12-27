import { addDays, formatDate, formatMoney, today, weekStart } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  FOCUS,
  Field,
  Figure,
  Heading,
  Icon,
  Progress,
} from '@marketplace/mobile'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { type Income, useStrings } from '../data'

/** A private aim, kept on this device and never sent to us. */
const useGoal = create<{ cents: number; setCents(cents: number): void }>()(
  persist((set) => ({ cents: 0, setCents: (cents) => set({ cents }) }), {
    name: 'weekly-goal',
    storage: createJSONStorage(() => AsyncStorage),
  }),
)

const HEIGHT = 130

const currentWeek = () => weekStart(today())
const sumOf = (income: Income, week: string) =>
  income.filter((x) => weekStart(x.date) === week).reduce((sum, x) => sum + x.cents, 0)

/** This week against the goal. */
export function WeekGoal({ income }: { income: Income }) {
  const { lang, t } = useStrings()
  const { cents: goal, setCents } = useGoal()
  const [typed, setTyped] = useState<string | null>(null)
  const now = sumOf(income, currentWeek())
  const money = (cents: number) => formatMoney(cents, lang)
  const amount = Math.round(Number((typed ?? '').replace(',', '.').replace(/[$\s]/g, '')) * 100)
  const badAmount = !(amount >= 0 && amount < 10_000_000)
  return (
    <Card tone="sun">
      <View className="flex-row items-center justify-between gap-3">
        <Heading>{t.thisWeek}</Heading>
        <Icon name="target" size={24} />
      </View>
      <Figure size={46}>{money(now)}</Figure>
      {goal > 0 && (
        <>
          <Progress ink label={t.goal} value={now} max={goal} />
          <Body>
            {now >= goal ? t.goalReached(money(goal)) : t.goalLeft(money(goal - now), money(goal))}
          </Body>
        </>
      )}
      {typed === null ? (
        <Button
          small
          kind="white"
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
            kind="dark"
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
  )
}

/** The last eight weeks as bars. */
export function Weeks({ income }: { income: Income }) {
  const { lang, t } = useStrings()
  const goal = useGoal((s) => s.cents)
  const current = currentWeek()
  const [chosen, setChosen] = useState(current)
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(current, (i - 7) * 7)).map((start) => ({
    start,
    cents: sumOf(income, start),
  }))
  if (weeks.every((w) => w.cents === 0)) return null
  const shown = weeks.find((w) => w.start === chosen)
  const top = Math.max(goal, ...weeks.map((w) => w.cents), 1)
  const money = (cents: number) => formatMoney(cents, lang)
  const short = (date: string) => formatDate(date, lang, { month: 'short', day: 'numeric' })
  return (
    <Card>
      <Heading>{t.lastWeeks}</Heading>
      <Body>
        {t.weekOf(short(chosen))}
        {lang === 'fr' ? ' : ' : ': '}
        <Text className="font-bold">{money(shown?.cents ?? 0)}</Text>
      </Body>
      <View>
        <View className="flex-row items-end gap-2 border-b-2 border-line" style={{ height: HEIGHT }}>
          {weeks.map((week) => (
            <Pressable
              key={week.start}
              role="button"
              aria-pressed={week.start === chosen}
              aria-label={`${t.weekOf(short(week.start))}, ${money(week.cents)}`}
              onPress={() => setChosen(week.start)}
              onHoverIn={() => setChosen(week.start)}
              className={`h-full flex-1 justify-end ${FOCUS}`}
            >
              <View
                className={`rounded-t-[9px] ${week.start === chosen ? 'bg-ink' : 'bg-[#B4C1D8]'}`}
                style={{ height: Math.round((week.cents / top) * (HEIGHT - 14)) }}
              />
            </Pressable>
          ))}
          {goal > 0 && (
            <View
              className="absolute left-0 right-0 border-t-2 border-dashed border-brand"
              style={{ bottom: Math.round((goal / top) * (HEIGHT - 14)), pointerEvents: 'none' }}
            />
          )}
        </View>
        <View className="flex-row justify-between pt-1.5" aria-hidden>
          <Text className="font-body text-[13px] text-muted">{short(weeks[0]?.start ?? current)}</Text>
          <Text className="font-body text-[13px] text-muted">{t.thisWeek}</Text>
        </View>
      </View>
      <Body muted small>
        {goal > 0 && `${t.goalLine(money(goal))} `}
        {t.lastWeeksHelp}
      </Body>
    </Card>
  )
}
