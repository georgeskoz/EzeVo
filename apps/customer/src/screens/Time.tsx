import {
  ACCESS_METHODS,
  FREQUENCIES,
  HOME_TYPES,
  type Photo,
  WINDOWS,
  cityForPostalCode,
  formatWindow,
  isOpen,
  normalizePhone,
  normalizePostalCode,
  serviceStatus,
  settingValue,
} from '@marketplace/core'
import { randomUUID } from 'expo-crypto'
import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { Image, Pressable, Text, View } from 'react-native'
import { nameOf, useCatalogue } from '../data'
import type { ScreenProps } from '../navigation'
import { useDraft, usePreferences, useStrings } from '../store'
import { Body, Button, Check, Choices, ErrorText, Field, Heading, Screen } from '../ui'
import { Calendar } from '../ui/Calendar'
import { PriceSoFar } from './Clean'

const MAX_PHOTOS = 6

function Photos({ error }: { error?: string | false }) {
  const { t } = useStrings()
  const { draft, update } = useDraft()

  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - draft.photos.length,
      quality: 0.7,
    })
    if (result.canceled) return
    const added = result.assets.map(
      (a): Photo => ({ id: randomUUID(), uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' }),
    )
    update({ photos: [...draft.photos, ...added].slice(0, MAX_PHOTOS) })
  }

  return (
    <View className="gap-2.5">
      <Heading>{t.photos}</Heading>
      <Body muted>{t.photosHelp}</Body>
      {draft.photos.length > 0 && (
        <View className="flex-row flex-wrap gap-2.5">
          {draft.photos.map((photo, i) => (
            <View key={photo.id}>
              <Image
                source={{ uri: photo.uri }}
                alt={t.photo(i + 1)}
                className="h-24 w-24 rounded-xl"
              />
              <Pressable
                role="button"
                aria-label={t.removePhoto(i + 1)}
                hitSlop={8}
                onPress={() => update({ photos: draft.photos.filter((p) => p !== photo) })}
                className="absolute right-1 top-1 h-7 w-7 items-center justify-center rounded-full bg-ink"
              >
                <Text className="font-bold text-sm text-white">×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {draft.photos.length < MAX_PHOTOS && (
        <Button kind="plain" label={t.addPhotos} onPress={pick} />
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  )
}

export function TimeScreen({ navigation }: ScreenProps<'Time'>) {
  const { lang, t } = useStrings()
  const { cityId, set } = usePreferences()
  const { draft, update } = useDraft()
  const catalogue = useCatalogue()
  const [tried, setTried] = useState(false)
  const [movedTo, setMovedTo] = useState<string | null>(null)

  const postalCode = normalizePostalCode(draft.postalCode)
  const foundCity = catalogue.cities.find(
    (c) => postalCode && c.id === cityForPostalCode(catalogue, postalCode),
  )
  const cityOpen = foundCity && isOpen(serviceStatus(catalogue, 'home_cleaning', foundCity.id))
  const needsCode = draft.accessMethod === 'lockbox' || draft.accessMethod === 'door_code'

  const postalError = postalCode
    ? !foundCity
      ? t.postalNotServed
      : !cityOpen && t.postalSoon(nameOf(foundCity, lang))
    : tried && t.postalInvalid
  const errors = {
    street: draft.street.trim().length < 3 && t.required,
    postalCode: postalError || (!postalCode && t.postalInvalid),
    visitDate: !draft.visitDate && t.dateRequired,
    accessCode: needsCode && !draft.accessCode.trim() && t.required,
    photos: draft.cleanType === 'move' && draft.photos.length === 0 && t.photoRequired,
    name: !draft.name.trim() && t.required,
    phone: !normalizePhone(draft.phone) && t.phoneInvalid,
  }
  const show = (error: string | false) => tried && error
  const incomplete = Object.values(errors).some(Boolean)

  // The address decides the city, and so the price and the tax.
  function changePostalCode(text: string) {
    update({ postalCode: text })
    setMovedTo(null)
    const code = normalizePostalCode(text)
    const next = code && cityForPostalCode(catalogue, code)
    if (next && next !== cityId && isOpen(serviceStatus(catalogue, 'home_cleaning', next))) {
      set({ cityId: next })
      setMovedTo(next)
    }
  }

  function review() {
    setTried(true)
    if (!incomplete) navigation.navigate('Review')
  }

  const movedCity = catalogue.cities.find((c) => c.id === movedTo)

  return (
    <Screen
      title={t.timeAndAccess}
      onBack={navigation.goBack}
      footer={
        <>
          <PriceSoFar />
          {tried && incomplete && (
            <ErrorText>{Object.values(errors).find(Boolean) || null}</ErrorText>
          )}
          <Button label={t.review} onPress={review} />
        </>
      }
    >
      <View className="gap-4">
        <Field
          label={t.street}
          value={draft.street}
          onChangeText={(street) => update({ street })}
          autoComplete="street-address"
          maxLength={200}
          error={show(errors.street)}
        />
        <View className="flex-row gap-3">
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
      <View className="gap-2.5">
        <Heading>{t.date}</Heading>
        <Calendar value={draft.visitDate} onChange={(visitDate) => update({ visitDate })} />
        <ErrorText>{show(errors.visitDate)}</ErrorText>
      </View>
      <Choices
        label={t.arrivalWindow}
        columns={2}
        value={draft.windowStart}
        onChange={(windowStart) => update({ windowStart })}
        options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
      />
      {draft.cleanType !== 'move' && (
        <Choices
          label={t.howOften}
          columns={1}
          value={draft.frequency}
          onChange={(frequency) => update({ frequency })}
          options={FREQUENCIES.map((value) => {
            const discount =
              value === 'once' ? 0 : settingValue(catalogue.settings, `repeat_${value}`, cityId)
            return {
              value,
              label: t.frequencies[value],
              detail: discount > 0 ? t.repeatOffer(discount / 100) : undefined,
            }
          })}
        />
      )}
      <View className="gap-3">
        <Choices
          label={t.access}
          columns={2}
          value={draft.accessMethod}
          onChange={(accessMethod) => update({ accessMethod, accessCode: '' })}
          options={ACCESS_METHODS.map((value) => ({ value, label: t.accessMethods[value] }))}
        />
        {(draft.accessMethod === 'lockbox' || draft.accessMethod === 'door_code') && (
          <Field
            label={t.accessCode[draft.accessMethod]}
            value={draft.accessCode}
            onChangeText={(accessCode) => update({ accessCode })}
            autoComplete="off"
            maxLength={60}
            help={t.accessNote}
            error={show(errors.accessCode)}
          />
        )}
      </View>
      {draft.cleanType === 'move' && <Photos error={show(errors.photos)} />}
      <View>
        <Check
          label={t.pets}
          checked={draft.hasPets}
          onChange={(hasPets) => update({ hasPets })}
        />
        <Check
          label={t.supplies}
          checked={draft.hasSupplies}
          onChange={(hasSupplies) => update({ hasSupplies })}
        />
      </View>
      <Field
        label={t.notes}
        value={draft.notes}
        onChangeText={(notes) => update({ notes })}
        multiline
        maxLength={1000}
      />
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
    </Screen>
  )
}
