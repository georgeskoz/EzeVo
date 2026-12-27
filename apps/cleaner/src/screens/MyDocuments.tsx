import { Loading, Screen } from '@marketplace/mobile'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { Papers } from '../ui/Papers'

export function MyDocumentsScreen({ navigation }: ScreenProps<'MyDocuments'>) {
  const { t } = useStrings()
  const cleaner = useCleaner()
  if (!cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  return (
    <Screen title={t.myDocuments} onBack={navigation.goBack}>
      <Papers cleaner={cleaner} />
    </Screen>
  )
}
