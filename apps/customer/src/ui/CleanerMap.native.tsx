import type { Position } from '@marketplace/core'
import { View } from 'react-native'
import MapView, { Marker } from 'react-native-maps'

export function CleanerMap({ position, name }: { position: Position; name: string }) {
  const { latitude, longitude } = position
  return (
    <View className="h-64 overflow-hidden rounded-[22px]">
      <MapView
        style={{ flex: 1 }}
        region={{ latitude, longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
      >
        <Marker coordinate={{ latitude, longitude }} title={name} />
      </MapView>
    </View>
  )
}
