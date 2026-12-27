import type { ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { isPro } from './connect'
import { K } from './look'

const ICONS = {
  home: (
    <>
      <Path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" />
      <Path d="M10 20.5v-6h4v6" />
    </>
  ),
  calendar: (
    <>
      <Rect x={3.5} y={5} width={17} height={15.5} rx={3} />
      <Path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" />
    </>
  ),
  chat: <Path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" />,
  help: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M9.5 9.7a2.6 2.6 0 1 1 3.7 2.3c-.8.4-1.2.9-1.2 1.7M12 16.6v.1" />
    </>
  ),
  right: <Path d="M9 5l7 7-7 7" />,
  left: <Path d="M15 5l-7 7 7 7" />,
  down: <Path d="M5 9l7 7 7-7" />,
  up: <Path d="M5 15l7-7 7 7" />,
  pin: (
    <>
      <Path d="M12 21c4.5-4.7 7-8 7-11a7 7 0 1 0-14 0c0 3 2.5 6.3 7 11z" />
      <Circle cx={12} cy={10} r={2.5} />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7v5.2l3.4 2" />
    </>
  ),
  key: (
    <>
      <Circle cx={8} cy={15.5} r={4} />
      <Path d="M11 12.5L19.5 4M16 7.5l3 3" />
    </>
  ),
  paw: (
    <>
      <Path d="M12 12.5c-2.6 0-4.7 2.5-4.7 4.7 0 1.7 1.3 2.5 2.7 2.2 1.3-.3 2.7-.3 4 0 1.4.3 2.7-.5 2.7-2.2 0-2.2-2.1-4.7-4.7-4.7z" />
      <Path d="M5.5 10.5v.6M9.5 6.5v.8M14.5 6.5v.8M18.5 10.5v.6" strokeWidth={3.4} />
    </>
  ),
  spray: <Path d="M9 10h6l1 3v6.5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 19.5V13zM10 10V7h4v3M10 7V4.5h5.5L17 7h-3M19.5 4v.1M19.5 7.5v.1" />,
  bolt: <Path d="M13.5 3L5 13.5h6L10 21l9-11h-6z" />,
  sparkle: <Path d="M12 3.5l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2z" />,
  check: <Path d="M5 12.5l4.7 4.7L19.5 7" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  x: <Path d="M6 6l12 12M18 6L6 18" />,
  phone: <Path d="M5 4h3.5l1.7 4.5-2.2 1.6a12 12 0 0 0 5.9 5.9l1.6-2.2L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4z" />,
  card: (
    <>
      <Rect x={3} y={5.5} width={18} height={13} rx={2.5} />
      <Path d="M3 10h18M7 15h3" />
    </>
  ),
  tag: (
    <>
      <Path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-7.5 7.5L4 11.5z" />
      <Path d="M8.3 8.3v.1" strokeWidth={3} />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <Circle cx={12} cy={13} r={3.5} />
    </>
  ),
  file: (
    <>
      <Path d="M6.5 3.5H14l4 4v12a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
      <Path d="M9 12h6M9 16h4" />
    </>
  ),
  shield: (
    <>
      <Path d="M12 3.5l7 2.5v5.5c0 4.3-2.8 7.4-7 9-4.2-1.6-7-4.7-7-9V6z" />
      <Path d="M9 12l2.2 2.2L15.2 10" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5z" />
    </>
  ),
  signOut: <Path d="M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14M10 12h10M16.5 8.5L20 12l-3.5 3.5" />,
  trash: <Path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5M13.5 11v5" />,
  directions: <Path d="M20 4L4 10.5l7 2.5 2.5 7z" />,
  repeat: <Path d="M4 11.5a7 7 0 0 1 12-4.5l2.5 2.5M18.5 5v4.5H14M20 12.5a7 7 0 0 1-12 4.5l-2.5-2.5M5.5 19v-4.5H10" />,
  bath: <Path d="M3.5 12h17v2a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 14zM6 12V6a2 2 0 0 1 4 0M7.5 18.5L6.5 21M16.5 18.5l1 2.5" />,
  oven: (
    <>
      <Rect x={4} y={4} width={16} height={16.5} rx={2.5} />
      <Path d="M4 9h16M7.5 12.5h9v4.5h-9zM8 6.5v.1M12 6.5v.1M16 6.5v.1" />
    </>
  ),
  fridge: (
    <>
      <Rect x={6} y={3} width={12} height={18} rx={2.5} />
      <Path d="M6 10h12M9 6v1.5M9 13v3" />
    </>
  ),
  cabinet: (
    <>
      <Rect x={4} y={4} width={16} height={16} rx={2} />
      <Path d="M12 4v16M9.5 11v2M14.5 11v2" />
    </>
  ),
  window: (
    <>
      <Rect x={4.5} y={4} width={15} height={16} rx={2} />
      <Path d="M12 4v16M4.5 12h15" />
    </>
  ),
  alert: (
    <>
      <Path d="M12 4l9 16H3z" />
      <Path d="M12 10v4.5M12 17.2v.1" />
    </>
  ),
  wrench: (
    <>
      <Path d="M14.5 7.5a4 4 0 0 1 5-3.8l-2.7 2.7.8 2.2 2.2.8 2.2-2.2" />
      <Path d="M15.5 11.5L7 20a2.1 2.1 0 0 1-3-3l8.5-8.5" />
    </>
  ),
  leaf: <Path d="M5 19C5 10 10 5 19.5 4.5 20 14 15 19 8 18M5 20.5c1-4 4-8 8-10" />,
  truck: (
    <>
      <Path d="M3 6h11v10.5H3zM14 9.5h4l3 3.5v3.5h-7" />
      <Circle cx={7.5} cy={17.5} r={2} />
      <Circle cx={17} cy={17.5} r={2} />
    </>
  ),
  box: <Path d="M4 8l8-4 8 4v8.5l-8 4-8-4zM4 8l8 4 8-4M12 12v8.5" />,
  work: (
    <>
      <Rect x={3.5} y={7.5} width={17} height={12} rx={2.5} />
      <Path d="M9 7.5V5h6v2.5M3.5 13h17" />
    </>
  ),
  chart: <Path d="M6 20v-7M12 20V5M18 20v-10" strokeWidth={3.5} />,
  target: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 12v.1" />
    </>
  ),
  send: <Path d="M12 20V5M5.5 11L12 4.5 18.5 11" />,
  heart: <Path d="M12 20C6 15.5 3.5 12.3 3.5 9a4.4 4.4 0 0 1 8.5-1.8A4.4 4.4 0 0 1 20.5 9c0 3.3-2.5 6.5-8.5 11z" />,
  bank: <Path d="M4 9.5L12 4l8 5.5zM6 12.5v5M12 12.5v5M18 12.5v5M4 20.5h16" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

/** A line drawing beside words that already say the same, so it is not read aloud. */
export function Icon(props: { name: IconName; size?: number; color?: string; weight?: number }) {
  const { name, size = 22, color = K.ink, weight = 2 } = props
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[name]}
      </Svg>
    </View>
  )
}

/** An icon on a small coloured tile. */
export function Tile(props: { name: IconName; size?: number; bg?: string; color?: string }) {
  const { name, size = 42, bg = K.sky, color = isPro() ? K.ink : K.brand } = props
  return (
    <View
      className="items-center justify-center"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.34), backgroundColor: bg }}
    >
      <Icon name={name} size={Math.round(size * 0.52)} color={color} />
    </View>
  )
}

export function Star(props: { on?: boolean; size?: number; color?: string }) {
  const { on = true, size = 18, color = K.star } = props
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={on ? color : 'none'}
        stroke={on ? color : K.field}
        strokeWidth={1.8}
        strokeLinejoin="round"
      >
        <Path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 20l1.1-6L3.4 9.8l6-.8z" />
      </Svg>
    </View>
  )
}
