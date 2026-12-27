import { CommonActions, useLinkProps } from '@react-navigation/native'
import type { ReactNode } from 'react'
import { isPro } from './connect'
import { Icon } from './Icon'
import { useSharedStrings } from './language'
import { Logo } from './Logo'
import { K } from './look'
import type { SiteHeaderProps } from './SiteHeader'
import { LanguageSwitch, Surface, useOnDark } from './ui'
import { isBeta } from './website'

const LINK =
  'no-underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-sun'

function PageLink(props: {
  screen: string
  current: string
  className: string
  label?: string
  children: ReactNode
}) {
  const { screen } = props
  // Goes back to the page when it is already open underneath, instead of opening it twice.
  const { href, onPress } = useLinkProps<Record<string, undefined>>({
    screen,
    action: CommonActions.navigate({ name: screen, pop: true }),
  })
  return (
    <a
      href={href ?? '#'}
      onClick={onPress}
      aria-label={props.label}
      aria-current={props.current === screen ? 'page' : undefined}
      className={props.className}
    >
      {props.children}
    </a>
  )
}

function Menu({ current, links }: SiteHeaderProps) {
  const onDark = useOnDark()
  return (
    <div className="mx-auto box-border flex min-h-[72px] w-full max-w-[1208px] items-center gap-x-1.5 px-5 py-2 md:gap-x-1 md:px-6">
      <PageLink screen="Home" current={current} className={`mr-auto whitespace-nowrap rounded-xl py-2 ${LINK}`}>
        <Logo />
      </PageLink>
      <nav className="flex items-center gap-x-1.5 md:gap-x-1">
        {links.map(({ label, icon, screen, href, wideOnly }) => {
          const here = !!screen && screen === current
          const color = here ? 'bg-sun text-ink' : onDark ? 'text-white hover:bg-white/15' : 'text-ink hover:bg-sky'
          const style = `${wideOnly ? 'hidden md:flex' : 'flex'} min-h-[44px] items-center justify-center rounded-full text-center font-bold text-base leading-tight ${
            icon ? `min-w-[44px] md:px-4 ${here ? '' : onDark ? 'max-md:bg-white/15' : 'max-md:bg-white'}` : 'px-4'
          } ${color} ${LINK}`
          const words = icon ? (
            <>
              <span className="md:hidden">
                <Icon name={icon} color={onDark && !here ? K.white : K.ink} />
              </span>
              <span className="hidden md:inline">{label}</span>
            </>
          ) : (
            label
          )
          return screen ? (
            <PageLink key={label} screen={screen} current={current} label={label} className={style}>
              {words}
            </PageLink>
          ) : (
            <a key={label} href={href} className={style}>
              {words}
            </a>
          )
        })}
      </nav>
      <LanguageSwitch />
    </div>
  )
}

export function SiteHeader(props: SiteHeaderProps) {
  const t = useSharedStrings()
  return (
    <header className={props.tone ? '' : 'bg-ground'}>
      {isBeta && (
        <p
          role="note"
          className="m-0 border-0 border-b-2 border-solid border-sun bg-sun-soft px-5 py-2.5 text-center font-bold text-[15px] leading-snug text-ink"
        >
          {isPro() ? t.betaCleaner : t.betaCustomer}
        </p>
      )}
      {props.tone ? (
        <Surface tone={props.tone}>
          <Menu {...props} />
        </Surface>
      ) : (
        <Menu {...props} />
      )}
    </header>
  )
}
