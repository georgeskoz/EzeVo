import {
  ApiError,
  formatMoney,
  normalizePhone,
  normalizePostalCode,
  settingValue,
  withPromotion,
} from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Note,
  PriceRow,
  Rule,
  Screen,
  SignIn,
  api,
  errorText,
  isBeta,
  queryClient,
  useCatalogue,
  useTerms,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { quoteDraft, timeOf, useMailingAddress, useMyCleaners, useOfferChoices, usePromotion, useQuote } from '../data'
import type { ScreenProps } from '../navigation'
import { unfinished, useDraft, usePreferences, useStrings } from '../store'
import { BookingDetails, PriceCard } from '../ui/BookingDetails'
import { OfferChecks } from '../ui/OfferChecks'
import { PaymentCard, useCard } from '../ui/PaymentCard'
import { PromoCode } from '../ui/PromoCode'

export function ReviewScreen({ navigation }: ScreenProps<'Review'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const { draft, startOver } = useDraft()
  const catalogue = useCatalogue()
  const fullPrice = useQuote()
  const user = useUser()
  const promotion = usePromotion(fullPrice, user)
  const time = timeOf(draft)
  const discount = draft.promoCode ? promotion.data : undefined
  const quote =
    discount === undefined ? fullPrice : withPromotion(catalogue, cityId, fullPrice, discount, time.visit_date)
  const address = useMailingAddress()
  const cleaners = useMyCleaners(user)
  // Someone else may have signed in since, or the cleaner may have stopped working with us.
  const askFirst = (!draft.express &&
    cleaners?.find((c) => c.id === draft.cleanerId)?.id) ||
    null
  const choices = useOfferChoices(user)
  const [offers, setOffers] = useState({ email: false, sms: false })
  const [priceNote, setPriceNote] = useState<string | null>(null)
  const needsCard = catalogue.paymentMode !== 'off'
  const card = useCard(needsCard ? user : null)
  const terms = useTerms(user, catalogue.cities.find((c) => c.id === cityId)?.province === 'QC')
  // Only on arrival: sending the request empties the form too.
  useEffect(() => {
    const page = unfinished(useDraft.getState().draft)
    if (page) navigation.replace(page)
  }, [navigation])
  const { express } = time
  const setting = (key: string) => settingValue(catalogue.settings, key, cityId)

  const request = useMutation({
    mutationFn: async () => {
      setPriceNote(null)
      await terms.accept()
      const isMove = draft.cleanType === 'move'
      const photos = isMove
        ? await Promise.all(draft.photos.map((p) => api.uploadPhoto(draft.requestId, p)))
        : []
      const booking = await api.createBooking(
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
          ...timeOf(draft),
          promo_code: discount === undefined ? null : draft.promoCode,
          cleaner_id: askFirst,
        },
        quote.total,
      )
      if (offers.email || offers.sms) {
        // The booking stands even if this fails.
        await api
          .saveOfferChoices({
            ...offers,
            phone: normalizePhone(draft.phone),
            city_id: cityId,
            language: lang,
            place: 'booking',
          })
          .catch(() => {})
        queryClient.invalidateQueries({ queryKey: ['offer-choices'] })
      }
      return booking
    },
    onSuccess({ id }) {
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
      navigation.reset({ index: 1, routes: [{ name: 'Home' }, { name: 'Booking', params: { id } }] })
      startOver()
      queryClient.removeQueries({ queryKey: ['promotion'] })
    },
    async onError(error) {
      if (!(error instanceof ApiError) || error.code !== 'price_changed') return
      // Show the new price, and let the customer decide again.
      const fresh = await queryClient.fetchQuery({
        queryKey: ['catalogue'],
        queryFn: () => api.getCatalogue(),
        staleTime: 0,
      })
      const full = quoteDraft(fresh, draft, cityId)
      const cents =
        discount === undefined
          ? 0
          : await api.checkPromotion(draft.promoCode, cityId, full.subtotal).catch(() => 0)
      await queryClient.invalidateQueries({ queryKey: ['promotion'] })
      const total = withPromotion(fresh, cityId, full, cents, time.visit_date).total
      setPriceNote(t.priceChanged(formatMoney(total, lang, true)))
    },
  })

  if (!time.visit_date) return null
  const priceChanged = request.error instanceof ApiError && request.error.code === 'price_changed'

  return (
    <Screen
      title={t.review}
      step={t.stepOf(4, 4)}
      bars={[4, 4]}
      onBack={navigation.goBack}
      footer={
        <>
          {isBeta && (
            <Note icon="alert" tone="sunSoft">
              <Body strong>{t.betaTitle}</Body>
              <Body>{t.betaText}</Body>
            </Note>
          )}
          <PriceRow strong label={t.total} amount={formatMoney(quote.total, lang, true)} />
          {user ? (
            <>
              <ErrorText>
                {priceNote ?? (request.error && !priceChanged && errorText(request.error, t))}
              </ErrorText>
              <Button
                kind={express ? 'express' : 'primary'}
                icon={express ? 'bolt' : undefined}
                label={express ? t.requestExpress : t.request}
                busy={request.isPending}
                disabled={terms.waiting || (needsCard && !card.data) || (!!draft.promoCode && promotion.isFetching)}
                onPress={() => request.mutate()}
              />
              <Body muted small center>
                {needsCard && !card.data ? t.cardFirst : t.priceOnlyChanges}
              </Body>
            </>
          ) : (
            user === null && <Body strong>{t.signInFirst}</Body>
          )}
        </>
      }
    >
      {user === null && <SignIn />}
      <BookingDetails
        minutes={quote.minutes}
        booking={{
          clean_type: draft.cleanType,
          bedrooms: draft.bedrooms,
          bathrooms: draft.bathrooms,
          ...time,
          street: draft.street,
          unit: draft.unit,
          city_id: cityId,
        }}
      />
      {!draft.unit.trim() && draft.homeType !== 'house' && (
        <Note icon="alert" tone="sunSoft">
          <Body>{t.noUnit}</Body>
        </Note>
      )}
      <PriceCard quote={quote} booking={{ city_id: cityId, frequency: time.frequency }} />
      <PromoCode promotion={promotion} />
      <Card>
        <Body strong>{t.plansChange}</Body>
        <Body muted>
          {express
            ? t.expressCancelRule(formatMoney(setting('express_fee'), lang))
            : t.cancelRule(
                setting('free_cancel_hours'),
                formatMoney(setting('late_cancel_fee'), lang),
                formatMoney(setting('late_cancel_cleaner_share'), lang),
              )}
        </Body>
        <Rule />
        <Body strong>{t.nobodyAccepts}</Body>
        <Body muted>
          {express ? t.expressNobody : askFirst ? t.sameCleanerRule : t.nobodyRule}
        </Body>
      </Card>
      {user && address && choices.data === null && (
        <Card>
          <Heading>{t.offers}</Heading>
          <OfferChecks address={address} value={offers} onChange={setOffers} />
        </Card>
      )}
      {terms.card}
      {user && needsCard && (
        <PaymentCard user={user} help={express ? t.cardHelpExpress : t.cardHelp(setting('free_cancel_hours'))} />
      )}
    </Screen>
  )
}
