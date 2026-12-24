import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  api,
  errorText,
  openStripePage,
  queryClient,
  useCatalogue,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useStrings } from '../data'

/** Bank details at Stripe. Until they are in, a cleaner gets no offers that need paying. */
export function Payouts({ onlyWhenMissing }: { onlyWhenMissing?: boolean }) {
  const { t } = useStrings()
  const { paymentMode } = useCatalogue()
  const status = useQuery({
    queryKey: ['payout-status'],
    queryFn: () => api.getPayoutStatus(),
    enabled: paymentMode !== 'off',
    refetchOnMount: 'always',
  }).data
  const open = useMutation({
    mutationFn: () =>
      openStripePage(
        (back) => api.payoutPage(back),
        async () => {
          await api.checkPayouts()
          await queryClient.invalidateQueries({ queryKey: ['payout-status'] })
        },
      ),
  })
  if (!status || (onlyWhenMissing && status === 'ready')) return null
  return (
    <Card>
      <Heading>{t.getPaid}</Heading>
      <Body>{{ none: t.getPaidNone, started: t.getPaidStarted, ready: t.getPaidReady, held: t.getPaidHeld }[status]}</Body>
      <ErrorText>{open.error && errorText(open.error, t)}</ErrorText>
      <Button
        kind={status === 'ready' || status === 'held' ? 'plain' : 'primary'}
        label={{ none: t.addBank, started: t.finishBank, ready: t.openPayouts, held: t.openPayouts }[status]}
        onPress={() => open.mutate()}
      />
      <Body muted>{t.testPayments}</Body>
    </Card>
  )
}
