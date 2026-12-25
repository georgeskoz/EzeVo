import {
  ACCESS_METHODS,
  FREQUENCIES,
  HOME_TYPES,
  WINDOWS,
  cityForPostalCode,
  formatWindow,
  isOpen,
  normalizePhone,
  normalizePostalCode,
  serviceStatus,
  settingValue,
} from '@marketplace/core'
import {
  Body,
  Button,
  Calendar,
  Check,
  Choices,
  ErrorText,
  Field,
  Heading,
  PhotoPicker,
  PleaseCheck,
  Screen,
  nameOf,
  useCatalogue,
  useUser,
} from '@marketplace/mobile'
import { useState } from 'react'
import { View } from 'react-native'
import { useBookingsQuery, useMyCleaners } from '../data'
import type { ScreenProps } from '../navigation'
import { homeFrom, useDraft, usePreferences, useStrings } from '../store'
import { PriceSoFar } from './Clean'

const MAX_PHOTOS = 6

export function TimeScreen({ navigation }: ScreenProps<'Time'>) {
  const { lang, t } = useStrings()
  const { cityId, setCity } = usePreferences()
  const { draft, update } = useDraft()
  const catalogue = useCatalogue()
  const user = useUser()
  const latest = useBookingsQuery(user).data?.[0]
  const cleaners = useMyCleaners(user)?.slice(0, 3) ?? []
  const asked = cleaners.find((c) => c.id === draft.cleanerId)
  const [tried, setTried] = useState(false)
  const [movedTo, setMovedTo] = useState<string | null>(null)

  const postalCode = normalizePostalCode(draft.postalCode)
  const foundCity = catalogue.cities.find(
    (c) => postalCode && c.id === cityForPostalCode(catalogue, postalCode),
  )
  const cityOpen = foundCity && isOpen(serviceStatus(catalogue, 'home_cleaning', foundCity.id))
  const { accessMethod } = draft
  const needsCode = accessMethod === 'lockbox' || accessMethod === 'door_code'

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
      setCity(next)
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
      step={t.stepOf(2, 3)}
      onBack={navigation.goBack}
      footer={
        <>
          <PriceSoFar />
          {tried && (
            <PleaseCheck
              fields={[
                !!errors.street && t.street,
                !!errors.postalCode && t.postalCode,
                !!errors.visitDate && t.date,
                needsCode && !!errors.accessCode && t.accessCode[accessMethod],
                !!errors.photos && t.photos,
                !!errors.name && t.name,
                !!errors.phone && t.phone,
              ]}
            />
          )}
          <Button label={t.review} onPress={review} />
        </>
      }
    >
      {latest && !draft.street && (
        <Button
          kind="plain"
          label={t.sameDetails}
          onPress={() => {
            update(homeFrom(latest))
            changePostalCode(latest.postal_code)
          }}
        />
      )}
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
        <Calendar label={t.date} value={draft.visitDate} onChange={(visitDate) => update({ visitDate })} />
        <ErrorText>{show(errors.visitDate)}</ErrorText>
      </View>
      <Choices
        label={t.arrivalWindow}
        columns={2}
        value={draft.windowStart}
        onChange={(windowStart) => update({ windowStart })}
        options={WINDOWS.map((value) => ({ value, label: formatWindow(value, lang) }))}
      />
      {cleaners.length > 0 && (
        <View className="gap-2.5">
          <Choices
            label={t.whoComes}
            columns={1}
            value={asked?.id ?? ''}
            onChange={(id) => update({ cleanerId: id || null })}
            options={[
              { value: '', label: t.anyone },
              ...cleaners.map((c) => ({
                value: c.id,
                label: t.askFirst(c.name),
                detail: t.visits(c.visits),
              })),
            ]}
          />
          {asked && <Body muted>{t.askFirstHelp(asked.name)}</Body>}
        </View>
      )}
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
      {draft.cleanType === 'move' && (
        <View className="gap-2.5">
          <Heading>{t.photos}</Heading>
          <Body muted>{t.photosHelp}</Body>
          <PhotoPicker
            photos={draft.photos}
            max={MAX_PHOTOS}
            onChange={(photos) => update({ photos })}
          />
          <ErrorText>{show(errors.photos)}</ErrorText>
        </View>
      )}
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
        <Check
          label={t.photoConsent}
          checked={draft.photoConsent}
          onChange={(photoConsent) => update({ photoConsent })}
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
