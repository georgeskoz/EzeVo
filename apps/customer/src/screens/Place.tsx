import {
  ACCESS_METHODS,
  HOME_TYPES,
  cityForPostalCode,
  isOpen,
  normalizePhone,
  normalizePostalCode,
  serviceStatus,
} from '@marketplace/core'
import {
  Button,
  Card,
  Choices,
  Field,
  PleaseCheck,
  Rule,
  Screen,
  Toggle,
  nameOf,
  useCatalogue,
  useRoomy,
  useUser,
} from '@marketplace/mobile'
import { useState } from 'react'
import { View } from 'react-native'
import { useBookingsQuery } from '../data'
import type { ScreenProps } from '../navigation'
import { homeFrom, useDraft, usePreferences, useStrings } from '../store'
import { PlaceLine } from '../ui/PlaceLine'
import { PriceSoFar } from '../ui/PriceSoFar'

export function PlaceScreen({ navigation }: ScreenProps<'Place'>) {
  const { lang, t } = useStrings()
  const { cityId, setCity } = usePreferences()
  const { draft, update } = useDraft()
  const catalogue = useCatalogue()
  const latest = useBookingsQuery(useUser()).data?.[0]
  const roomy = useRoomy()
  const [tried, setTried] = useState(false)
  const [movedTo, setMovedTo] = useState<string | null>(null)

  const postalCode = normalizePostalCode(draft.postalCode)
  const foundCity = catalogue.cities.find(
    (c) => postalCode && c.id === cityForPostalCode(catalogue, postalCode),
  )
  const cityOpen = foundCity && isOpen(serviceStatus(catalogue, 'home_cleaning', foundCity.id))
  const { accessMethod } = draft
  const needsCode = accessMethod === 'lockbox' || accessMethod === 'door_code'
  const isMove = draft.cleanType === 'move'

  const postalError = postalCode
    ? !foundCity
      ? t.postalNotServed
      : !cityOpen && t.postalSoon(nameOf(foundCity, lang))
    : tried && t.postalInvalid
  const errors = {
    street: draft.street.trim().length < 3 && t.required,
    postalCode: postalError || (!postalCode && t.postalInvalid),
    accessCode: needsCode && !draft.accessCode.trim() && t.required,
    name: !draft.name.trim() && t.required,
    phone: !normalizePhone(draft.phone) && t.phoneInvalid,
  }
  const show = (error: string | false) => tried && error

  // The address decides the city, and so the price and the tax.
  function changePostalCode(text: string) {
    update({ postalCode: text })
    setMovedTo(null)
    const code = normalizePostalCode(text)
    const next = code && cityForPostalCode(catalogue, code)
    if (next && next !== cityId && isOpen(serviceStatus(catalogue, 'home_cleaning', next))) {
      setCity(next)
      setMovedTo(next)
    }
  }

  function next() {
    setTried(true)
    if (!Object.values(errors).some(Boolean)) navigation.navigate(isMove ? 'Photos' : 'Review')
  }

  const movedCity = catalogue.cities.find((c) => c.id === movedTo)

  return (
    <Screen
      title={t.yourHome}
      step={t.stepOf(3, 4)}
      bars={[3, 4]}
      onBack={navigation.goBack}
      asideTone="brand"
      footer={
        <>
          <PriceSoFar />
          {tried && (
            <PleaseCheck
              fields={[
                !!errors.street && t.street,
                !!errors.postalCode && t.postalCode,
                needsCode && !!errors.accessCode && t.accessCode[accessMethod],
                !!errors.name && t.name,
                !!errors.phone && t.phone,
              ]}
            />
          )}
          <Button
            kind={roomy ? 'sun' : 'primary'}
            label={isMove ? t.next : t.review}
            onPress={next}
          />
        </>
      }
    >
      {latest && !draft.street && (
        <Button
          small
          kind="plain"
          icon="repeat"
          label={t.sameDetails}
          onPress={() => {
            update(homeFrom(latest))
            changePostalCode(latest.postal_code)
          }}
        />
      )}
      <PlaceLine onChange={() => navigation.navigate('City')} />
      <View className="gap-2.5">
        <Field
          label={t.street}
          value={draft.street}
          onChangeText={(street) => update({ street })}
          autoComplete="street-address"
          maxLength={200}
          error={show(errors.street)}
        />
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <Field
              label={t.unit}
              value={draft.unit}
              onChangeText={(unit) => update({ unit })}
              maxLength={20}
            />
          </View>
          <View className="flex-[2]">
            <Field
              label={t.postalCode}
              value={draft.postalCode}
              onChangeText={changePostalCode}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="postal-code"
              maxLength={7}
              error={postalError}
              help={movedCity && t.postalMoved(nameOf(movedCity, lang))}
            />
          </View>
        </View>
      </View>
      <Choices
        label={t.homeType}
        columns={3}
        value={draft.homeType}
        onChange={(homeType) => update({ homeType })}
        options={HOME_TYPES.map((value) => ({ value, label: t.homeTypes[value] }))}
      />
      <View className="gap-3">
        <Choices
          label={t.access}
          columns={2}
          value={accessMethod}
          onChange={(accessMethod) => update({ accessMethod, accessCode: '' })}
          options={ACCESS_METHODS.map((value) => ({ value, label: t.accessMethods[value] }))}
        />
        {needsCode && (
          <Field
            label={t.accessCode[accessMethod]}
            value={draft.accessCode}
            onChangeText={(accessCode) => update({ accessCode })}
            autoComplete="off"
            maxLength={60}
            help={t.accessNote}
            error={show(errors.accessCode)}
          />
        )}
      </View>
      <Card>
        <Toggle
          label={t.pets}
          checked={draft.hasPets}
          onChange={(hasPets) => update({ hasPets })}
        />
        <Rule />
        <Toggle
          label={t.supplies}
          checked={draft.hasSupplies}
          onChange={(hasSupplies) => update({ hasSupplies })}
        />
        <Rule />
        <Toggle
          label={t.photoConsent}
          checked={draft.photoConsent}
          onChange={(photoConsent) => update({ photoConsent })}
        />
      </Card>
      <Field
        label={t.notes}
        value={draft.notes}
        onChangeText={(notes) => update({ notes })}
        multiline
        maxLength={1000}
      />
      <View className="gap-2.5">
        <Field
          label={t.name}
          value={draft.name}
          onChangeText={(name) => update({ name })}
          autoComplete="name"
          maxLength={120}
          error={show(errors.name)}
        />
        <Field
          label={t.phone}
          value={draft.phone}
          onChangeText={(phone) => update({ phone })}
          autoComplete="tel"
          keyboardType="phone-pad"
          help={t.phoneHelp}
          error={show(errors.phone)}
        />
      </View>
    </Screen>
  )
}
