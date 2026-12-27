import { formatArrival, formatMoney } from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  ErrorText,
  Icon,
  K,
  Loading,
  Screen,
  Tile,
  capital,
  errorText,
} from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { perHour, useAnswer, useClock, useOffersQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { PayDetails, WorkDetails } from '../ui/WorkDetails'

export function OfferScreen({ navigation, route }: ScreenProps<'Offer'>) {
  const { lang, t } = useStrings()
  const clock = useClock()
  const { id, taken } = route.params
  const offers = useOffersQuery(true)
  const offer = offers.data?.find((o) => o.booking_id === id)
  const answer = useAnswer(
    id,
    (accepted) => {
      if (accepted) navigation.replace('Job', { id })
      else navigation.goBack()
    },
    () => navigation.setParams({ taken: true }),
  )

  if (taken) {
    return (
      <Screen
        onBack={navigation.goBack}
        title={t.newOffer}
        footer={<Button label={t.otherOffers} onPress={() => navigation.popTo('Home')} />}
      >
        <View className="items-center gap-4 pt-10">
          <Tile name="bolt" size={96} bg={K.express} color={K.ink} />
          <Text
            role="heading"
            aria-level={2}
            className="text-center font-title text-[30px] leading-[34px] text-ink"
          >
            {t.taken}
          </Text>
          <Body muted center>
            {t.takenText}
          </Body>
        </View>
      </Screen>
    )
  }
  if (!offer) {
    if (!offers.data) return <Loading failed={offers.isError} onRetry={offers.refetch} />
    // Gone while it was open, unless this cleaner has just answered it.
    return (
      <Screen title={t.newOffer} onBack={navigation.goBack}>
        {!answer.isSuccess && <Body>{t.errors.offer_gone}</Body>}
      </Screen>
    )
  }
  const { express } = offer
  return (
    <Screen
      onBack={navigation.goBack}
      hero={{
        tone: express ? 'express' : 'ink',
        end: express ? (
          <Badge tone="ink" icon="bolt">
            Express
          </Badge>
        ) : (
          <Badge tone="sun" icon="clock">
            {t.answerBy(clock(offer.offers_until))}
          </Badge>
        ),
        children: (
          <>
            <View>
              <Body strong>
                {express
                  ? `${capital(t.inDays(0))}, ${formatArrival(offer, lang)}`
                  : t.newOffer}
              </Body>
              <Text
                role="heading"
                aria-level={1}
                className={`font-title text-[58px] leading-[64px] tracking-[-1px] ${express ? 'text-ink' : 'text-sun'}`}
              >
                {formatMoney(offer.pay_cents, lang, true)}
              </Text>
            </View>
            <View>
              <Body strong>{t.perHour(perHour(offer, lang))}</Body>
              <Body small>{express ? t.expressRace : t.jobSummary.receiveNote}</Body>
            </View>
          </>
        ),
      }}
      footer={
        <>
          <ErrorText>{answer.error && errorText(answer.error, t)}</ErrorText>
          <Button
            kind={express ? 'express' : 'primary'}
            icon={express ? 'bolt' : undefined}
            label={t.accept}
            busy={answer.isPending && answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(true)}
          />
          <Button
            kind="quiet"
            label={t.decline}
            busy={answer.isPending && !answer.variables}
            disabled={answer.isPending}
            onPress={() => answer.mutate(false)}
          />
        </>
      }
    >
      <WorkDetails work={offer} />
      <PayDetails work={offer} />
      <View className="flex-row gap-3">
        <Icon name="pin" color={K.muted} />
        <View className="flex-1">
          <Body muted small>
            {t.addressLater}
          </Body>
        </View>
      </View>
    </Screen>
  )
}
