import AsyncStorage from '@react-native-async-storage/async-storage'
import { type ReactNode, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { isPro } from './connect'
import { Street } from './Drawings'
import { Icon, type IconName, Tile } from './Icon'
import { useSharedStrings } from './language'
import { Logo } from './Logo'
import { K } from './look'
import { Bars, Body, Button, FOCUS, LanguageSwitch, Screen, Title } from './ui'

/** One line of a screen of the introduction: an icon, or a number for steps in order. */
export interface IntroPoint {
  text: string
  icon?: IconName
  number?: number
  /** A small word above the text, such as "Country". */
  label?: string
}

export interface IntroSlide {
  icon: IconName
  kicker: string
  title: string
  text: string
  points: IntroPoint[]
  note?: string
  /** Express: the warm colour. */
  hot?: boolean
}

/** Whether this phone has been shown the introduction. Kept on the phone only. */
export const useIntroSeen = create<{ seen: boolean; markSeen(): void }>()(
  persist(
    (set) => ({ seen: false, markSeen: () => set({ seen: true }) }),
    { name: 'intro', storage: createJSONStorage(() => AsyncStorage) },
  ),
)

/** False until the phone has said whether the introduction was seen, so it never flashes. */
export function useIntroReady() {
  const [ready, setReady] = useState(useIntroSeen.persist.hasHydrated())
  useEffect(() => {
    if (ready) return
    const stop = useIntroSeen.persist.onFinishHydration(() => setReady(true))
    if (useIntroSeen.persist.hasHydrated()) setReady(true)
    return stop
  }, [ready])
  return ready
}

/**
 * The first screens of an app, shown once on a phone: what it does and how it works.
 * `finish` replaces the buttons on the last screen; without it, Next there calls `onDone`.
 * Skip goes to the last screen when there is a `finish`, and calls `onDone` otherwise.
 */
export function Intro(props: { slides: IntroSlide[]; onDone: () => void; finish?: ReactNode }) {
  const t = useSharedStrings()
  const [at, setAt] = useState(0)
  const { slides, finish } = props
  const last = slides.length - 1
  const slide = slides[Math.min(at, last)]
  if (!slide) return null
  const isLast = at >= last
  const pro = isPro()
  const next = () => (isLast ? props.onDone() : setAt(at + 1))
  const skip = () => (finish ? setAt(last) : props.onDone())
  const showSkip = !(isLast && finish)

  return (
    <Screen
      hero={{
        tone: pro ? 'ink' : 'brand',
        top: (
          <View className="flex-row items-center justify-between gap-2 pb-1">
            <Logo />
            <View className="flex-row items-center gap-1">
              <LanguageSwitch />
              {showSkip && (
                <Pressable
                  role="button"
                  onPress={skip}
                  className={`min-h-[44px] justify-center rounded-full px-3 ${FOCUS}`}
                >
                  <Text className="font-bold text-[15px] text-white">{t.skip}</Text>
                </Pressable>
              )}
            </View>
          </View>
        ),
        under: <Street />,
        children: (
          <View className="items-center py-2">
            <View
              className="h-[112px] w-[112px] items-center justify-center rounded-[38px]"
              style={{ backgroundColor: slide.hot ? K.express : K.white }}
            >
              <Icon name={slide.icon} size={58} color={pro || slide.hot ? K.ink : K.brand} weight={1.9} />
            </View>
          </View>
        ),
      }}
      footer={
        <>
          <View aria-label={t.introStep(at + 1, slides.length)}>
            <Bars at={at + 1} of={slides.length} ink />
          </View>
          {isLast && finish ? (
            finish
          ) : (
            <View className="flex-row gap-2.5">
              {at > 0 && <Button kind="plain" label={t.back} onPress={() => setAt(at - 1)} />}
              <View className="flex-1">
                <Button kind="sun" icon="right" label={t.introNext} onPress={next} />
              </View>
            </View>
          )}
        </>
      }
    >
      <View className="gap-2">
        <Text className={`font-bold text-sm tracking-[0.3px] ${slide.hot ? 'text-[#B4461B]' : pro ? 'text-[#8A6100]' : 'text-brand'}`}>
          {slide.kicker}
        </Text>
        <Title size="small">{slide.title}</Title>
        <Body>{slide.text}</Body>
      </View>
      <View className="rounded-[24px] bg-white px-4 py-1">
        {slide.points.map((point, i) => (
          <View
            key={point.text}
            className={`min-h-[56px] flex-row items-center gap-3 py-2 ${i ? 'border-t border-line' : ''}`}
          >
            {point.number ? (
              <View className="h-[40px] w-[40px] items-center justify-center rounded-[13px] bg-sun-soft">
                <Text className="font-name text-lg text-ink">{point.number}</Text>
              </View>
            ) : (
              <Tile
                name={point.icon ?? 'check'}
                size={40}
                bg={slide.hot ? '#FFE1D3' : pro ? K.sunSoft : K.sky}
                color={slide.hot || pro ? K.ink : K.brand}
              />
            )}
            <View className="flex-1">
              {point.label && <Body small muted>{point.label}</Body>}
              <Body strong>{point.text}</Body>
            </View>
          </View>
        ))}
      </View>
      {slide.note && <Body muted>{slide.note}</Body>}
    </Screen>
  )
}
