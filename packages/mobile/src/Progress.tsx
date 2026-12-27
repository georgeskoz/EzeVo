import { View } from 'react-native'
import { useOnDark } from './ui'

/** How far along something is, as one filled bar. `ink` is for a yellow background. */
export function Progress(props: { label: string; value: number; max: number; ink?: boolean }) {
  const { value, max } = props
  const onDark = useOnDark()
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <View
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={`h-3 overflow-hidden rounded-full ${props.ink ? 'bg-white' : onDark ? 'bg-white/25' : 'bg-line'}`}
    >
      <View
        className={`h-full rounded-full ${props.ink ? 'bg-ink' : 'bg-main'}`}
        style={{ width: `${share * 100}%` }}
      />
    </View>
  )
}
