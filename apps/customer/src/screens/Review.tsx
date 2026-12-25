import {
  ApiError,
  formatMoney,
  normalizePhone,
  normalizePostalCode,
  settingValue,
} from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Screen,
  SignIn,
  api,
  errorText,
  queryClient,
  useCatalogue,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { quoteDraft, useQuote } from '../data'
import type { ScreenProps } from '../navigation'
import { isUnfinished, useDraft, usePreferences, useStrings } from '../store'
import { BookingDetails } from '../ui/BookingDetails'
import { PaymentCard, useCard } from '../ui/PaymentCard'

export function ReviewScreen({ navigation }: ScreenProps<'Review'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const { draft, startOver } = useDraft()
  const catalogue = useCatalogue()
  const quote = useQuote()
  const user = useUser()
  const [priceNote, setPriceNote] = useState<string | null>(null)
  const needsCard = catalogue.paymentMode !== 'off'
  const card = useCard(needsCard ? user : null)
  // Only on arrival: sending the request empties the form too.
  useEffect(() => {
    if (isUnfinished(useDraft.getState().draft)) navigation.replace('Time')
  }, [navigation])
  const setting = (key: string) => settingValue(catalogue.settings, key, cityId)

  const request = useMutation({
    mutationFn: async () => {
      setPriceNote(null)
      const isMove = draft.cleanType === 'move'
      const photos = isMove
        ? await Promise.all(draft.photos.map((p) => api.uploadPhoto(draft.requestId, p)))
        : []
      return api.createBooking(
        {
          request_id: draft.requestId,
          language: lang,
          contact_name: draft.name.trim(),
          contact_phone: normalizePhone(draft.phone) ?? '',
          street: draft.street.trim(),
          unit: draft.unit.trim(),
          postal_code: normalizePostalCode(draft.postalCode) ?? '',
          city_id: cityId,
          home_type: draft.homeType,
          bedrooms: draft.bedrooms,
          bathrooms: draft.bathrooms,
          clean_type: draft.cleanType,
          extras: draft.extras,
          has_pets: draft.hasPets,
          customer_has_supplies: draft.hasSupplies,
          photo_consent: draft.photoConsent,
          access_method: draft.accessMethod,
          access_code: draft.accessCode.trim(),
          notes: draft.notes.trim(),
          photo_paths: photos,
          visit_date: draft.visitDate ?? '',
          window_start: draft.windowStart,
          frequency: draft.frequency,
        },
        quote.total,
      )
    },
    onSuccess({ id }) {
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
      navigation.reset({ index: 1, routes: [{ name: 'Home' }, { name: 'Booking', params: { id } }] })
      startOver()
    },
    async onError(error) {
      if (!(error instanceof ApiError) || error.code !== 'price_changed') return
      // Show the new price, and let the customer decide again.
      const fresh = await queryClient.fetchQuery({
        queryKey: ['catalogue'],
        queryFn: () => api.getCatalogue(),
        staleTime: 0,
      })
      const total = quoteDraft(fresh, draft, cityId).total
      setPriceNote(t.priceChanged(formatMoney(total, lang, true)))
    },
  })

  if (!draft.visitDate) return null
  const priceChanged = request.error instanceof ApiError && request.error.code === 'price_changed'

  return (
    <Screen
      title={t.review}
      onBack={navigation.goBack}
      footer={
        user ? (
          <>
            <ErrorText>
              {priceNote ?? (request.error && !priceChanged && errorText(request.error, t))}
            </ErrorText>
            <Button
              label={t.request}
              busy={request.isPending}
              disabled={needsCard && !card.data}
              onPress={() => request.mutate()}
            />
            <View className="items-center">
              <Body muted>{needsCard && !card.data ? t.cardFirst : t.priceOnlyChanges}</Body>
            </View>
          </>
        ) : (
          user === null && <Body>{t.signInFirst}</Body>
        )
      }
    >
      <BookingDetails
        quote={quote}
        booking={{
          clean_type: draft.cleanType,
          bedrooms: draft.bedrooms,
          bathrooms: draft.bathrooms,
          visit_date: draft.visitDate,
          window_start: draft.windowStart,
          street: draft.street,
          unit: draft.unit,
          city_id: cityId,
          frequency: draft.frequency,
        }}
      />
      <Card>
        <Heading>{t.plansChange}</Heading>
        <Body>
          {t.cancelRule(
            setting('free_cancel_hours'),
            formatMoney(setting('late_cancel_fee'), lang),
            formatMoney(setting('late_cancel_cleaner_share'), lang),
          )}
        </Body>
        <Heading>{t.nobodyAccepts}</Heading>
        <Body>{t.nobodyRule}</Body>
      </Card>
      {user === null && <SignIn />}
      {user && needsCard && (
        <PaymentCard user={user} help={t.cardHelp(setting('free_cancel_hours'))} />
      )}
    </Screen>
  )
}
