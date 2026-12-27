import { Avatar, ChatPage } from '@marketplace/mobile'
import { useBooking, useCleaner } from '../data'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'

export function ChatScreen({ navigation, route }: ScreenProps<'Chat'>) {
  const { t } = useStrings()
  const cleaner = useCleaner(useBooking(route.params.id).booking)
  return (
    <ChatPage
      bookingId={route.params.id}
      quick={t.quickMessages}
      name={cleaner?.name}
      subtitle={cleaner ? t.yourCleaner : undefined}
      before={cleaner && <Avatar name={cleaner.name} size={46} />}
      phone={cleaner?.phone}
      onBack={navigation.goBack}
    />
  )
}
