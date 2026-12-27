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

const WIDTHS = { 2: 'w-1/2', 7: 'w-[14.28%]' }

/** Choices to turn on and off, as many as suit: in equal columns, or as wide as their words. */
export function Chips(props: { label: string; items: Chip[]; columns?: keyof typeof WIDTHS }) {
  const { columns } = props
  return (
    <View role="group" aria-label={props.label} className="-m-1 flex-row flex-wrap">
      {props.items.map((chip) => (
        <View key={chip.id} className={`p-1 ${columns ? WIDTHS[columns] : ''} ${columns === 7 ? 'px-[3px]' : ''}`}>
          <Pressable
            role="checkbox"
            aria-checked={chip.on}
            aria-label={chip.name ?? chip.label}
            onPress={chip.onPress}
            className={`min-h-[52px] items-center justify-center rounded-[18px] border-2 py-2 ${
              columns === 7 ? 'px-0' : columns ? 'px-1.5' : 'px-4'
            } ${chip.on ? 'border-pick bg-pick' : 'border-[#D3DCEA] bg-white'} ${FOCUS}`}
          >
            <Text
              className={`text-center font-semibold ${columns ? 'text-[15px] web:max-[359px]:text-[13px]' : 'text-base'} ${chip.on ? 'text-white' : 'text-ink'}`}
            >
              {chip.label}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  )
}
