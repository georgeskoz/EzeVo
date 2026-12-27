import { FOCUS } from '@marketplace/mobile'
import { Pressable, Text, View } from 'react-native'

export interface Chip {
  id: string | number
  label: string
  /** Read aloud in place of a shortened label. */
  name?: string
  on: boolean
  onPress: () => void
}

/** Choices to turn on and off, as many as suit. */
export function Chips({ label, items }: { label: string; items: Chip[] }) {
  return (
    <View role="group" aria-label={label} className="flex-row flex-wrap gap-2">
      {items.map((chip) => (
        <Pressable
          key={chip.id}
          role="checkbox"
          aria-checked={chip.on}
          aria-label={chip.name ?? chip.label}
          onPress={chip.onPress}
          className={`min-h-[48px] justify-center rounded-full border-2 px-4 ${
            chip.on ? 'border-brand bg-brand-soft' : 'border-line bg-white'
          } ${FOCUS}`}
        >
          <Text className={`text-base text-ink ${chip.on ? 'font-bold' : 'font-medium'}`}>
            {chip.label}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}
