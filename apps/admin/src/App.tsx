import { APP_NAME, type User } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, errorText } from './api'
import { Bookings } from './pages/Bookings'
import { Cleaners } from './pages/Cleaners'
import { Payments } from './pages/Payments'
import { Prices } from './pages/Prices'
import { Reviews } from './pages/Reviews'
import { Services } from './pages/Services'
import { SignIn } from './pages/SignIn'
import { Team } from './pages/Team'

const PAGES = {
  prices: 'Prices and fees',
  services: 'Services and cities',
  bookings: 'Bookings',
  cleaners: 'Cleaners',
  reviews: 'Reviews',
  payments: 'Payments',
  team: 'Team',
}
type Page = keyof typeof PAGES

const pageInAddress = (): Page => {
  const name = location.hash.slice(1)
  return name in PAGES ? (name as Page) : 'prices'
}

export function App() {
  const [user, setUser] = useState<User | null>()
  const [page, setPage] = useState(pageInAddress)
  const [unsaved, setUnsaved] = useState(false)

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
          Try again
        </button>
      </Notice>
    )
  }
  if (user && admin.data === null) {
    return (
      <Notice>
        <p>{user.email} is not an admin account.</p>
        <button type="button" className="button" onClick={() => api.signOut()}>
          Sign out
        </button>
      </Notice>
    )
  }
  if (!admin.data || !catalogue.data) return <Notice>Loading…</Notice>

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav className="flex shrink-0 flex-col gap-1.5 bg-ink px-4 py-5 text-white md:w-60 md:py-7">
        <p className="px-3.5 pb-3 font-title text-xl font-bold md:pb-4">{APP_NAME} admin</p>
        {Object.entries(PAGES).map(([id, title]) => (
          <button
            key={id}
            type="button"
            aria-current={page === id ? 'page' : undefined}
            className={`min-h-[44px] rounded-[10px] px-3.5 text-left ${
              page === id ? 'bg-white/15 font-semibold' : 'font-medium hover:bg-white/10'
            }`}
            onClick={() => {
              setPage(id as Page)
              history.replaceState(null, '', `#${id}`)
            }}
          >
            {title}
            {id === 'prices' && unsaved && page !== id && ' (unsaved)'}
          </button>
        ))}
        <div className="mt-3 px-3.5 text-sm md:mt-auto">
          <p className="break-words text-white/80">{admin.data.email}</p>
          <button
            type="button"
            className="min-h-[44px] font-semibold underline"
            onClick={() => api.signOut()}
          >
            Sign out
          </button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-5 md:p-8">
        {/* Stays mounted, so unsaved prices survive a look at another page. */}
        <div hidden={page !== 'prices'}>
          <Prices catalogue={catalogue.data} admin={admin.data} onUnsaved={setUnsaved} />
        </div>
        {page === 'services' && <Services catalogue={catalogue.data} admin={admin.data} />}
        {page === 'bookings' && <Bookings catalogue={catalogue.data} admin={admin.data} />}
        {page === 'cleaners' && <Cleaners catalogue={catalogue.data} admin={admin.data} />}
        {page === 'payments' && (
          <Payments mode={catalogue.data.paymentMode} admin={admin.data} />
        )}
        {page === 'team' && <Team admin={admin.data} />}
        {page === 'reviews' && <Reviews admin={admin.data} />}
      </main>
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      {children}
    </div>
  )
}
