import { CommonActions, useLinkProps } from '@react-navigation/native'
import type { ReactNode } from 'react'
import { Logo } from './Logo'
import type { SiteLink } from './SiteHeader'
import { useSharedStrings } from './language'
import { LanguageSwitch } from './ui'
import { isBeta } from './website'

const LINK =
  'rounded-lg no-underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-sun'

function PageLink(props: {
  screen: string
  current: string
  className: string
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
      aria-current={props.current === screen ? 'page' : undefined}
      className={props.className}
    >
      {props.children}
    </a>
  )
}

export function SiteHeader(props: { pro?: boolean; current: string; links: SiteLink[] }) {
  const t = useSharedStrings()
  return (
    <header className="border-0 border-b border-solid border-line bg-white">
      {isBeta && (
        <p
          role="note"
          className="m-0 bg-ink px-5 py-2 text-center font-semibold text-[15px] leading-snug text-white"
        >
          {props.pro ? t.betaCleaner : t.betaCustomer}
        </p>
      )}
      <div className="mx-auto box-border flex min-h-[60px] w-full max-w-[1080px] items-center gap-x-1 px-5 md:gap-x-3">
        <PageLink
          screen="Home"
          current={props.current}
          className={`mr-auto whitespace-nowrap py-2 ${LINK}`}
        >
          <Logo pro={props.pro} />
        </PageLink>
        <nav className="flex items-center gap-x-1 md:gap-x-3">
          {props.links.map(({ label, screen, href, wideOnly }) => {
            const style = `${wideOnly ? 'hidden md:flex' : 'flex'} min-h-[44px] items-center px-2 text-center font-semibold text-[15px] leading-tight md:text-base ${
              screen && screen === props.current ? 'text-brand' : 'text-ink hover:text-brand'
            } ${LINK}`
            return screen ? (
              <PageLink key={label} screen={screen} current={props.current} className={style}>
                {label}
              </PageLink>
            ) : (
              <a key={label} href={href} className={style}>
                {label}
              </a>
            )
          })}
        </nav>
        <div className="-mr-2">
          <LanguageSwitch />
        </div>
      </div>
    </header>
  )
}
