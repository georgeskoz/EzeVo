import { APP_NAME, type User, can } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, errorText } from './api'
import { LanguageSwitch } from './LanguageSwitch'
import { t, useLang } from './lang'
import logo from './logo.svg'
import { PAGES } from './parts'
import { Accounting } from './pages/Accounting'
import { Bookings } from './pages/Bookings'
import { Cleaners } from './pages/Cleaners'
import { Payments } from './pages/Payments'
import { Prices } from './pages/Prices'
import { Promotions } from './pages/Promotions'
import { Reviews } from './pages/Reviews'
import { Services } from './pages/Services'
import { SignIn } from './pages/SignIn'
import { Team, jobOf } from './pages/Team'

type Page = keyof typeof PAGES

const pageInAddress = (): Page => {
  const name = location.hash.slice(1)
  return name in PAGES ? (name as Page) : 'prices'
}

export function App() {
  const [user, setUser] = useState<User | null>()
  const [page, setPage] = useState(pageInAddress)
  const [unsaved, setUnsaved] = useState(false)
  const lang = useLang()

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t(`${APP_NAME} admin`, `Administration ${APP_NAME}`)
  }, [lang])

  useEffect(() => {
    api.getUser().then(setUser, () => setUser(null))
    return api.onUserChange(setUser)
  }, [])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved) event.preventDefault()
    }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [unsaved])

  const admin = useQuery({
    queryKey: ['admin', user?.id],
    queryFn: api.getAdmin,
    enabled: !!user,
  })
  const catalogue = useQuery({
    queryKey: ['catalogue'],
    queryFn: api.getCatalogue,
    enabled: !!admin.data,
  })

  if (user === null) return <SignIn />

  const problem = admin.error ?? catalogue.error
  if (problem) {
    return (
      <Notice>
        <p role="alert">{errorText(problem)}</p>
        <button
          type="button"
          className="button"
          onClick={() => (admin.error ? admin.refetch() : catalogue.refetch())}
        >
          {t('Try again', 'Réessayer')}
        </button>
      </Notice>
    )
  }
  if (user && admin.data === null) {
    return (
      <Notice>
        <p>
          {t(
            `${user.email} is not an admin account.`,
            `${user.email} n’est pas un compte d’administration.`,
          )}
        </p>
        <button type="button" className="button" onClick={() => api.signOut()}>
          {t('Sign out', 'Se déconnecter')}
        </button>
      </Notice>
    )
  }
  if (!admin.data || !catalogue.data) return <Notice>{t('Loading…', 'Chargement…')}</Notice>

  const me = admin.data
  // Everyone on the team may see who else is.
  const mayOpen = (id: Page) => id === 'team' || can(me, id, 'see')
  const pages = (Object.keys(PAGES) as Page[]).filter(mayOpen)
  const shown = mayOpen(page) ? page : pages[0]

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav className="flex shrink-0 flex-col gap-1.5 bg-ink px-4 py-5 text-white md:w-60 md:py-7">
        <p className="flex items-center gap-2.5 px-3.5 pb-3 font-title text-xl font-bold leading-tight md:pb-4">
          <img src={logo} alt="" className="size-9 shrink-0" />
          {t(`${APP_NAME} admin`, `Administration ${APP_NAME}`)}
        </p>
        {pages.map((id) => (
          <button
            key={id}
            type="button"
            aria-current={shown === id ? 'page' : undefined}
            className={`min-h-[44px] rounded-[10px] px-3.5 text-left ${
              shown === id ? 'bg-white/15 font-semibold' : 'font-medium hover:bg-white/10'
            }`}
            onClick={() => {
              setPage(id)
              history.replaceState(null, '', `#${id}`)
            }}
          >
            {t(...PAGES[id])}
            {id === 'prices' && unsaved && shown !== id && t(' (unsaved)', ' (non enregistré)')}
          </button>
        ))}
        <div className="mt-3 px-3.5 text-sm md:mt-auto">
          <LanguageSwitch />
          {me.name && <p className="break-words font-semibold">{me.name}</p>}
          <p className="break-words text-white/80">{me.email}</p>
          <p className="break-words text-white/80">{jobOf(me)}</p>
          <button
            type="button"
            className="min-h-[44px] font-semibold underline"
            onClick={() => api.signOut()}
          >
            {t('Sign out', 'Se déconnecter')}
          </button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-5 md:p-8">
        {/* Stays mounted, so unsaved prices survive a look at another page. */}
        {mayOpen('prices') && (
          <div hidden={shown !== 'prices'}>
            <Prices catalogue={catalogue.data} admin={me} onUnsaved={setUnsaved} />
          </div>
        )}
        {shown === 'services' && <Services catalogue={catalogue.data} admin={me} />}
        {shown === 'bookings' && <Bookings catalogue={catalogue.data} admin={me} />}
        {shown === 'cleaners' && <Cleaners catalogue={catalogue.data} admin={me} />}
        {shown === 'payments' && <Payments mode={catalogue.data.paymentMode} admin={me} />}
        {shown === 'accounting' && (
          <Accounting catalogue={catalogue.data} canChange={can(me, 'accounting', 'change')} />
        )}
        {shown === 'promotions' && <Promotions catalogue={catalogue.data} admin={me} />}
        {shown === 'team' && <Team admin={me} />}
        {shown === 'reviews' && <Reviews admin={me} />}
      </main>
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      {children}
      <LanguageSwitch className="!self-center" />
    </div>
  )
}
