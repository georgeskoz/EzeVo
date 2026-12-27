import { type Cleaner, formatHour, settingValue } from '@marketplace/core'
import {
  Card,
  ErrorText,
  Heading,
  K,
  Rule,
  Tile,
  Toggle,
  api,
  errorText,
  useCatalogue,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'
import { refreshCleaner, refreshWork, useStrings } from '../data'

/** What the higher rate is and when it starts, in the city of this area. */
export function useAfterHours(areaId?: string) {
  const { lang, t } = useStrings()
  const { areas, cities, settings } = useCatalogue()
  const cityId = areas.find((a) => a.id === areaId)?.city_id ?? cities[0]?.id ?? ''
  const setting = (key: string) => settingValue(settings, key, cityId)
  return t.afterHoursHelp(
    formatHour(setting('after_hours_start'), lang),
    formatHour(setting('after_hours_end'), lang),
    t.afterHoursRate(setting('after_hours_rate')),
  )
}

/** Jobs for today, and jobs in the evening or at night. Both are off until someone wants them. */
export function ExtraWork({ cleaner }: { cleaner: Cleaner }) {
  const { t } = useStrings()
  const afterHours = useAfterHours(cleaner.areas[0])
  const save = useMutation({
    mutationFn: (on: { express: boolean; evening: boolean }) =>
      api.setExtraWork(on.express, on.evening),
    onSettled: () => Promise.all([refreshCleaner(), refreshWork()]),
  })
  // What was just tapped shows at once.
  const { express, evening } = save.isPending
    ? save.variables
    : { express: cleaner.takes_express, evening: cleaner.takes_after_hours }
  const set = (on: Partial<typeof save.variables>) => {
    if (!save.isPending) save.mutate({ express, evening, ...on })
  }
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="bolt" bg={K.express} color={K.ink} />
        <View className="flex-1">
          <Heading>{t.extraWork}</Heading>
        </View>
      </View>
      <Toggle
        label={t.takeExpress}
        help={t.takeExpressHelp}
        checked={express}
        onChange={(on) => set({ express: on })}
      />
      <Rule />
      <Toggle
        label={t.takeAfterHours}
        help={afterHours}
        checked={evening}
        onChange={(on) => set({ evening: on })}
      />
      <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
    </Card>
  )
}
