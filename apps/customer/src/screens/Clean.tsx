import {
  CLEAN_TYPES,
  EXTRAS,
  formatHours,
  formatMoney,
  settingValue,
} from '@marketplace/core'
import {
  Body,
  Button,
  Check,
  Choices,
  Heading,
  Screen,
  useCatalogue,
} from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { useQuote } from '../data'
import type { ScreenProps } from '../navigation'
import { useDraft, usePreferences, useStrings } from '../store'

export function PriceSoFar() {
  const { lang, t } = useStrings()
  const quote = useQuote()
  return (
    <View className="flex-row items-end justify-between" aria-live="polite">
      <View>
        <Text className="font-body text-sm text-muted">{t.beforeTax}</Text>
        <Text className="font-display text-[32px] leading-10 text-ink">
          {formatMoney(quote.subtotal, lang)}
        </Text>
      </View>
      <Text className="pb-1.5 font-body text-base text-muted">
        {t.about(formatHours(quote.minutes, lang))}
      </Text>
    </View>
  )
}

export function CleanScreen({ navigation }: ScreenProps<'Clean'>) {
  const { lang, t } = useStrings()
  const { draft, update, setBedrooms, setCleanType } = useDraft()
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)

  return (
    <Screen
      title={t.yourClean}
      step={t.stepOf(1, 3)}
      onBack={navigation.goBack}
      footer={
        <>
          <PriceSoFar />
          <Button label={t.chooseTime} onPress={() => navigation.navigate('Time')} />
        </>
      }
    >
      <Choices
        label={t.bedrooms}
        columns={4}
        value={draft.bedrooms}
        onChange={setBedrooms}
        options={t.bedroomOptions.map((label, i) => ({ value: i + 1, label }))}
      />
      <Choices
        label={t.bathrooms}
        columns={3}
        value={draft.bathrooms}
        onChange={(bathrooms) => update({ bathrooms })}
        options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
      />
      <View className="gap-3">
        <Choices
          label={t.typeOfClean}
          columns={3}
          value={draft.cleanType}
          onChange={setCleanType}
          options={CLEAN_TYPES.map((value) => ({ value, label: t.types[value] }))}
        />
        <View className="gap-0.5" aria-live="polite">
          <Text className="font-semibold text-[15px] text-ink">{t.included}</Text>
          <Body muted>{t.includes[draft.cleanType]}</Body>
        </View>
      </View>
      <View className="gap-2.5">
        <Heading>{t.extrasTitle}</Heading>
        <View className="rounded-2xl border border-line bg-white px-4 py-1">
          {EXTRAS.map((extra) => (
            <Check
              key={extra}
              label={t.extras[extra]}
              detail={`+${formatMoney(settingValue(catalogue.settings, `extra_${extra}`, cityId), lang)}`}
              checked={draft.extras.includes(extra)}
              onChange={(on) =>
                update({
                  extras: on ? [...draft.extras, extra] : draft.extras.filter((e) => e !== extra),
                })
              }
            />
          ))}
        </View>
      </View>
      <Body muted>{t.notIncluded}</Body>
    </Screen>
  )
}
