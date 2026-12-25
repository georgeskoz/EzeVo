import { type Compliment, type ComplimentCount } from '@marketplace/core'
import { Pressable, Text, View } from 'react-native'
import { useSharedStrings } from './language'

/** Short words to tick, any number of them up to `max`. */
export function Tags<T extends string>(props: {
  label: string
  options: { value: T; label: string }[]
  chosen: T[]
  max?: number
  onChange: (chosen: T[]) => void
}) {
  const { chosen, max = Infinity } = props
  return (
    <View role="group" aria-label={props.label} className="flex-row flex-wrap gap-2">
      {props.options.map(({ value, label }) => {
        const on = chosen.includes(value)
        const full = !on && chosen.length >= max
        return (
          <Pressable
            key={value}
            role="checkbox"
            aria-checked={on}
            aria-disabled={full}
            disabled={full}
            onPress={() =>
              props.onChange(on ? chosen.filter((x) => x !== value) : [...chosen, value])
            }
            className={`min-h-[44px] justify-center rounded-full border-2 px-3.5 py-1.5 web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-sun ${
              on ? 'border-brand bg-brand-soft' : 'border-line bg-white'
            }`}
          >
            <Text
              className={`text-[15px] ${on ? 'font-bold text-ink' : full ? 'font-medium text-muted' : 'font-medium text-ink'}`}
            >
              {on && '✓ '}
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function Words({ words }: { words: string[] }) {
  return (
    <View className="flex-row flex-wrap gap-1.5">
      {words.map((word) => (
        <View key={word} className="rounded-full bg-brand-soft px-3 py-1">
          <Text className="font-medium text-[15px] text-ink">{word}</Text>
        </View>
      ))}
    </View>
  )
}

export function Compliments({ kinds }: { kinds: Compliment[] }) {
  const t = useSharedStrings()
  return kinds.length > 0 && <Words words={kinds.map((k) => t.complimentNames[k])} />
}

/** What customers praised, and how many times. */
export function ComplimentCounts({ counts }: { counts: ComplimentCount[] }) {
  const t = useSharedStrings()
  return (
    counts.length > 0 && (
      <Words
        words={counts.map(({ kind, count }) =>
          count > 1 ? `${t.complimentNames[kind]} ×${count}` : t.complimentNames[kind],
        )}
      />
    )
  )
}
