import type { DocumentKind } from '@marketplace/core'
import { K } from '@marketplace/mobile'
import { View } from 'react-native'
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg'

const LINES = '#AEBCD6'

/** A drawing of what the photo should look like. */
export function Example({ kind }: { kind: DocumentKind }) {
  if (kind === 'id') {
    return (
      <View aria-hidden>
        <Svg width={250} height={160} viewBox="0 0 250 160">
          <Path
            d="M4 30V16A12 12 0 0 1 16 4H30M220 4H234A12 12 0 0 1 246 16V30M246 130V144A12 12 0 0 1 234 156H220M30 156H16A12 12 0 0 1 4 144V130"
            fill="none"
            stroke={K.ink}
            strokeWidth={6}
            strokeLinecap="round"
          />
          <Rect x={22} y={22} width={206} height={116} rx={14} fill={K.white} />
          <Rect x={38} y={42} width={62} height={76} rx={9} fill={K.sun} />
          <Circle cx={69} cy={70} r={14} fill={K.ink} />
          <Path d="M45 118c2-18 12-26 24-26s22 8 24 26Z" fill={K.ink} />
          <Path d="M116 54H208M116 76H190M116 98H202" stroke={LINES} strokeWidth={9} strokeLinecap="round" />
        </Svg>
      </View>
    )
  }
  if (kind === 'selfie' || kind === 'profile_photo') {
    return (
      <View aria-hidden>
        <Svg width={180} height={200} viewBox="0 0 180 200">
          <Ellipse
            cx={90}
            cy={100}
            rx={82}
            ry={94}
            fill={K.white}
            stroke={K.ink}
            strokeWidth={6}
            strokeDasharray="2 14"
            strokeLinecap="round"
          />
          <Circle cx={90} cy={82} r={30} fill={K.ink} />
          <Path
            d="M38 168c4-32 26-46 52-46s48 14 52 46c-14 14-32 21-52 21s-38-7-52-21Z"
            fill={K.ink}
          />
          <Path d="M78 88c6 8 18 8 24 0" fill="none" stroke={K.sun} strokeWidth={5} strokeLinecap="round" />
        </Svg>
      </View>
    )
  }
  return (
    <View aria-hidden>
      <Svg width={130} height={160} viewBox="0 0 130 160">
        <Path
          d="M14 4H88L126 42V144A12 12 0 0 1 114 156H16A12 12 0 0 1 4 144V14A10 10 0 0 1 14 4Z"
          fill={K.white}
        />
        <Path d="M88 4V32A10 10 0 0 0 98 42H126Z" fill={K.sun} />
        <Path d="M26 68H104M26 90H104M26 112H72" stroke={LINES} strokeWidth={8} strokeLinecap="round" />
        <Circle cx={98} cy={126} r={20} fill={K.leaf} />
        <Path
          d="M89 126l6 6 12-12"
          fill="none"
          stroke={K.white}
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  )
}
