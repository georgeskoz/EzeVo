import { formatDate, formatWindow } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import { Pressable, Text } from 'react-native'
import { api } from '../api'
import { errorText, queryClient, useBookingsQuery, useUser } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { Body, Button, ErrorText, Heading, Loading, Screen } from '../ui'
import { SignIn } from '../ui/SignIn'

export function BookingsScreen({ navigation }: ScreenProps<'Bookings'>) {
  const { lang, t } = useStrings()
  const user = useUser()
  const bookings = useBookingsQuery(user)
  const signOut = useMutation({
    mutationFn: api.signOut,
    onSuccess: () => queryClient.removeQueries({ queryKey: ['bookings'] }),
  })

  if (user === undefined || (user && !bookings.data)) {
    return <Loading failed={bookings.isError} onRetry={bookings.refetch} />
  }
  return (
    <Screen title={t.myBookings} onBack={navigation.goBack}>
      {!user ? (
        <>
          <Body>{t.signInForBookings}</Body>
          <SignIn />
        </>
      ) : (
        <>
          {bookings.data?.length === 0 && <Body>{t.noBookings}</Body>}
          {bookings.data?.map((b) => (
            <Pressable
              key={b.id}
              role="button"
              onPress={() => navigation.navigate('Booking', { id: b.id })}
              className="gap-1 rounded-2xl border border-line bg-white p-[18px] active:bg-ground"
            >
              <Text className="font-semibold text-[15px] text-brand">{t.statuses[b.status]}</Text>
              <Heading>{t.summary(b.clean_type, b.bedrooms, b.bathrooms)}</Heading>
              <Body muted>
                {t.arriving(formatDate(b.visit_date, lang), formatWindow(b.window_start, lang))}
              </Body>
            </Pressable>
          ))}
          <Body muted>{t.signedInAs(user.email)}</Body>
          <ErrorText>{signOut.error && errorText(signOut.error, t)}</ErrorText>
          <Button
            kind="plain"
            label={t.signOut}
            busy={signOut.isPending}
            onPress={() => signOut.mutate()}
          />
        </>
      )}
    </Screen>
  )
}
