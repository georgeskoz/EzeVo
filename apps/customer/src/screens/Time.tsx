import { FREQUENCIES, formatWindow, settingValue } from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  Choices,
  ErrorText,
  Screen,
  useCatalogue,
  useRoomy,
  useUser,
} from '@marketplace/mobile'
import { useState } from 'react'
import { View } from 'react-native'
import { timeOf, useMyCleaners, useQuote, useRepeats } from '../data'
import type { ScreenProps } from '../navigation'
import { WINDOWS, useDraft, usePreferences, useStrings } from '../store'
import { AfterHoursNote, ExpressInfo, WhenTiles, laterToday, useExtra } from '../ui/Express'
import { PriceSoFar } from '../ui/PriceSoFar'

export function TimeScreen({ navigation }: ScreenProps<'Time'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const { draft, update } = useDraft()
  const { settings } = useCatalogue()
  const repeats = useRepeats()
  const cleaners = useMyCleaners(useUser())?.slice(0, 3) ?? []
  const asked = cleaners.find((c) => c.id === draft.cleanerId)
  const roomy = useRoomy()
  const [tried, setTried] = useState(false)
  const { express } = draft
  const ready = express || !!draft.visitDate
  const extra = useExtra()
  const more = (...time: Parameters<typeof extra>) => {
    const amount = extra(...time)
    return amount && `+${amount}`
  }
  const time = timeOf(draft)
  const evening = <AfterHoursNote start={time.window_start} minutes={useQuote().minutes} />

  return (
    <Screen
      title={t.dayAndTime}
      step={t.stepOf(2, 4)}
      bars={[2, 4]}
      onBack={navigation.goBack}
      asideTone="brand"
      footer={
        <>
          <PriceSoFar />
          <ErrorText>{tried && !ready && t.dateRequired}</ErrorText>
          <Button
            kind={express ? 'express' : roomy ? 'sun' : 'primary'}
            label={t.next}
            onPress={() => {
              setTried(true)
              if (ready) navigation.navigate('Place')
            }}
          />
        </>
      }
    >
      <WhenTiles />
      {express ? (
        <>
          <View className="gap-2.5">
            <Choices
              label={t.whenToday}
              columns={2}
              value={time.asap ? 0 : time.window_start}
              onChange={(value) =>
                update(value ? { asap: false, windowStart: value } : { asap: true })
              }
              options={[
                {
                  value: 0,
                  label: t.asap,
                  detail: more({ express, asap: true, windowStart: 9 }),
                  wide: true,
                },
                ...laterToday(WINDOWS).map((value) => ({
                  value,
                  label: formatWindow(value, lang),
                  detail: more({ express, asap: false, windowStart: value }),
                })),
              ]}
            />
            {evening}
          </View>
          <ExpressInfo />
        </>
      ) : (
        <>
          <Calendar
            label={t.date}
            value={draft.visitDate}
            onChange={(visitDate) => update({ visitDate })}
          />
          <View className="gap-2.5">
            <Choices
              label={t.arrivalWindow}
              columns={2}
              value={draft.windowStart}
              onChange={(windowStart) => update({ windowStart })}
              options={WINDOWS.map((value) => ({
                value,
                label: formatWindow(value, lang),
                detail: more({ express, asap: false, windowStart: value }),
              }))}
            />
            {evening}
          </View>
        </>
      )}
      {!express && cleaners.length > 0 && (
        <View className="gap-2.5">
          <Choices
            label={t.whoComes}
            columns={1}
            value={asked?.id ?? ''}
            onChange={(id) => update({ cleanerId: id || null })}
            options={[
              { value: '', label: t.anyone },
              ...cleaners.map((c) => ({
                value: c.id,
                label: t.askFirst(c.name),
                detail: t.visits(c.visits),
              })),
            ]}
          />
          {asked && (
            <Body muted small>
              {t.askFirstHelp(asked.name)}
            </Body>
          )}
        </View>
      )}
      {!express && draft.cleanType !== 'move' && (
        <View className="gap-2.5">
          <Choices
            label={t.howOften}
            columns={2}
            value={draft.frequency}
            onChange={(frequency) => update({ frequency })}
            options={FREQUENCIES.map((value) => {
              const discount = value === 'once' ? 0 : settingValue(settings, `repeat_${value}`, cityId)
              return {
                value,
                label: t.frequencies[value],
                detail: discount > 0 ? t.repeatOffer(discount / 100) : undefined,
              }
            })}
          />
          {draft.frequency !== 'once' && (
            <Body muted small>
              {repeats?.automatic ? t.repeatTextAuto : t.repeatText}
            </Body>
          )}
        </View>
      )}
    </Screen>
  )
}
