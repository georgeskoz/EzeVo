import { CLEAN_TYPES, EXTRAS, type Extra, formatMoney, settingValue } from '@marketplace/core'
import {
  Body,
  Button,
  Check,
  Choices,
  Heading,
  type IconName,
  Note,
  Screen,
  useCatalogue,
  useRoomy,
} from '@marketplace/mobile'
import { View } from 'react-native'
import type { ScreenProps } from '../navigation'
import { useDraft, usePreferences, useStrings } from '../store'
import { PlaceLine } from '../ui/PlaceLine'
import { PriceSoFar } from '../ui/PriceSoFar'

const ICONS: Record<Extra, IconName> = {
  oven: 'oven',
  fridge: 'fridge',
  cabinets: 'cabinet',
  windows: 'window',
}

export function CleanScreen({ navigation }: ScreenProps<'Clean'>) {
  const { lang, t } = useStrings()
  const { draft, update, setBedrooms, setCleanType } = useDraft()
  const catalogue = useCatalogue()
  const cityId = usePreferences((s) => s.cityId)
  const roomy = useRoomy()

  return (
    <Screen
      title={t.yourClean}
      step={t.stepOf(1, 4)}
      bars={[1, 4]}
      onBack={navigation.goBack}
      asideTone="brand"
      footer={
        <>
          <PriceSoFar />
          <Button
            kind={roomy ? 'sun' : 'primary'}
            label={t.chooseTime}
            onPress={() => navigation.navigate('Time')}
          />
        </>
      }
    >
      <PlaceLine onChange={() => navigation.navigate('City')} />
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
        <View aria-live="polite">
          <Note icon="sparkle">
            <Body strong>{t.included}</Body>
            <Body>{t.includes[draft.cleanType]}</Body>
          </Note>
        </View>
      </View>
      <View className="gap-2.5">
        <Heading>{t.extrasTitle}</Heading>
        <View className="rounded-[26px] bg-white px-[18px] py-1.5">
          {EXTRAS.map((extra, i) => (
            <View key={extra} className={i ? 'border-t border-line' : ''}>
              <Check
                icon={ICONS[extra]}
                label={t.extras[extra]}
                detail={`+${formatMoney(settingValue(catalogue.settings, `extra_${extra}`, cityId), lang)}`}
                checked={draft.extras.includes(extra)}
                onChange={(on) =>
                  update({
                    extras: on ? [...draft.extras, extra] : draft.extras.filter((e) => e !== extra),
                  })
                }
              />
            </View>
          ))}
        </View>
      </View>
      <Body muted small>
        {t.notIncluded}
      </Body>
    </Screen>
  )
}
