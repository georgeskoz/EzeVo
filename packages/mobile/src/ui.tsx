import { StatusBar } from 'expo-status-bar'
import { type ReactNode, createContext, useContext, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, isPro } from './connect'
import { House } from './Drawings'
import { Icon, type IconName, Tile } from './Icon'
import { useLanguage, useSharedStrings } from './language'
import { K, SHADOW } from './look'
import { isSite } from './website'

export const FOCUS = 'web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-offset-2 web:outline-sun'

const PAGE = 1200
const ASIDE = 364

/** A computer screen: there is room for two columns, and the footer becomes a card beside the page. */
export function useRoomy() {
  const { width } = useWindowDimensions()
  return isSite && width >= 1024
}

const OnDark = createContext(false)
/** On a dark background, words turn white by themselves. */
export const useOnDark = () => useContext(OnDark)

const TONES = {
  white: 'bg-white',
  sky: 'bg-sky',
  skyDeep: 'bg-sky-deep',
  sun: 'bg-sun',
  sunSoft: 'bg-sun-soft',
  mint: 'bg-mint',
  quiet: 'bg-quiet',
  express: 'bg-express',
  brand: 'bg-brand',
  ink: 'bg-ink',
}
export type Tone = keyof typeof TONES
const isDark = (tone: Tone) => tone === 'brand' || tone === 'ink'

/** A coloured surface. Everything inside follows its colour. */
export function Surface(props: { tone: Tone; className?: string; children: ReactNode }) {
  return (
    <OnDark.Provider value={isDark(props.tone)}>
      <View className={`${TONES[props.tone]} ${props.className ?? ''}`}>{props.children}</View>
    </OnDark.Provider>
  )
}

export function RoundButton(props: {
  icon: IconName
  label: string
  onPress: () => void
  disabled?: boolean
  /** `ground` on a white card, `main` for the one thing to do. */
  kind?: 'white' | 'ground' | 'main'
}) {
  const { kind = 'white', disabled } = props
  const onDark = useOnDark()
  const box = { white: onDark ? 'bg-white/20' : 'bg-white', ground: 'bg-ground', main: 'bg-main' }[kind]
  const white = kind === 'main' ? !isPro() : kind === 'white' && onDark
  return (
    <Pressable
      role="button"
      aria-label={props.label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={props.onPress}
      className={`h-[46px] w-[46px] items-center justify-center rounded-full ${box} ${disabled ? 'opacity-40' : ''} ${FOCUS}`}
    >
      <Icon name={props.icon} color={white ? K.white : K.ink} weight={2.4} />
    </Pressable>
  )
}

/** How far along a series is. `ink` is for a yellow or pale background. */
export function Bars(props: { at: number; of: number; ink?: boolean }) {
  const onDark = useOnDark()
  const done = onDark ? 'bg-sun' : props.ink ? 'bg-ink' : 'bg-pick'
  const left = onDark ? 'bg-white/25' : props.ink ? 'bg-ink/20' : 'bg-[#D3DCEA]'
  return (
    <View className="flex-row gap-1.5" aria-hidden>
      {Array.from({ length: props.of }, (_, i) => (
        <View key={i} className={`h-2 flex-1 rounded-full ${i < props.at ? done : left}`} />
      ))}
    </View>
  )
}

export interface Hero {
  tone: Tone
  children: ReactNode
  /** In place of the way back: the logo, on a home page. */
  top?: ReactNode
  /** Beside the way back. */
  end?: ReactNode
  /** Reaches both edges, along the bottom: the street. */
  under?: ReactNode
}

function HeroBox({ hero, onBack, page }: { hero: Hero; onBack?: () => void; page: number }) {
  const t = useSharedStrings()
  const insets = useSafeAreaInsets()
  const roomy = useRoomy()
  // On the website, only a home page's colour runs on into the menu above it.
  const card = isSite && !!onBack
  const inside = (
    <View
      className={`w-full gap-4 self-center px-5 ${roomy ? 'pb-9' : 'pb-6'}`}
      style={{ maxWidth: page, paddingTop: isSite ? (card ? 18 : 14) : insets.top + 16 }}
    >
      {hero.top ??
        (onBack && (
          <View className="flex-row items-center justify-between gap-3">
            <RoundButton icon="left" label={t.back} onPress={onBack} />
            {hero.end}
          </View>
        ))}
      {hero.children}
    </View>
  )
  return card ? (
    <View className="w-full self-center px-5 pt-4" style={{ maxWidth: page }}>
      <Surface tone={hero.tone} className="rounded-[34px]">
        {inside}
      </Surface>
    </View>
  ) : (
    <Surface tone={hero.tone} className={`overflow-hidden ${roomy ? 'rounded-b-[56px]' : 'rounded-b-[34px]'}`}>
      {inside}
      {hero.under}
    </Surface>
  )
}

export function Screen(props: {
  title?: string
  /** Where this page is in a series, such as "Step 1 of 4", and the same as bars. */
  step?: string
  bars?: [at: number, of: number]
  onBack?: () => void
  /** Before the title, such as a face. */
  before?: ReactNode
  /** Under the title, in small. */
  subtitle?: string
  /** After the title, such as a button to call. */
  after?: ReactNode
  /** A coloured top in place of the title. */
  hero?: Hero
  children: ReactNode
  footer?: ReactNode
  /** The colour of the footer when it is a card beside the page, on a computer. */
  asideTone?: Tone
  /** For a page with one short question: on a computer the footer comes right under it. */
  footerFollows?: boolean
  /** The app's main pages, along the bottom of a phone. */
  tabs?: ReactNode
  /** For conversations: keeps the newest message in view. */
  startAtEnd?: boolean
  /** For pages with columns: uses the full width of a computer screen. */
  wide?: boolean
}) {
  const scroll = useRef<ScrollViewInstance>(null)
  const t = useSharedStrings()
  const insets = useSafeAreaInsets()
  const roomy = useRoomy()
  const { hero, bars, footer } = props
  const follows = roomy && !!props.footerFollows
  const aside = roomy && !!footer && !props.startAtEnd && !follows
  const page = aside || (roomy && props.wide) ? PAGE : roomy ? 680 : 560
  const title = roomy ? 'text-[42px] leading-[46px]' : 'text-[23px] leading-[27px]'
  const content = (
    <>
      {props.children}
      {follows && <View className="gap-2.5">{footer}</View>}
    </>
  )
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-ground"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style={hero && isDark(hero.tone) ? 'light' : 'dark'} />
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => props.startAtEnd && scroll.current?.scrollToEnd({ animated: false })}
        className="flex-1"
        contentContainerClassName="grow"
        keyboardShouldPersistTaps="handled"
      >
        {hero && <HeroBox hero={hero} onBack={props.onBack} page={page} />}
        <View
          className={`w-full grow self-center px-5 pb-7 ${roomy ? 'gap-6' : 'gap-[18px]'} ${props.startAtEnd ? 'justify-end' : ''}`}
          style={{
            maxWidth: page,
            paddingTop: hero ? (roomy ? 30 : 18) : roomy ? 28 : isSite ? 16 : insets.top + 16,
          }}
        >
          {props.title && !hero && (
            <View className={`gap-4 ${props.startAtEnd ? 'mb-auto' : ''}`}>
              <View className="flex-row items-center gap-3 web:max-[359px]:gap-2">
                {props.onBack && <RoundButton icon="left" label={t.back} onPress={props.onBack} />}
                {props.before}
                <View className="flex-1">
                  <Text role="heading" aria-level={1} className={`font-title tracking-[-0.5px] text-ink ${title} web:max-[359px]:text-xl web:max-[359px]:leading-6`}>
                    {props.title}
                  </Text>
                  {props.subtitle && <Text className="font-body text-sm text-muted">{props.subtitle}</Text>}
                </View>
                {props.step && (
                  <View>
                    <Badge>{props.step}</Badge>
                  </View>
                )}
                {props.after}
              </View>
              {bars && <Bars at={bars[0]} of={bars[1]} />}
            </View>
          )}
          {aside ? (
            <View className="flex-row items-start gap-7">
              <View className="flex-1 gap-6">{content}</View>
              <View className="web:sticky web:top-6" style={{ width: ASIDE }}>
                <Surface tone={props.asideTone ?? 'white'} className="gap-3 rounded-[34px] p-6">
                  {footer}
                </Surface>
              </View>
            </View>
          ) : (
            content
          )}
        </View>
      </ScrollView>
      {footer && !follows && !aside && (
        <View
          className="rounded-t-[28px] bg-white"
          style={{ paddingBottom: Math.max(insets.bottom, 20), ...SHADOW }}
        >
          <View className="w-full gap-2.5 self-center px-5 pt-[18px]" style={{ maxWidth: roomy ? 680 : 560 }}>
            {footer}
          </View>
        </View>
      )}
      {props.tabs}
    </KeyboardAvoidingView>
  )
}

/** Two columns on a computer. On a phone, one after the other. */
export function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  if (!useRoomy()) {
    return (
      <>
        {main}
        {side}
      </>
    )
  }
  return (
    <View className="flex-row items-start gap-7">
      <View className="flex-[3] gap-6">{main}</View>
      <View className="flex-[2] gap-6">{side}</View>
    </View>
  )
}

/** The largest words of a page, on its coloured top or in the middle of it. */
export function Title(props: { children: ReactNode; size?: 'huge' | 'large' | 'small' }) {
  const roomy = useRoomy()
  const size = {
    huge: roomy ? 'text-[72px] leading-[72px]' : 'text-[40px] leading-[43px]',
    large: roomy ? 'text-[52px] leading-[54px]' : 'text-[32px] leading-[35px] web:max-[359px]:text-[26px] web:max-[359px]:leading-[30px]',
    small: roomy ? 'text-[34px] leading-[38px]' : 'text-[28px] leading-[32px]',
  }[props.size ?? 'large']
  return (
    <Text
      role="heading"
      aria-level={1}
      className={`font-title tracking-[-0.7px] ${size} ${useOnDark() ? 'text-white' : 'text-ink'}`}
    >
      {props.children}
    </Text>
  )
}

export function Heading({ children, large }: { children: ReactNode; large?: boolean }) {
  return (
    <Text
      role="heading"
      aria-level={2}
      className={`font-title tracking-[-0.2px] ${large ? 'text-2xl' : 'text-xl'} ${useOnDark() ? 'text-white' : 'text-ink'}`}
    >
      {children}
    </Text>
  )
}

export function Body(props: { children: ReactNode; muted?: boolean; strong?: boolean; small?: boolean; center?: boolean }) {
  const onDark = useOnDark()
  const color = onDark ? (props.muted ? 'text-[#DCE5F5]' : 'text-white') : props.muted ? 'text-muted' : 'text-ink'
  const size = props.small ? 'text-sm leading-5' : props.muted ? 'text-[15px] leading-[22px]' : 'text-base leading-[23px]'
  return (
    <Text className={`${props.strong ? 'font-bold' : 'font-body'} ${size} ${color} ${props.center ? 'text-center' : ''}`}>
      {props.children}
    </Text>
  )
}

/** A large figure: a price, or what a week brought in. */
export function Figure({ children, size = 34 }: { children: ReactNode; size?: number }) {
  return (
    <Text
      className={`font-title tracking-[-0.7px] ${useOnDark() ? 'text-white' : 'text-ink'}`}
      style={{ fontSize: size, lineHeight: Math.round(size * 1.12) }}
    >
      {children}
    </Text>
  )
}

export function Card({ children, tone = 'white' }: { children: ReactNode; tone?: Tone }) {
  return (
    <Surface tone={tone} className="gap-3.5 rounded-[26px] p-5">
      {children}
    </Surface>
  )
}

/** Between two parts of one card. */
export const Rule = () => <View className="h-px bg-line" />

/** An icon with a few words beside it. */
export function Note(props: { icon: IconName; children: ReactNode; tone?: Tone }) {
  const onDark = props.tone ? isDark(props.tone) : false
  return (
    <Surface tone={props.tone ?? 'sky'} className="flex-row items-center gap-3 rounded-[22px] px-4 py-3.5">
      <Icon name={props.icon} color={onDark ? K.sun : props.tone === 'sky' || !props.tone ? K.brand : K.ink} />
      <View className="flex-1">{props.children}</View>
    </Surface>
  )
}

export function Badge(props: { children: ReactNode; tone?: Tone; icon?: IconName }) {
  const { tone = 'sky' } = props
  const color = isDark(tone) ? 'text-white' : tone === 'mint' ? 'text-leaf' : tone === 'sky' ? 'text-onsky' : 'text-ink'
  const line = isDark(tone) ? K.white : tone === 'mint' ? K.leaf : tone === 'sky' && !isPro() ? K.deep : K.ink
  return (
    <View className={`max-w-full flex-row items-center gap-1.5 self-start rounded-[13px] px-[11px] py-[5px] ${TONES[tone]}`}>
      {props.icon && <Icon name={props.icon} size={15} color={line} weight={2.6} />}
      <Text className={`shrink font-bold text-sm ${color}`}>{props.children}</Text>
    </View>
  )
}

/** What something is, beside an icon: when, where, how long. */
export function Fact(props: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <View className="flex-row items-center gap-3">
      <Tile name={props.icon} size={40} />
      <View className="flex-1">
        <Text className="font-body text-sm text-muted">{props.label}</Text>
        <Text className="font-semibold text-base leading-[22px] text-ink">{props.children}</Text>
      </View>
    </View>
  )
}

const BUTTONS = {
  primary: { box: 'bg-main active:bg-main-dark', text: 'text-onmain', color: () => (isPro() ? K.ink : K.white) },
  dark: { box: 'bg-ink active:opacity-90', text: 'text-white', color: () => K.white },
  sun: { box: 'bg-sun active:opacity-90', text: 'text-ink', color: () => K.ink },
  express: { box: 'bg-express active:opacity-90', text: 'text-ink', color: () => K.ink },
  plain: { box: 'bg-sky active:bg-sky-deep', text: 'text-onsky', color: () => (isPro() ? K.ink : K.deep) },
  white: { box: 'bg-white active:bg-ground', text: 'text-ink', color: () => K.ink },
  /** On a dark background. */
  clear: { box: 'bg-white/20 active:bg-white/30', text: 'text-white', color: () => K.white },
  /** Words only, for the least likely choice. */
  quiet: { box: 'active:bg-sky', text: 'text-onsky', color: () => (isPro() ? K.ink : K.deep) },
  danger: { box: 'bg-danger active:opacity-90', text: 'text-white', color: () => K.white },
}

export function Button(props: {
  label: string
  onPress: () => void
  kind?: keyof typeof BUTTONS
  icon?: IconName
  small?: boolean
  busy?: boolean
  disabled?: boolean
}) {
  const kind = BUTTONS[props.kind ?? 'primary']
  return (
    <Pressable
      role="button"
      aria-busy={props.busy}
      aria-disabled={props.disabled}
      disabled={props.busy || props.disabled}
      onPress={props.onPress}
      className={`flex-row items-center justify-center gap-2.5 rounded-[28px] px-5 py-2 ${props.small ? 'min-h-[50px]' : 'min-h-[56px]'} ${kind.box} ${props.disabled ? 'opacity-45' : ''} ${FOCUS}`}
    >
      {props.busy ? (
        <ActivityIndicator color={kind.color()} />
      ) : (
        props.icon && <Icon name={props.icon} size={20} color={kind.color()} />
      )}
      <Text className={`shrink text-center font-bold ${props.small ? 'text-base' : 'text-[17px]'} leading-[21px] ${kind.text}`}>
        {props.label}
      </Text>
    </Pressable>
  )
}

/** Two buttons next to each other. */
export function Pair({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <View className="flex-row gap-2.5">
      <View className="flex-1">{children[0]}</View>
      <View className="flex-1">{children[1]}</View>
    </View>
  )
}

export interface Option<T> {
  value: T
  label: string
  detail?: string
  /** Shown, but cannot be chosen yet. */
  soon?: boolean
  /** A line of its own. */
  wide?: boolean
}

/** The round mark of the one that is chosen. */
export function TaskMark({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <View
      className={`h-7 w-7 items-center justify-center ${round ? 'rounded-full' : 'rounded-[10px]'} ${on ? 'bg-pick' : 'border-2 border-field bg-white'}`}
    >
      {on && <Icon name="check" size={18} color={isPro() ? K.sun : K.white} weight={3} />}
    </View>
  )
}

/** One choice out of a few: chips in equal columns, or one to a line on a card. */
export function Choices<T extends string | number>(props: {
  label: string
  hideLabel?: boolean
  columns: 1 | 2 | 3 | 4
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}) {
  const list = props.columns === 1
  const width = { 1: 'w-full', 2: 'w-1/2', 3: 'w-1/3', 4: 'w-1/4' }[props.columns]
  return (
    <View className="gap-2.5">
      {!props.hideLabel && <Heading>{props.label}</Heading>}
      <View
        role="radiogroup"
        aria-label={props.label}
        className={list ? 'rounded-[26px] bg-white px-[18px] py-1.5' : '-m-1 flex-row flex-wrap'}
      >
        {props.options.map((option, i) => {
          const on = option.value === props.value
          const words = (
            <>
              <Text
                className={`font-semibold leading-[19px] web:max-[359px]:text-[13px] ${props.columns > 2 ? 'text-[15px]' : 'text-base'} ${
                  list ? 'text-ink' : `text-center ${on ? 'text-white' : 'text-ink'}`
                }`}
              >
                {option.label}
              </Text>
              {option.detail && (
                <Text
                  className={`pt-0.5 font-medium text-[13px] ${list ? 'text-muted' : `text-center ${on ? 'text-white' : 'text-muted'}`}`}
                >
                  {option.detail}
                </Text>
              )}
            </>
          )
          return (
            <View key={option.value} className={list ? '' : `${option.wide ? 'w-full' : width} p-1`}>
              <Pressable
                role="radio"
                aria-checked={on}
                aria-disabled={option.soon}
                disabled={option.soon}
                onPress={() => props.onChange(option.value)}
                className={
                  list
                    ? `min-h-[60px] flex-row items-center gap-3 py-2 ${i ? 'border-t border-line' : ''} ${FOCUS}`
                    : `min-h-[52px] flex-1 items-center justify-center rounded-[18px] border-2 px-1.5 py-2 ${
                        on ? 'border-pick bg-pick' : option.soon ? 'border-line bg-line' : 'border-[#D3DCEA] bg-white'
                      } ${FOCUS}`
                }
              >
                {list ? <View className="flex-1">{words}</View> : words}
                {list && <TaskMark on={on} round />}
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}

/** Something to add or to agree to. */
export function Check(props: {
  label: string
  detail?: string
  icon?: IconName
  star?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={props.checked}
      onPress={() => props.onChange(!props.checked)}
      className={`min-h-[56px] flex-row items-center gap-3 rounded-lg py-2 ${FOCUS}`}
    >
      {props.icon && <Tile name={props.icon} size={40} />}
      <Text className="flex-1 font-medium text-base leading-[22px] text-ink">{props.label}</Text>
      {props.star}
      {props.detail && <Text className="font-semibold text-base text-muted">{props.detail}</Text>}
      <TaskMark on={props.checked} />
    </Pressable>
  )
}

/** Something that is either on or off. */
export function Toggle(props: {
  label: string
  help?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const { checked } = props
  return (
    <Pressable
      role="switch"
      aria-checked={checked}
      aria-label={props.label}
      onPress={() => props.onChange(!checked)}
      className={`min-h-[52px] flex-row items-center gap-3.5 rounded-lg py-1.5 ${FOCUS}`}
    >
      <View className="flex-1 gap-0.5">
        <Text className="font-medium text-base leading-[22px] text-ink">{props.label}</Text>
        {props.help && <Text className="font-body text-sm text-muted">{props.help}</Text>}
      </View>
      <View className={`h-8 w-[52px] rounded-full p-1 ${checked ? 'items-end bg-pick' : 'items-start bg-field'}`}>
        <View className={`h-6 w-6 rounded-full ${checked && isPro() ? 'bg-sun' : 'bg-white'}`} />
      </View>
    </Pressable>
  )
}

export function ErrorText({ children }: { children?: string | null | false }) {
  const onDark = useOnDark()
  if (!children) return null
  return (
    <Text role="alert" className={`font-semibold text-[15px] leading-[21px] ${onDark ? 'text-white' : 'text-danger'}`}>
      {children}
    </Text>
  )
}

/** By the button of a long form: names the fields to go back to, which may be out of sight. */
export function PleaseCheck({ fields }: { fields: (string | false)[] }) {
  const t = useSharedStrings()
  const names = [...new Set(fields.filter((name) => name !== false))]
  return <ErrorText>{names.length > 0 && t.pleaseCheck(names)}</ErrorText>
}

/** The first few of a list, and a button for the rest. */
export function ShortList<T>(props: {
  items: T[]
  first: number
  children: (item: T) => ReactNode
}) {
  const t = useSharedStrings()
  const [all, setAll] = useState(false)
  const { items, first } = props
  return (
    <>
      {(all ? items : items.slice(0, first)).map(props.children)}
      {!all && items.length > first && (
        <Button small kind="plain" label={t.showAll(items.length)} onPress={() => setAll(true)} />
      )}
    </>
  )
}

export function Field({
  label,
  help,
  error,
  ...input
}: { label: string; help?: string; error?: string | null | false } & TextInputProps) {
  const field = useRef<TextInputInstance>(null)
  return (
    <View className="gap-1.5">
      <Pressable
        focusable={false}
        tabIndex={-1}
        onPress={() => field.current?.focus()}
        className={`min-h-[64px] justify-center gap-0.5 rounded-[20px] border-[1.5px] bg-white px-[17px] py-2.5 web:cursor-text web:focus-within:border-pick web:focus-within:outline web:focus-within:outline-[3px] web:focus-within:outline-sun ${
          error ? 'border-danger' : 'border-edge'
        }`}
      >
        <Text className="font-semibold text-[13px] leading-[17px] text-muted">{label}</Text>
        <TextInput
          ref={field}
          aria-label={label}
          {...input}
          className={`p-0 font-medium text-[17px] text-ink web:outline-none ${input.multiline ? 'min-h-[52px]' : 'min-h-[24px]'}`}
          textAlignVertical={input.multiline ? 'top' : 'center'}
        />
      </Pressable>
      {help && !error && <Text className="px-1.5 font-body text-sm text-muted">{help}</Text>}
      <ErrorText>{error}</ErrorText>
    </View>
  )
}

export function PriceRow(props: { label: string; amount: string; strong?: boolean; saving?: boolean }) {
  const onDark = useOnDark()
  const style = props.strong ? 'font-bold text-xl' : 'font-body text-base'
  const color = onDark ? 'text-white' : props.saving ? 'text-leaf' : 'text-ink'
  return (
    <View className="flex-row items-baseline justify-between gap-4">
      <Text className={`flex-1 ${color} ${style}`}>{props.label}</Text>
      <Text className={`${color} ${style}`}>{props.amount}</Text>
    </View>
  )
}

/** Shown while a page's data loads, or in its place when loading fails. */
export function Loading(props: { failed: boolean; onRetry: () => void }) {
  const t = useSharedStrings()
  return (
    <View className="flex-1 items-center justify-center gap-5 bg-ground p-8">
      {props.failed ? (
        <>
          <House lit={0} width={170} roof={K.brand} off="#C6D0E2" />
          <Title size="small">{t.noConnection}</Title>
          <Body center>{t.loadFailed}</Body>
          <View className="w-full max-w-[320px]">
            <Button icon="repeat" label={t.retry} onPress={props.onRetry} />
          </View>
        </>
      ) : (
        <ActivityIndicator size="large" color={K.brand} aria-label={t.loading} />
      )}
    </View>
  )
}

export function LanguageSwitch() {
  const { lang, setLang } = useLanguage()
  const onDark = useOnDark()
  const other = lang === 'fr' ? 'English' : 'Français'
  return (
    <Pressable
      role="button"
      aria-label={other}
      onPress={() => {
        const next = lang === 'fr' ? 'en' : 'fr'
        setLang(next)
        // Emails follow. It is refused when nobody is signed in, and signing in sends it again.
        api.setLanguage(next).catch(() => {})
      }}
      className={`min-h-[44px] flex-row items-center gap-1.5 rounded-full px-3.5 ${onDark ? 'bg-white/15' : 'bg-white'} ${FOCUS}`}
    >
      <Icon name="globe" size={18} color={onDark ? K.white : K.ink} />
      <Text className={`font-bold text-[15px] ${onDark ? 'text-white' : 'text-ink'}`}>{other}</Text>
    </Pressable>
  )
}

/** The logo and the language, at the top of the apps' home pages. The website has them in its menu. */
export function HomeBar({ logo }: { logo: ReactNode }) {
  if (isSite) return null
  return (
    <View className="flex-row items-center justify-between gap-3 pb-1">
      {logo}
      <LanguageSwitch />
    </View>
  )
}

/** A person's first letter, where there is no photo of them. */
export function Avatar({ name, size = 58 }: { name: string; size?: number }) {
  return (
    <View
      aria-hidden
      className="items-center justify-center rounded-full bg-sun"
      style={{ width: size, height: size }}
    >
      <Text className="font-title text-ink" style={{ fontSize: Math.round(size * 0.44), lineHeight: Math.round(size * 0.56) }}>
        {name.trim().charAt(0).toUpperCase() || '·'}
      </Text>
    </View>
  )
}
