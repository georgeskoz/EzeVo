import { FOCUS } from '@marketplace/mobile'
import { Pressable, Text, View } from 'react-native'

export interface RowItem {
  title: string
  note?: string
  /** Needs attention. */
  strong?: boolean
  onPress: () => void
}

/** A short list of things to open, on one card. */
export function Rows({ items }: { items: RowItem[] }) {
  return (
    <View className="rounded-2xl border border-line bg-white px-[18px]">
      {items.map(({ title, note, strong, onPress }, i) => (
        <Pressable
          key={title}
          role="button"
          onPress={onPress}
          className={`min-h-[56px] flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-line' : ''} ${FOCUS}`}
        >
          <Text className="flex-1 font-semibold text-base text-ink">{title}</Text>
          {!!note && (
            <Text className={`font-medium text-[15px] ${strong ? 'text-danger' : 'text-muted'}`}>
              {note}
            </Text>
          )}
          <View className="h-2 w-2 rotate-45 border-r-2 border-t-2 border-field" />
        </Pressable>
      ))}
    </View>
  )
}
