import { ChatPage } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'

export function ChatScreen({ navigation, route }: ScreenProps<'Chat'>) {
  const { t } = useStrings()
  return (
    <ChatPage bookingId={route.params.id} quick={t.quickMessages} onBack={navigation.goBack} />
  )
}
