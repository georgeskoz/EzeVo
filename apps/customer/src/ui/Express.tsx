import {
  afterHoursMinutes,
  currentHour,
  formatHour,
  formatMoney,
  isAfterHours,
  settingValue,
} from '@marketplace/core'
import { Body, Card, FOCUS, Icon, type IconName, K, Tile, useCatalogue } from '@marketplace/mobile'
import { Pressable, Text, View } from 'react-native'
import { quoteDraft } from '../data'
import { useDraft, usePreferences, useStrings } from '../store'

/** What another hour adds to the daytime price of this clean, before tax, as "+$25". */
export function useExtra() {
  const { lang } = useStrings()
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const draft = useDraft((s) => s.draft)
  const price = (time: { windowStart: number; express: boolean; asap: boolean }) =>
    quoteDraft(catalogue, { ...draft, ...time }, cityId).subtotal
  const usual = price({ windowStart: 9, express: false, asap: false })
  return (time: Parameters<typeof price>[0]) => {
    const extra = price(time) - usual
    return extra > 0 ? formatMoney(extra, lang) : undefined
  }
}

/** Plan ahead, or have someone come today. */
export function WhenTiles() {
  const { t } = useStrings()
  const { draft, update } = useDraft()
  const extra = useExtra()({ windowStart: 9, express: true, asap: true })
  const tiles: { express: boolean; icon: IconName; title: string; text: string }[] = [
    { express: false, icon: 'calendar', title: t.planAhead, text: t.planAheadText },
    {
      express: true,
      icon: 'bolt',
      title: t.express,
      text: extra ? t.expressFor(extra) : t.expressToday,
    },
  ]
  return (
    <View role="radiogroup" aria-label={t.whenTitle} className="flex-row gap-2.5">
      {tiles.map(({ express, icon, title, text }) => {
        const on = draft.express === express
        const edge = !on ? 'border-transparent' : express ? 'border-ink' : 'border-brand'
        return (
          <Pressable
            key={title}
            role="radio"
            aria-checked={on}
            onPress={() => update({ express, asap: true })}
            className={`min-h-[128px] flex-1 justify-between gap-3 rounded-[26px] border-[3px] p-3.5 ${edge} ${express ? 'bg-express' : 'bg-white'} ${FOCUS}`}
          >
            <View className="flex-row items-center justify-between">
              <Icon name={icon} size={28} color={express ? K.ink : K.brand} />
              <View
                className={`h-7 w-7 items-center justify-center rounded-full ${on ? (express ? 'bg-ink' : 'bg-brand') : ''}`}
              >
                {on && <Icon name="check" size={18} color={K.white} weight={3} />}
              </View>
            </View>
            <View className="gap-0.5">
              <Text className="font-bold text-lg leading-[22px] text-ink">{title}</Text>
              <Text className="font-medium text-sm leading-[18px] text-ink">{text}</Text>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

/** How Express finds someone. */
export function ExpressInfo() {
  const { t } = useStrings()
  const icons: IconName[] = ['bolt', 'user', 'shield']
  return (
    <Card>
      {t.expressHow.map((text, i) => (
        <View key={text} className="flex-row items-center gap-3">
          <Tile name={icons[i] ?? 'check'} size={40} bg={K.express} color={K.ink} />
          <View className="flex-1">
            <Body>{text}</Body>
          </View>
        </View>
      ))}
    </Card>
  )
}

/** The rule about evenings, in one sentence. */
export function useAfterHoursRule() {
  const { lang, t } = useStrings()
  const { settings } = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const setting = (key: string) => settingValue(settings, key, cityId)
  return t.afterHoursRule(
    formatHour(setting('after_hours_start'), lang),
    formatHour(setting('after_hours_end'), lang),
    t.afterHoursRate(setting('after_hours_rate')),
  )
}

/** Said when the chosen hour costs more than the day. */
export function AfterHoursNote({ start, minutes }: { start: number; minutes: number }) {
  const { settings } = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const rule = useAfterHoursRule()
  const { t } = useStrings()
  if (afterHoursMinutes(settings, cityId, start, minutes) === 0) return null
  return (
    <Body muted small>
      {rule} {!isAfterHours(settings, cityId, start) && t.afterHoursPart}
    </Body>
  )
}

/** The arrival windows still to come today. */
export const laterToday = (windows: number[]) => windows.filter((w) => w > currentHour())
