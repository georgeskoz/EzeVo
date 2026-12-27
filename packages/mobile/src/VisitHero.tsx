import type { BookingStatus } from '@marketplace/core'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { House } from './Drawings'
import { K } from './look'
import { Bars, Body, type Hero, Title, type Tone, useRoomy } from './ui'

/** How far a visit is, out of five: the lights in the house, and the bars. */
export const VISIT_STEP: Record<BookingStatus, number> = {
  requested: 1,
  accepted: 2,
  on_the_way: 3,
  arrived: 3,
  in_progress: 4,
  finished: 5,
  cancelled: 0,
  no_match: 0,
}

/** The coloured top of a visit's page, the same way for the customer and the cleaner. */
export function visitHero(props: {
  tone: Tone
  status: BookingStatus
  title: string
  reference: string
  children?: ReactNode
}): Hero {
  return {
    tone: props.tone,
    end: <Body small>{props.reference}</Body>,
    children: <Inside {...props} />,
  }
}

function Inside({ tone, status, title, children }: Parameters<typeof visitHero>[0]) {
  const step = VISIT_STEP[status]
  const roomy = useRoomy()
  const roof = tone === 'brand' || tone === 'ink' ? K.sun : tone === 'express' ? K.ink : status === 'cancelled' ? '#8593A8' : K.brand
  return (
    <>
      <View className="flex-row items-end gap-3">
        <View className="flex-1 pb-1.5">
          <Title>{title}</Title>
        </View>
        <House lit={step} width={roomy ? 190 : 120} roof={roof} off={tone === 'ink' ? '#5A6D8C' : '#C6D0E2'} />
      </View>
      {step > 0 && <Bars ink at={step} of={5} />}
      {children}
    </>
  )
}
