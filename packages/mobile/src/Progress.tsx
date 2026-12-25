import { View } from 'react-native'

/** How far along something is, as one filled bar. */
export function Progress(props: { label: string; value: number; max: number }) {
  const { value, max } = props
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <View
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className="h-2.5 overflow-hidden rounded-full bg-line"
    >
      <View className="h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} />
    </View>
  )
}
