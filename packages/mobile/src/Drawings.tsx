import { type ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Circle, G, Path, Rect } from 'react-native-svg'
import { isPro } from './connect'
import { K } from './look'

const spark = (x: number, y: number, r: number) => {
  const s = r * 0.26
  return `M${x} ${y - r}L${x + s} ${y - s}L${x + r} ${y}L${x + s} ${y + s}L${x} ${y + r}L${x - s} ${y + s}L${x - r} ${y}L${x - s} ${y - s}Z`
}
const SPARKS = [spark(12, 30, 11), spark(150, 30, 9), spark(30, 12, 6), spark(148, 108, 6)].join('')

/** The house whose windows light up as a visit, or an application, moves along. */
export function House(props: {
  /** How many of its five lights are on. */
  lit: number
  width?: number
  body?: string
  roof?: string
  off?: string
  sparks?: string
}) {
  const { lit, width = 128, body = K.white, roof = K.sun, off = '#AEBCD6', sparks = K.white } = props
  const light = (n: number) => (lit >= n ? '#FFC421' : off)
  const pane = (x: number, n: number) => (
    <>
      <Rect x={x} y={78} width={28} height={22} rx={4} fill={light(n)} />
      <Path d={`M${x + 14} 78V100M${x} 89H${x + 28}`} stroke={body} strokeWidth={2.5} />
    </>
  )
  return (
    <View aria-hidden style={{ width, height: Math.round(width * 0.95) }}>
      <Svg width={width} height={Math.round(width * 0.95)} viewBox="0 0 160 152">
        <Rect x={110} y={20} width={15} height={36} rx={3} fill={roof} />
        <Path d="M80 24L132 66V136a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6V66Z" fill={body} />
        <Path
          d="M16 70L80 18L144 70"
          fill="none"
          stroke={roof}
          strokeWidth={13}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pane(42, 3)}
        {pane(90, 4)}
        <Rect x={42} y={110} width={32} height={20} rx={4} fill={light(2)} />
        <Path d="M58 110V130" stroke={body} strokeWidth={2.5} />
        <Path d="M92 142V116a12 12 0 0 1 24 0V142Z" fill={light(1)} />
        <Circle cx={111} cy={128} r={2} fill={K.ink} />
        <Circle cx={80} cy={55} r={8} fill={light(5)} />
        {lit >= 5 && <Path d={SPARKS} fill={sparks} />}
      </Svg>
    </View>
  )
}

const BLUE = { near: '#3D68EE', far: '#345FE6', off: '#1F4BD8', tree: '#1638AD' }
const DARK = { near: '#253A5E', far: '#2C4470', off: '#13233B', tree: '#31507F' }

/** A window is its place in the house, and whether it is lit. */
type Pane = [x: number, y: number, lit: boolean]

const WIDTH = 428

/** One stretch of the street. In `yours`, the white house with the yellow roof is there. */
function Block({ yours }: { yours: boolean }): ReactNode {
  const look = isPro() ? DARK : BLUE
  const house = (x: number, width: number, height: number, fill: string, panes: Pane[], roof?: string) => {
    const top = 112 - height
    const eaves = top + width * 0.36
    return (
      <G key={x}>
        <Path d={`M${x} 112V${eaves}L${x + width / 2} ${top}L${x + width} ${eaves}V112Z`} fill={fill} />
        {roof && (
          <Path
            d={`M${x - 3} ${eaves + 2}L${x + width / 2} ${top}L${x + width + 3} ${eaves + 2}`}
            fill="none"
            stroke={roof}
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {panes.map(([px, py, lit]) => (
          <Rect
            key={`${px} ${py}`}
            x={x + px}
            y={top + py}
            width={11}
            height={12}
            rx={2.5}
            fill={lit ? K.sun : look.off}
          />
        ))}
      </G>
    )
  }
  const tree = (x: number, r: number) => (
    <>
      <Path d={`M${x} 112V${112 - r * 1.5}`} stroke={look.tree} strokeWidth={4} />
      <Circle cx={x} cy={112 - r * 1.9} r={r} fill={look.tree} />
    </>
  )
  return (
    <>
      {house(-14, 66, 72, look.near, [[14, 34, true], [40, 34, false], [14, 54, false], [40, 54, false]])}
      {house(98, 56, 92, look.near, [[12, 34, false], [33, 34, true], [12, 56, true], [33, 56, false]])}
      {tree(70, 15)}
      {house(
        166,
        84,
        86,
        yours ? K.white : look.far,
        [[18, 42, true], [55, 42, true], [18, 64, true]],
        yours ? K.sun : look.near,
      )}
      <Path d="M221 112V96a7.5 7.5 0 0 1 15 0V112Z" fill={look.off} />
      {tree(272, 17)}
      {house(296, 54, 78, look.near, [[11, 32, true], [32, 32, false], [11, 54, false], [32, 54, true]])}
      {house(346, 64, 98, look.far, [[14, 38, false], [36, 38, true], [14, 62, true]])}
    </>
  )
}

/** The street along the bottom of a home page. `wide` fills a computer screen. */
export function Street({ wide }: { wide?: boolean }) {
  return (
    <View aria-hidden className="w-full items-center overflow-hidden" style={{ height: wide ? 150 : 112 }}>
      <Svg
        width={wide ? '100%' : 390}
        height={wide ? 150 : 112}
        viewBox={wide ? '-14 0 1700 112' : '0 0 390 112'}
        preserveAspectRatio="xMidYMax slice"
      >
        {wide ? (
          <>
            <Block yours={false} />
            <G transform={`translate(${WIDTH} 0)`}>
              <Block yours />
            </G>
            <G transform={`translate(${WIDTH * 2 + 396} 0) scale(-1 1)`}>
              <Block yours={false} />
            </G>
            <G transform={`translate(${WIDTH * 3} 0)`}>
              <Block yours={false} />
            </G>
          </>
        ) : (
          <Block yours />
        )}
      </Svg>
    </View>
  )
}
