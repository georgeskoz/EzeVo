import type { Bucket, Photo } from '@marketplace/core'
import { randomUUID } from 'expo-crypto'
import * as ImagePicker from 'expo-image-picker'
import { Image, Pressable, Text, View } from 'react-native'
import { useFileUrl } from './data'
import { useSharedStrings } from './language'
import { Button } from './ui'

export async function pickPhotos(limit: number): Promise<Photo[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 0.7,
  })
  if (result.canceled) return []
  return result.assets
    .slice(0, limit)
    .map((a) => ({ id: randomUUID(), uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' }))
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
                className="h-24 w-24 rounded-xl"
              />
              <Pressable
                role="button"
                aria-label={t.removePhoto(i + 1)}
                hitSlop={8}
                onPress={() => onChange(photos.filter((p) => p !== photo))}
                className="absolute right-1 top-1 h-7 w-7 items-center justify-center rounded-full bg-ink"
              >
                <Text className="font-bold text-sm text-white">×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {photos.length < max && (
        <Button
          kind="plain"
          label={props.label ?? t.addPhotos}
          onPress={async () => onChange([...photos, ...(await pickPhotos(max - photos.length))])}
        />
      )}
    </View>
  )
}
