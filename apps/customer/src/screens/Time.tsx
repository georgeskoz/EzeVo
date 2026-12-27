import { FREQUENCIES, WINDOWS, formatWindow, settingValue } from '@marketplace/core'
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
import { useMyCleaners } from '../data'
import type { ScreenProps } from '../navigation'
import { useDraft, usePreferences, useStrings } from '../store'
import { PriceSoFar } from '../ui/PriceSoFar'

export function TimeScreen({ navigation }: ScreenProps<'Time'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const { draft, update } = useDraft()
  const { settings } = useCatalogue()
  const cleaners = useMyCleaners(useUser())?.slice(0, 3) ?? []
  const asked = cleaners.find((c) => c.id === draft.cleanerId)
  const roomy = useRoomy()
  const [tried, setTried] = useState(false)
  const missing = tried && !draft.visitDate && t.dateRequired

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
          <ErrorText>{missing}</ErrorText>
          <Button
            kind={roomy ? 'sun' : 'primary'}
            label={t.next}
            onPress={() => {
              setTried(true)
              if (draft.visitDate) navigation.navigate('Place')
            }}
          />
        </>
      }
    >
      <Calendar label={t.date} value={draft.visitDate} onChange={(visitDate) => update({ visitDate })} />
      <Choices
        label={t.arrivalWindow}
        columns={2}
        value={draft.windowStart}
        onChange={(windowStart) => update({ windowStart })}
        options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
      />
      {cleaners.length > 0 && (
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
      {draft.cleanType !== 'move' && (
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
      )}
    </Screen>
  )
}
