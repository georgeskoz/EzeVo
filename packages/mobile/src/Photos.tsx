import type { Bucket, Photo } from '@marketplace/core'
import { randomUUID } from 'expo-crypto'
import * as ImagePicker from 'expo-image-picker'
import { Alert, Image, Linking, Platform, Pressable, View } from 'react-native'
import { useFileUrl } from './data'
import { Icon } from './Icon'
import { useSharedStrings } from './language'
import type { SharedStrings } from './strings'
import { Body, Button } from './ui'

/** A phone's browser already offers the camera when it asks for a photo. */
export const hasCamera = Platform.OS !== 'web'

const toPhoto = (a: ImagePicker.ImagePickerAsset): Photo => ({
  id: randomUUID(),
  uri: a.uri,
  mimeType: a.mimeType ?? 'image/jpeg',
})

export async function pickPhotos(limit: number): Promise<Photo[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 0.7,
  })
  if (result.canceled) return []
  return result.assets.slice(0, limit).map(toPhoto)
}

/** Opens the camera. When the phone does not allow it, says where to turn it on. */
export async function takePhoto(
  t: SharedStrings,
  facing: 'front' | 'back' = 'back',
): Promise<Photo | undefined> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync()
  if (!granted) {
    Alert.alert(t.cameraOff, t.cameraOffHelp, [
      { text: t.notNow, style: 'cancel' },
      { text: t.openSettings, onPress: () => Linking.openSettings() },
    ])
    return undefined
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    cameraType: ImagePicker.CameraType[facing],
    quality: 0.7,
  })
  const photo = result.assets?.[0]
  return photo && toPhoto(photo)
}

/** A photo that lives in one of the private folders. */
export function StoredPhoto(props: {
  bucket: Bucket
  path: string
  label: string
  className: string
}) {
  const url = useFileUrl(props.bucket, props.path)
  return url ? (
    <Image
      source={{ uri: url }}
      aria-label={props.label}
      className={props.className}
    />
  ) : (
    <View className={`${props.className} bg-line`} />
  )
}

export function PhotoPicker(props: {
  label?: string
  photos: Photo[]
  max: number
  onChange: (photos: Photo[]) => void
}) {
  const t = useSharedStrings()
  const { photos, max, onChange } = props
  return (
    <View className="gap-2.5">
      {photos.length > 0 && (
        <View className="flex-row flex-wrap gap-2.5">
          {photos.map((photo, i) => (
            <View key={photo.id}>
              <Image
                source={{ uri: photo.uri }}
                aria-label={props.label ?? t.photo(i + 1)}
                className="h-28 w-28 rounded-[22px]"
              />
              <Pressable
                role="button"
                aria-label={t.removePhoto(i + 1)}
                hitSlop={8}
                onPress={() => onChange(photos.filter((p) => p !== photo))}
                className="absolute right-1.5 top-1.5 h-8 w-8 items-center justify-center rounded-full bg-white"
              >
                <Icon name="x" size={16} weight={3} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {photos.length < max && (
        <>
          {hasCamera && (
            <>
              {props.label && <Body>{props.label}</Body>}
              <Button
                kind="plain"
                icon="camera"
                label={t.takePhoto}
                onPress={async () => {
                  const photo = await takePhoto(t)
                  if (photo) onChange([...photos, photo])
                }}
              />
            </>
          )}
          <Button
            kind="plain"
            icon={hasCamera ? 'plus' : 'camera'}
            label={hasCamera ? t.fromPhotos : (props.label ?? t.addPhotos)}
            onPress={async () => onChange([...photos, ...(await pickPhotos(max - photos.length))])}
          />
        </>
      )}
    </View>
  )
}
