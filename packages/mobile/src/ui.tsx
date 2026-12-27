import { type ReactNode, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  TextInput,
  type TextInputProps,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api } from './connect'
import { useLanguage, useSharedStrings } from './language'
import { isWeb } from './website'

export const FOCUS = 'web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-offset-2 web:outline-sun'

// On a computer, the footer becomes a card beside the page instead of a bar under it.
const PAGE = 1040
const ASIDE = 344

export function Screen(props: {
  title?: string
  /** Where this page is in a series, such as "Step 1 of 3". */
  step?: string
  onBack?: () => void
  children: ReactNode
  footer?: ReactNode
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
  const { width } = useWindowDimensions()
  const roomy = isWeb && width >= 1024
  const follows = roomy && !!props.footerFollows
  const aside = roomy && !!props.footer && !props.startAtEnd && !follows
  const page = aside || (roomy && props.wide) ? PAGE : roomy ? 640 : 560
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-ground"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => props.startAtEnd && scroll.current?.scrollToEnd({ animated: false })}
        className="flex-1"
        contentContainerClassName="w-full self-center gap-6 px-5 pb-8"
        contentContainerStyle={{
          maxWidth: page,
          paddingTop: insets.top + (roomy ? 32 : 12),
          paddingRight: aside ? ASIDE + 52 : 20,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {props.title && (
          <View className="flex-row items-center gap-1">
            {props.onBack && (
              <Pressable
                role="button"
                aria-label={t.back}
                onPress={props.onBack}
                className={`-ml-3 h-11 w-11 items-center justify-center rounded-xl ${FOCUS}`}
              >
                <View className="ml-1 h-3 w-3 -rotate-45 border-l-2 border-t-2 border-ink" />
              </Pressable>
            )}
            <Text role="heading" aria-level={1} className="flex-1 font-title text-[22px] text-ink">
              {props.title}
            </Text>
            {props.step && (
              <Text className="font-medium text-[15px] text-muted">{props.step}</Text>
            )}
          </View>
        )}
        {props.children}
        {follows && <View className="gap-3">{props.footer}</View>}
      </ScrollView>
      {props.footer && !follows && (
        <View
          className={
            aside
              ? 'absolute rounded-2xl border border-line bg-white pt-1.5'
              : 'border-t border-line bg-white'
          }
          style={
            aside
              ? { width: ASIDE, top: 32, right: Math.max((width - PAGE) / 2, 0) + 20, paddingBottom: 20 }
              : { paddingBottom: Math.max(insets.bottom, 16) }
          }
        >
          <View
            className="w-full gap-3 self-center px-5 pt-3.5"
            style={{ maxWidth: roomy ? 640 : 560 }}
          >
            {props.footer}
          </View>
        </View>
      )}
      {props.tabs}
    </KeyboardAvoidingView>
  )
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text role="heading" aria-level={2} className="font-title text-lg text-ink">
      {children}
    </Text>
  )
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text className={`font-body text-base leading-[23px] ${muted ? 'text-muted' : 'text-ink'}`}>
      {children}
    </Text>
  )
}

export function Card({ children }: { children: ReactNode }) {
  return <View className="gap-3 rounded-2xl border border-line bg-white p-[18px]">{children}</View>
}

const BUTTONS = {
  primary: { box: 'bg-brand active:bg-brand-dark', text: 'text-white', spinner: '#fff' },
  dark: { box: 'bg-ink active:opacity-90', text: 'text-white', spinner: '#fff' },
  plain: { box: 'border border-line bg-white active:bg-ground', text: 'text-ink', spinner: '#13233B' },
  sun: { box: 'bg-sun active:opacity-90', text: 'text-ink', spinner: '#13233B' },
  danger: { box: 'bg-danger active:opacity-90', text: 'text-white', spinner: '#fff' },
}

export function Button(props: {
  label: string
  onPress: () => void
  kind?: keyof typeof BUTTONS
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
      className={`min-h-[52px] flex-row items-center justify-center gap-3 rounded-xl px-4 py-3 ${kind.box} ${props.disabled ? 'opacity-40' : ''} ${FOCUS}`}
    >
      {props.busy && <ActivityIndicator color={kind.spinner} />}
      <Text className={`text-center font-semibold text-base ${kind.text}`}>{props.label}</Text>
    </Pressable>
  )
}

export interface Option<T> {
  value: T
  label: string
  detail?: string
}

/** One choice out of a few, laid out in equal columns. */
export function Choices<T extends string | number>(props: {
  label: string
  hideLabel?: boolean
  columns: 1 | 2 | 3 | 4
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}) {
  const width = { 1: 'w-full', 2: 'w-1/2', 3: 'w-1/3', 4: 'w-1/4' }[props.columns]
  return (
    <View className="gap-2.5">
      {!props.hideLabel && <Heading>{props.label}</Heading>}
      <View role="radiogroup" aria-label={props.label} className="-m-1 flex-row flex-wrap">
        {props.options.map((option) => {
          const on = option.value === props.value
          return (
            <View key={option.value} className={`${width} p-1`}>
              <Pressable
                role="radio"
                aria-checked={on}
                onPress={() => props.onChange(option.value)}
                className={`min-h-[48px] flex-1 justify-center rounded-xl border-2 px-2 py-2 ${
                  props.columns === 1 ? 'flex-row items-center px-4' : 'items-center'
                } ${on ? 'border-brand bg-brand-soft' : 'border-line bg-white'} ${FOCUS}`}
              >
                <Text
                  className={`text-[15px] text-ink web:max-[359px]:text-[13px] ${on ? 'font-bold' : 'font-medium'} ${
                    props.columns === 1 ? 'flex-1' : 'text-center'
                  }`}
                >
                  {option.label}
                </Text>
                {option.detail && (
                  <Text className="font-body text-[15px] text-muted">{option.detail}</Text>
                )}
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}

export function Check(props: {
  label: string
  detail?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={props.checked}
      onPress={() => props.onChange(!props.checked)}
      className={`min-h-[50px] flex-row items-center gap-3 rounded-lg ${FOCUS}`}
    >
      <View
        className={`h-[22px] w-[22px] items-center justify-center rounded-md border-2 ${
          props.checked ? 'border-brand bg-brand' : 'border-field bg-white'
        }`}
      >
        {props.checked && (
          <View className="-mt-0.5 h-3 w-1.5 rotate-45 border-b-2 border-r-2 border-white" />
        )}
      </View>
      <Text className="flex-1 font-body text-base text-ink">{props.label}</Text>
      {props.detail && <Text className="font-body text-base text-muted">{props.detail}</Text>}
    </Pressable>
  )
}

export function ErrorText({ children }: { children?: string | null | false }) {
  if (!children) return null
  return (
    <Text role="alert" className="font-medium text-[15px] text-danger">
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
        <Button kind="plain" label={t.showAll(items.length)} onPress={() => setAll(true)} />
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
  return (
    <View className="gap-1.5">
      <Text className="font-semibold text-base text-ink">{label}</Text>
      <TextInput
        aria-label={label}
        {...input}
        className={`min-h-[50px] rounded-xl border bg-white px-3.5 font-body text-base text-ink ${
          error ? 'border-danger' : 'border-line'
        } ${input.multiline ? 'min-h-[92px] py-3' : ''} ${FOCUS}`}
        textAlignVertical={input.multiline ? 'top' : 'center'}
      />
      {help && !error && <Text className="font-body text-[15px] text-muted">{help}</Text>}
      <ErrorText>{error}</ErrorText>
    </View>
  )
}

export function PriceRow(props: { label: string; amount: string; strong?: boolean }) {
  const style = props.strong ? 'font-bold text-lg' : 'font-body text-base'
  return (
    <View className="flex-row justify-between gap-4">
      <Text className={`flex-1 text-ink ${style}`}>{props.label}</Text>
      <Text className={`text-ink ${style}`}>{props.amount}</Text>
    </View>
  )
}

/** Shown while a page's data loads, or in its place when loading fails. */
export function Loading(props: { failed: boolean; onRetry: () => void }) {
  const t = useSharedStrings()
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-ground p-8">
      {props.failed ? (
        <>
          <Body>{t.loadFailed}</Body>
          <Button label={t.retry} onPress={props.onRetry} />
        </>
      ) : (
        <ActivityIndicator size="large" color="#1F4BD8" aria-label={t.loading} />
      )}
    </View>
  )
}

/** The coloured block at the top of a page that says where things stand. */
export function Banner(props: { title: string; quiet?: boolean; children?: ReactNode }) {
  return (
    <View className={`gap-1.5 rounded-[20px] p-[22px] ${props.quiet ? 'bg-line' : 'bg-sun'}`}>
      <Text role="heading" className="font-display text-[26px] leading-[30px] text-ink">
        {props.title}
      </Text>
      {props.children}
    </View>
  )
}

export function LanguageSwitch() {
  const { lang, setLang } = useLanguage()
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
      className={`min-h-[44px] justify-center rounded-lg px-2 ${FOCUS}`}
    >
      <Text className="font-semibold text-base text-brand">{other}</Text>
    </Pressable>
  )
}
