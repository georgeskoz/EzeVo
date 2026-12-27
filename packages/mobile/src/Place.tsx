import {
  type Catalogue,
  type Lang,
  formatPercent,
  isOpen,
  serviceStatus,
} from '@marketplace/core'
import { View } from 'react-native'
import { nameOf, useCatalogue } from './data'
import { useLanguage, useSharedStrings } from './language'
import type { SharedStrings } from './strings'
import { Choices } from './ui'

/** The provinces we have cities in, in the order of those cities. */
export const provincesOf = (catalogue: Catalogue) => [
  ...new Set(catalogue.cities.map((c) => c.province)),
]

export const provinceName = (province: string, t: SharedStrings) =>
  t.provinces[province] ?? province

/** "HST 13%", or "GST 5% + QST 9.975%" */
export const taxText = (catalogue: Catalogue, province: string, lang: Lang) =>
  catalogue.taxes
    .filter((tax) => tax.province === province)
    .sort((a, b) => a.sort - b.sort)
    .map((tax) => `${nameOf(tax, lang)} ${formatPercent(tax.rate / 1000, lang)}`)
    .join(' + ')

/** "Toronto, Ontario" */
export function usePlaceName() {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const { cities } = useCatalogue()
  return (cityId: string) => {
    const city = cities.find((c) => c.id === cityId)
    return city ? `${nameOf(city, lang)}, ${provinceName(city.province, t)}` : ''
  }
}

/** The city a province opens on: one where we work, if there is one. */
export function firstCityIn(catalogue: Catalogue, province: string): string {
  const cities = catalogue.cities.filter((c) => c.province === province)
  const open = cities.find((c) => isOpen(serviceStatus(catalogue, 'home_cleaning', c.id)))
  return (open ?? cities[0])?.id ?? ''
}

/** We only work in Canada so far. The other country is there to show what comes next. */
export function CountryChoice() {
  const t = useSharedStrings()
  return (
    <Choices
      label={t.country}
      columns={2}
      value="CA"
      onChange={() => {}}
      options={[
        { value: 'CA', label: t.canada },
        { value: 'US', label: t.unitedStates, detail: t.soon, soon: true },
      ]}
    />
  )
}

/** Country, then province, then city, because the province sets the tax. */
export function PlacePicker(props: {
  cityId: string
  onChange: (cityId: string) => void
  /** Customers see the tax. Cleaners do not pay it. */
  taxes?: boolean
}) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const catalogue = useCatalogue()
  const province = catalogue.cities.find((c) => c.id === props.cityId)?.province ?? 'ON'
  return (
    <View className="gap-6">
      <CountryChoice />
      <Choices
        label={t.province}
        columns={1}
        value={province}
        onChange={(next) => next !== province && props.onChange(firstCityIn(catalogue, next))}
        options={provincesOf(catalogue).map((value) => ({
          value,
          label: provinceName(value, t),
          detail: props.taxes ? taxText(catalogue, value, lang) : undefined,
        }))}
      />
      <Choices
        label={t.city}
        columns={2}
        value={props.cityId}
        onChange={props.onChange}
        options={catalogue.cities
          .filter((c) => c.province === province)
          .map((c) => ({
            value: c.id,
            label: nameOf(c, lang),
            detail: isOpen(serviceStatus(catalogue, 'home_cleaning', c.id)) ? undefined : t.soon,
          }))}
      />
    </View>
  )
}
