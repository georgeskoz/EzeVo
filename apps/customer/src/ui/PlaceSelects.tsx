import {
  Icon,
  firstCityIn,
  nameOf,
  provinceName,
  provincesOf,
  useCatalogue,
} from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { usePreferences, useStrings } from '../store'

function Select(props: {
  label: string
  value: string
  onChange?: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="relative flex min-w-0 flex-1 flex-col gap-0.5 rounded-[20px] border-[1.5px] border-solid border-edge bg-white px-3.5 py-2.5 focus-within:border-brand focus-within:outline focus-within:outline-[3px] focus-within:outline-sun">
      <span className="font-semibold text-[13px] text-muted">{props.label}</span>
      <select
        value={props.value}
        onChange={(event) => props.onChange?.(event.target.value)}
        className="m-0 w-full cursor-pointer appearance-none text-ellipsis border-0 bg-transparent p-0 pr-5 font-bold text-base text-ink outline-none"
      >
        {props.children}
      </select>
      <span className="pointer-events-none absolute bottom-3.5 right-3">
        <Icon name="down" size={16} weight={2.6} />
      </span>
    </label>
  )
}

/** Country, then province, then city, on one line. For the website's home page. */
export function PlaceSelects() {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const { cityId, setCity } = usePreferences()
  const province = catalogue.cities.find((c) => c.id === cityId)?.province ?? 'ON'
  return (
    <div className="flex flex-col gap-2.5 min-[420px]:flex-row min-[420px]:flex-wrap">
      <Select label={t.country} value="CA">
        <option value="CA">{t.canada}</option>
        <option value="US" disabled>
          {t.unitedStates} ({t.soon})
        </option>
      </Select>
      <Select
        label={t.province}
        value={province}
        onChange={(next) => setCity(firstCityIn(catalogue, next))}
      >
        {provincesOf(catalogue).map((value) => (
          <option key={value} value={value}>
            {provinceName(value, t)}
          </option>
        ))}
      </Select>
      <Select label={t.city} value={cityId} onChange={setCity}>
        {catalogue.cities
          .filter((c) => c.province === province)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {nameOf(c, lang)}
            </option>
          ))}
      </Select>
    </div>
  )
}
