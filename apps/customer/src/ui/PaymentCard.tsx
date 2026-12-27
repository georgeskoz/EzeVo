import type { User } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Tile,
  api,
  errorText,
  openStripePage,
  queryClient,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../store'

export const useCard = (user: User | null | undefined) =>
  useQuery({
    queryKey: ['card', user?.id],
    queryFn: () => api.getMyCard(),
    enabled: !!user,
    staleTime: 0,
  })

/** The saved card, and the way to Stripe's page to add or change it. */
export function PaymentCard(props: { user: User; title?: string; help: string }) {
  const { lang, t } = useStrings()
  const { data: card } = useCard(props.user)
  const change = useMutation({
    mutationFn: () =>
      openStripePage(
        (back) => api.cardPage(lang, back),
        async () => {
          await api.checkCard()
          await queryClient.invalidateQueries({ queryKey: ['card'] })
          await queryClient.invalidateQueries({ queryKey: ['bookings'] })
        },
      ),
  })
  const brand = card && card.brand.charAt(0).toUpperCase() + card.brand.slice(1)
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name="card" />
        <View className="flex-1">
          <Heading>{props.title ?? t.card}</Heading>
          {card && brand && <Body>{t.cardEnds(brand, card.last4)}</Body>}
        </View>
      </View>
      <Body muted>{props.help}</Body>
      <ErrorText>{change.error && errorText(change.error, t)}</ErrorText>
      <Button
        small
        kind={card ? 'plain' : 'primary'}
        label={card ? t.changeCard : t.addCard}
        // Stays usable: someone may close Stripe's page and want it again.
        onPress={() => change.mutate()}
      />
      <Body muted small>
        {t.testPayments}
      </Body>
    </Card>
  )
}
