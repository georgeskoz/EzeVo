import { type CleanerAvailability, type Lang, WINDOWS, formatWindow, isOpen } from '@marketplace/core'
import { Body, Button, Check, Heading, nameOf, useCatalogue } from '@marketplace/mobile'
import { useState } from 'react'
import { View } from 'react-native'
import { useCities, useStrings } from '../data'
import { Chips } from './Chips'

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

/** Areas of the first city, and of any other city once it is opened. */
export function AreaChoice(props: { areas: string[]; onChange: (areas: string[]) => void }) {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const cities = useCities()
  const areasOf = (cityId: string) => catalogue.areas.filter((a) => a.city_id === cityId)
  const [opened, setOpened] = useState<string[]>(() =>
    cities
      .filter((city, i) => i === 0 || areasOf(city.id).some((a) => props.areas.includes(a.id)))
      .map((city) => city.id),
  )
  const others = cities.filter((city) => !opened.includes(city.id))
  const cityName = (city: (typeof cities)[number]) =>
    isOpen(city.status) ? nameOf(city, lang) : t.opensSoon(nameOf(city, lang))
  return (
    <>
      {cities
        .filter((city) => opened.includes(city.id))
        .map((city) => (
          <View key={city.id} className="gap-2.5">
            <Heading>{cityName(city)}</Heading>
            <Chips
              label={nameOf(city, lang)}
              items={areasOf(city.id).map((area) => ({
                id: area.id,
                label: nameOf(area, lang),
                on: props.areas.includes(area.id),
                onPress: () => props.onChange(toggle(props.areas, area.id)),
              }))}
            />
          </View>
        ))}
      {others.length > 0 && (
        <View className="gap-2.5">
          <Heading>{t.otherCities}</Heading>
          {others.map((city) => (
            <Button
              key={city.id}
              kind="plain"
              label={cityName(city)}
              onPress={() => setOpened([...opened, city.id])}
            />
          ))}
        </View>
      )}
    </>
  )
}

const WEEK = [1, 2, 3, 4, 5, 6, 0]
const inOrder = (numbers: number[]) => [...new Set(numbers)]
const every = (days: number[], hours: number[]) => days.flatMap((d) => hours.map((h) => d * 100 + h))

/** Days, then the same times on each of them. Anyone who needs it can set each day apart. */
export function HoursChoice(props: { slots: number[]; onChange: (slots: number[]) => void }) {
  const { lang, t } = useStrings()
  const { slots } = props
  const [days, setDays] = useState(() => inOrder(slots.map((s) => Math.floor(s / 100))))
  const [hours, setHours] = useState(() => inOrder(slots.map((s) => s % 100)))
  const [apart, setApart] = useState(days.length * hours.length !== slots.length)

  const choose = (newDays: number[], newHours: number[]) => {
    setDays(newDays)
    setHours(newHours)
    props.onChange(every(newDays, newHours))
  }

  if (apart) {
    return (
      <>
        {WEEK.map((day) => (
          <View key={day} className="gap-2">
            <Heading>{t.days[day]}</Heading>
            <Chips
              label={t.days[day] ?? ''}
              items={WINDOWS.map((hour) => {
                const slot = day * 100 + hour
                return {
                  id: slot,
                  label: formatWindow(hour, lang),
                  name: `${t.days[day]}, ${formatWindow(hour, lang)}`,
                  on: slots.includes(slot),
                  onPress: () => props.onChange(toggle(slots, slot)),
                }
              })}
            />
          </View>
        ))}
        <Button
          kind="plain"
          label={t.sameTimes}
          onPress={() => {
            choose(
              inOrder(slots.map((s) => Math.floor(s / 100))),
              inOrder(slots.map((s) => s % 100)),
            )
            setApart(false)
          }}
        />
      </>
    )
  }
  return (
    <>
      <View className="gap-2.5">
        <Heading>{t.whichDays}</Heading>
        <Chips
          label={t.whichDays}
          items={WEEK.map((day) => ({
            id: day,
            label: (t.days[day] ?? '').slice(0, 3),
            name: t.days[day],
            on: days.includes(day),
            onPress: () => choose(toggle(days, day), hours),
          }))}
        />
      </View>
      <View className="gap-2.5">
        <Heading>{t.whichTimes}</Heading>
        <Chips
          label={t.whichTimes}
          items={WINDOWS.map((hour) => ({
            id: hour,
            label: formatWindow(hour, lang),
            on: hours.includes(hour),
            onPress: () => choose(days, toggle(hours, hour)),
          }))}
        />
        <Body muted>{t.sameTimesHelp}</Body>
      </View>
      <Button kind="plain" label={t.timesApart} onPress={() => setApart(true)} />
    </>
  )
}

type Kit = Pick<CleanerAvailability, 'languages' | 'has_supplies'>

export function KitChoice(props: { kit: Kit; onChange: (kit: Kit) => void }) {
  const { t } = useStrings()
  const { kit } = props
  return (
    <>
      <View className="gap-2.5">
        <Heading>{t.whichLanguages}</Heading>
        <Chips
          label={t.whichLanguages}
          items={(['en', 'fr'] as Lang[]).map((l) => ({
            id: l,
            label: t.languages[l],
            on: kit.languages.includes(l),
            onPress: () => props.onChange({ ...kit, languages: toggle(kit.languages, l) }),
          }))}
        />
      </View>
      <View className="gap-1">
        <Heading>{t.supplies}</Heading>
        <Check
          label={t.bringSupplies}
          checked={kit.has_supplies}
          onChange={(has_supplies) => props.onChange({ ...kit, has_supplies })}
        />
        <Body muted>{t.bringSuppliesHelp}</Body>
      </View>
    </>
  )
}
