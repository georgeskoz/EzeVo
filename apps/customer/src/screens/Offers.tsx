import { APP_NAME, normalizePhone, type OfferChoices } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Field,
  Heading,
  Loading,
  Screen,
  SignIn,
  api,
  errorText,
  queryClient,
  useUser,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useMailingAddress, useOfferChoices } from '../data'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'
import { OfferChecks } from '../ui/OfferChecks'

/** Opened from the link in every offer, so it works without signing in. */
function Stop({ token }: { token: string }) {
  const { t } = useStrings()
  const stop = useMutation({
    mutationFn: () => api.stopOffers(token),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['offer-choices'] }),
  })
  return (
    <Card>
      {stop.data === undefined ? (
        <>
          <Heading>{t.stopOffersTitle}</Heading>
          <Body>{t.stopOffersText}</Body>
          <ErrorText>{stop.error && errorText(stop.error, t)}</ErrorText>
          <Button label={t.stopOffersButton} busy={stop.isPending} onPress={() => stop.mutate()} />
        </>
      ) : (
        <Body>{stop.data ? t.stopOffersDone : t.stopOffersUnknown}</Body>
      )}
    </Card>
  )
}

function Choose(props: { address: string; saved: OfferChoices | null }) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const [checks, setChecks] = useState({
    email: props.saved?.email ?? false,
    sms: props.saved?.sms ?? false,
  })
  const [phone, setPhone] = useState(props.saved?.phone?.slice(2) ?? '')
  const [problem, setProblem] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () =>
      api.saveOfferChoices({
        ...checks,
        phone: normalizePhone(phone),
        city_id: cityId,
        language: lang,
        place: 'offers_page',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['offer-choices'] }),
  })
  const change = (value: typeof checks) => {
    save.reset()
    setChecks(value)
  }
  return (
    <Card>
      <OfferChecks address={props.address} value={checks} onChange={change} />
      {checks.sms && (
        <Field
          label={t.phone}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          error={problem}
        />
      )}
      <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
      {save.isSuccess && <Body>{t.offersSaved}</Body>}
      <Button
        label={t.offersSave}
        busy={save.isPending}
        onPress={() => {
          const missing = checks.sms && !normalizePhone(phone)
          setProblem(missing ? t.phoneInvalid : null)
          if (!missing) save.mutate()
        }}
      />
    </Card>
  )
}

export function OffersScreen({ navigation, route }: ScreenProps<'Offers'>) {
  const { t } = useStrings()
  const user = useUser()
  const address = useMailingAddress()
  const choices = useOfferChoices(user)
  const token = route.params?.token
  if (user === undefined || address === undefined || (user && choices.data === undefined)) {
    return <Loading failed={choices.isError} onRetry={choices.refetch} />
  }
  return (
    <Screen title={t.offers} onBack={navigation.goBack}>
      {token && <Stop token={token} />}
      {token && address && (
        <Body muted>
          {APP_NAME}, {address}. ezevo.ca
        </Body>
      )}
      {!address ? (
        !token && <Body>{t.offersSoon}</Body>
      ) : user ? (
        <Choose
          key={JSON.stringify(choices.data)}
          address={address}
          saved={choices.data ?? null}
        />
      ) : (
        <>
          <Body>{t.offersSignIn}</Body>
          <SignIn />
        </>
      )}
    </Screen>
  )
}
