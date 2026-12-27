import type { Position } from '@marketplace/core'
import { isDemo } from '@marketplace/mobile'
import type { CircleMarker, Map } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

/** The browser version, drawn with OpenStreetMap, which needs no key. Its code loads only here. */
export function CleanerMap({ position, name }: { position: Position; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(position)
  latest.current = position
  const [drawn, setDrawn] = useState<{ map: Map; marker: CircleMarker } | null>(null)

  useEffect(() => {
    let gone = false
    let map: Map | undefined
    import('leaflet').then(({ default: L }) => {
      if (gone || !box.current) return
      const { latitude, longitude } = latest.current
      map = L.map(box.current, { scrollWheelZoom: false }).setView([latitude, longitude], 14)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)
      const marker = L.circleMarker([latitude, longitude], {
        radius: 11,
        color: '#fff',
        weight: 3,
        fillColor: '#1F4BD8',
        fillOpacity: 1,
      }).addTo(map)
      setDrawn({ map, marker })
    }, () => {}) // Without the map, the button below it still works.
    return () => {
      gone = true
      map?.remove()
    }
  }, [])

  useEffect(() => {
    drawn?.marker.setLatLng([position.latitude, position.longitude])
    drawn?.map.panTo([position.latitude, position.longitude])
  }, [drawn, position.latitude, position.longitude])

  if (isDemo) return null
  return (
    <View className="h-64 overflow-hidden rounded-[22px] bg-line">
      {/* The map gives its layers high numbers; this keeps them under the rest of the page. */}
      <div ref={box} role="img" aria-label={name} className="relative z-0 h-full w-full" />
    </View>
  )
}
