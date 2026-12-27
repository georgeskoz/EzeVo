import {
  APP_NAME,
  includedBathrooms,
  isOpen,
  quoteClean,
  serviceStatus,
} from '@marketplace/core'
import {
  CUSTOMER_SITE,
  Button,
  K,
  Logo,
  Street,
  Surface,
  Tile,
  Title,
  type IconName,
  api,
  isSite,
  nameOf,
  useCatalogue,
  useRoomy,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useCities, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { ExampleOffer } from '../ui/WorkCards'
import { AppWelcome, READY_ICONS } from './AppWelcome'

const TITLE = 'm-0 text-balance font-title text-[30px] leading-[1.08] tracking-[-0.02em] md:text-[44px]'
const TEXT = 'm-0 font-body text-base leading-relaxed md:text-lg'
const LINK =
  'inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent p-0 text-left font-semibold text-base text-white no-underline hover:underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-sun'
const STEP_ICONS: IconName[] = ['user', 'shield', 'work', 'chart']

const Section = ({ children }: { children: ReactNode }) => (
  <section className="mx-auto box-border flex w-full max-w-[1208px] flex-col gap-7 px-5 pt-12 md:px-6 md:pt-20">
    {children}
  </section>
)

/** What a two-bedroom clean pays in the first city, with today's prices. */
function Example() {
  const { lang } = useStrings()
  const catalogue = useCatalogue()
  const cities = useCities()
  const city =
    cities.find((c) => isOpen(serviceStatus(catalogue, 'home_cleaning', c.id))) ?? cities[0]
  const area = catalogue.areas.find((a) => a.city_id === city?.id)
  const pay = useQuery({
    queryKey: ['example-pay', city?.id],
    queryFn: () => api.getExamplePay(city?.id ?? ''),
    enabled: !!city,
  }).data
  if (!city || !area || pay === undefined) return null
  const { minutes } = quoteClean(catalogue, {
    cityId: city.id,
    bedrooms: 2,
    bathrooms: includedBathrooms(2),
    cleanType: 'standard',
    extras: [],
    frequency: 'once',
  })
  return <ExampleOffer area={nameOf(area, lang)} minutes={minutes} pay={pay} />
}

/** The website's page for cleaners. The app has its own, in AppWelcome.tsx. */
function SiteWelcome({ navigation }: Pick<ScreenProps<'Home'>, 'navigation'>) {
  const { t } = useStrings()
  const roomy = useRoomy()
  const start = () => navigation.navigate('SignIn')
  return (
    <main className="h-full overflow-y-auto bg-ground text-ink">
      <Surface tone="ink" className="overflow-hidden rounded-b-[34px] md:rounded-b-[56px]">
        <div className="mx-auto box-border grid w-full max-w-[1208px] items-center gap-9 px-5 pb-7 pt-4 md:px-6 lg:grid-cols-[1.4fr_1fr] lg:gap-16 lg:pt-12">
          <div className="flex min-w-0 flex-col gap-5">
            <Title size="huge">{t.title}</Title>
            <p className={`${TEXT} max-w-[520px] text-white md:text-xl`}>{t.intro}</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button label={t.start} onPress={start} />
              <Button
                kind="clear"
                label={t.haveAccount}
                onPress={() => navigation.navigate('SignIn', { returning: true })}
              />
            </div>
          </div>
          <Example />
        </div>
        <Street wide={roomy} />
      </Surface>

      <Section>
        <h2 className={TITLE}>{t.howItWorks}</h2>
        <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {t.howSteps.map((text, i) => (
            <li key={text} className="flex flex-col gap-3.5 rounded-[30px] bg-white p-6">
              <div className="flex items-start justify-between">
                <Tile
                  name={STEP_ICONS[i] ?? 'check'}
                  size={56}
                  {...(i === 3 && { bg: K.sun, color: K.ink })}
                />
                <span aria-hidden="true" className="font-title text-[40px] leading-none text-[#C9D8FF]">
                  {i + 1}
                </span>
              </div>
              <p className="m-0 font-semibold text-base leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="flex flex-col gap-6 rounded-[40px] bg-sun-soft p-6 md:p-12">
          <h2 className={TITLE}>{t.haveReady}</h2>
          <ul className="m-0 grid list-none gap-3.5 p-0 lg:grid-cols-2">
            {t.haveReadyList.map((text, i) => (
              <li key={text} className="flex items-center gap-3.5 rounded-[26px] bg-white px-[18px] py-4">
                <Tile name={READY_ICONS[i] ?? 'check'} size={48} bg={K.sun} color={K.ink} />
                <span className="font-semibold text-base leading-snug">{text}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <p className={TEXT}>{t.haveReadyHelp}</p>
            <Button kind="dark" label={t.start} onPress={start} />
          </div>
        </div>
      </Section>

      <div className="h-12 md:h-20" />
      <footer>
        <Surface tone="ink">
          <div className="mx-auto box-border flex w-full max-w-[1208px] flex-wrap justify-between gap-x-12 gap-y-7 px-5 py-11 md:px-6">
            <div className="flex flex-col gap-3">
              <Logo />
              <span className="font-body text-[15px] text-[#C5D0E3]">
                © {new Date().getFullYear()} {APP_NAME}
              </span>
            </div>
            <div className="flex flex-col">
              <button type="button" className={LINK} onClick={() => navigation.navigate('Help')}>
                {t.help}
              </button>
              <a href={CUSTOMER_SITE} className={LINK}>
                {t.bookAClean}
              </a>
            </div>
          </div>
        </Surface>
      </footer>
    </main>
  )
}

export const Welcome = isSite ? SiteWelcome : AppWelcome
