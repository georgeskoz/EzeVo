import { Body, Button, ErrorText, PhotoPicker, Screen, useRoomy } from '@marketplace/mobile'
import { useState } from 'react'
import type { ScreenProps } from '../navigation'
import { useDraft, useStrings } from '../store'
import { PriceSoFar } from '../ui/PriceSoFar'

const MAX = 6

/** For a move-out clean only: the cleaner sees the home before accepting. */
export function PhotosScreen({ navigation }: ScreenProps<'Photos'>) {
  const { t } = useStrings()
  const { draft, update } = useDraft()
  const roomy = useRoomy()
  const [tried, setTried] = useState(false)
  const missing = draft.photos.length === 0
  return (
    <Screen
      title={t.photos}
      step={t.stepOf(3, 4)}
      bars={[3, 4]}
      onBack={navigation.goBack}
      asideTone="brand"
      footer={
        <>
          <PriceSoFar />
          <ErrorText>{tried && missing && t.photoRequired}</ErrorText>
          <Button
            kind={roomy ? 'sun' : 'primary'}
            label={t.review}
            onPress={() => {
              setTried(true)
              if (!missing) navigation.navigate('Review')
            }}
          />
        </>
      }
    >
      <Body muted>{t.photosHelp}</Body>
      <PhotoPicker photos={draft.photos} max={MAX} onChange={(photos) => update({ photos })} />
    </Screen>
  )
}
