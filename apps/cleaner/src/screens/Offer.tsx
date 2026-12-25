import { TIME_ZONE, formatMoney } from '@marketplace/core'
import {
  Banner,
  Body,
  Button,
  ErrorText,
  Loading,
  Screen,
  api,
  errorText,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { refreshWork, useOffersQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { WorkDetails } from '../ui/WorkDetails'

export function OfferScreen({ navigation, route }: ScreenProps<'Offer'>) {
  const { lang, t } = useStrings()
  const { id } = route.params
  const offers = useOffersQuery(true)
  const offer = offers.data?.find((o) => o.booking_id === id)
  const answer = useMutation({
    mutationFn: (accept: boolean) => api.answerOffer(id, accept),
    onSuccess: async (_, accept) => {
      if (accept) navigation.replace('Job', { id })
      else navigation.goBack()
      await refreshWork()
    },
    onError: () => refreshWork(),
  })

  if (!offer) {
    if (!offers.data) return <Loading failed={offers.isError} onRetry={offers.refetch} />
    // Gone while it was open, unless this cleaner has just answered it.
    return (
      <Screen title={t.newOffer} onBack={navigation.goBack}>
        {!answer.isSuccess && <Body>{t.errors.offer_gone}</Body>}
      </Screen>
    )
  }
  const closes = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  }).format(new Date(offer.offers_until))

  return (
    <Screen
      title={t.newOffer}
      onBack={navigation.goBack}
      footer={
        <>
          <ErrorText>{answer.error && errorText(answer.error, t)}</ErrorText>
          <Button
            label={t.accept}
            busy={answer.isPending && answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(true)}
          />
          <Button
            kind="plain"
            label={t.decline}
            busy={answer.isPending && !answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(false)}
          />
        </>
      }
    >
      <Banner title={formatMoney(offer.pay_cents, lang, true)}>
        <Body>{t.perHour(formatMoney(Math.round((offer.pay_cents * 60) / offer.minutes), lang, true))}</Body>
        <Body>{t.jobSummary.receiveNote}</Body>
        <Body>{t.answerBy(closes)}</Body>
      </Banner>
      <WorkDetails work={offer} />
      <Body muted>{t.addressLater}</Body>
    </Screen>
  )
}
