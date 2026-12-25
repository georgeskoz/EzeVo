import { type CleanerAvailability, type Lang, WINDOWS, formatWindow, isOpen } from '@marketplace/core'
import {
  Body,
  Button,
  Check,
  ErrorText,
  Heading,
  Loading,
  Screen,
  api,
  errorText,
  nameOf,
  useCatalogue,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { refreshCleaner, useCities, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

const toggle = <T,>(list: T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((x) => x !== item)

const slotsOn = (days: readonly number[]) =>
  days.flatMap((day) => WINDOWS.map((hour) => day * 100 + hour))

const QUICK = [
  { id: 'all', days: [1, 2, 3, 4, 5, 6, 0] },
  { id: 'week', days: [1, 2, 3, 4, 5] },
  { id: 'weekend', days: [6, 0] },
  { id: 'none', days: [] },
] as const

function AvailabilityForm(props: { start: CleanerAvailability; onDone: () => void }) {
  const { lang, t } = useStrings()
  const { areas } = useCatalogue()
  const cities = useCities()
  const [form, setForm] = useState(props.start)
  const [tried, setTried] = useState(false)
  const set = (values: Partial<CleanerAvailability>) => setForm({ ...form, ...values })
  const save = useMutation({
    mutationFn: () => api.saveCleanerAvailability(form),
    onSuccess: async () => {
      await refreshCleaner()
      props.onDone()
    },
  })
  const problem =
    (!form.areas.length && t.chooseArea) ||
    (!form.slots.length && t.chooseTime) ||
    (!form.languages.length && t.chooseLanguage)

  return (
    <Screen
      title={t.availability}
      onBack={props.onDone}
      footer={
        <>
          <ErrorText>{(tried && problem) || (save.error && errorText(save.error, t))}</ErrorText>
          <Button
            label={t.save}
            busy={save.isPending}
            onPress={() => {
              setTried(true)
              if (!problem) save.mutate()
            }}
          />
        </>
      }
    >
      <View className="gap-3">
        <Heading>{t.whereWork}</Heading>
        {cities.map((city) => (
          <View key={city.id}>
            <Body muted>
              {isOpen(city.status) ? nameOf(city, lang) : t.opensSoon(nameOf(city, lang))}
            </Body>
            {areas
              .filter((a) => a.city_id === city.id)
              .map((a) => (
                <Check
                  key={a.id}
                  label={nameOf(a, lang)}
                  checked={form.areas.includes(a.id)}
                  onChange={(on) => set({ areas: toggle(form.areas, a.id, on) })}
                />
              ))}
          </View>
        ))}
      </View>
      <View className="gap-3">
        <Heading>{t.whenWork}</Heading>
        <Body muted>{t.whenHelp}</Body>
        <View className="flex-row flex-wrap gap-2">
          {QUICK.map(({ id, days }) => (
            <Pressable
              key={id}
              role="button"
              onPress={() => set({ slots: slotsOn(days) })}
              className="min-h-[44px] justify-center rounded-full border border-line bg-white px-4 active:bg-ground"
            >
              <Text className="font-semibold text-[15px] text-brand">{t.quickTimes[id]}</Text>
            </Pressable>
          ))}
        </View>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => (
          <View key={day} className="gap-1.5">
            <Text className="font-semibold text-base text-ink">{t.days[day]}</Text>
            <View className="-m-1 flex-row flex-wrap">
              {WINDOWS.map((hour) => {
                const slot = day * 100 + hour
                const on = form.slots.includes(slot)
                const label = formatWindow(hour, lang)
                return (
                  <View key={hour} className="w-1/2 p-1">
                    <Pressable
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`${t.days[day]}, ${label}`}
                      onPress={() => set({ slots: toggle(form.slots, slot, !on) })}
                      className={`min-h-[44px] items-center justify-center rounded-xl border-2 ${
                        on ? 'border-brand bg-brand-soft' : 'border-line bg-white'
                      }`}
                    >
                      <Text
                        className={`text-[15px] text-ink ${on ? 'font-bold' : 'font-medium'}`}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  </View>
                )
              })}
            </View>
          </View>
        ))}
      </View>
      <View>
        <Heading>{t.whichLanguages}</Heading>
        {(['en', 'fr'] as Lang[]).map((l) => (
          <Check
            key={l}
            label={t.languages[l]}
            checked={form.languages.includes(l)}
            onChange={(on) => set({ languages: toggle(form.languages, l, on) })}
          />
        ))}
      </View>
      <View>
        <Heading>{t.supplies}</Heading>
        <Check
          label={t.bringSupplies}
          checked={form.has_supplies}
          onChange={(has_supplies) => set({ has_supplies })}
        />
        <Body muted>{t.bringSuppliesHelp}</Body>
      </View>
    </Screen>
  )
}

export function AvailabilityScreen({ navigation }: ScreenProps<'Availability'>) {
  const cleaner = useCleaner()
  if (!cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  const { areas, slots, languages, has_supplies } = cleaner
  return (
    <AvailabilityForm
      start={{ areas, slots, languages, has_supplies }}
      onDone={navigation.goBack}
    />
  )
}
