import {
  APP_NAME,
  CITY_SITES,
  CLEAN_TYPES,
  citySiteUrl,
  formatHours,
  formatMoney,
  formatPercent,
  includedBathrooms,
  isOpen,
  quoteClean,
  serviceStatus,
  settingValue,
} from '@marketplace/core'
import { Button, CLEANER_SITE, Choices, citySite, nameOf, useCatalogue, useUser } from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { nextAndLast, useBookingsQuery, useMailingAddress, useQuote } from '../data'
import type { ScreenProps } from '../navigation'
import { siteStrings } from '../site-strings'
import { useDraft, usePreferences, useStrings } from '../store'
import { BookAgain, NextVisit } from '../ui/YourVisits'

const TITLE = 'm-0 font-display text-[28px] leading-[1.15] text-ink md:text-[34px]'
const TEXT = 'm-0 font-body text-base leading-relaxed text-ink md:text-[17px]'
const LINK_BUTTON =
  'inline-flex min-h-[52px] items-center justify-center rounded-xl bg-ink px-6 font-semibold text-base text-white no-underline hover:opacity-90 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-sun'
const FOOTER_LINK =
  'cursor-pointer border-0 bg-transparent py-2 font-semibold text-[15px] text-brand underline'

const Band = (props: { children: ReactNode; className?: string }) => (
  <section className={props.className}>
    <div className="mx-auto box-border w-full max-w-[1080px] px-5 py-12 md:py-16">
      {props.children}
    </div>
  </section>
)

/** The home page of the website. Phones have their own, in Home.tsx. */
export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const { lang, t } = useStrings()
  const s = siteStrings[lang]
  const { cityId, setCity } = usePreferences()
  const { draft, setBedrooms } = useDraft()
  const catalogue = useCatalogue()
  const quote = useQuote()
  const offers = useMailingAddress()
  const { next, last } = nextAndLast(useBookingsQuery(useUser()).data)
  const city = catalogue.cities.find((c) => c.id === cityId)
  const cityName = city ? nameOf(city, lang) : ''
  // An address elsewhere moves the booking to that city, so the chosen one is always listed.
  const cities = catalogue.cities.filter(
    (c) => !citySite || citySite.cities.includes(c.id) || c.id === cityId,
  )
  const otherSites = CITY_SITES.filter((site) => citySite && site !== citySite).map((site) => ({
    url: citySiteUrl(site),
    name: catalogue.cities
      .filter(
        (c) =>
          site.cities.includes(c.id) &&
          serviceStatus(catalogue, 'home_cleaning', c.id) !== 'hidden',
      )
      .map((c) => nameOf(c, lang))
      .join(` ${s.and} `),
  }))
  const cleaning = serviceStatus(catalogue, 'home_cleaning', cityId)
  const setting = (key: string) => settingValue(catalogue.settings, key, cityId)
  const percent = (key: string) => formatPercent(setting(key) / 100, lang)
  const others = catalogue.categories.filter(
    (c) => c.id !== 'home_cleaning' && serviceStatus(catalogue, c.id, cityId) !== 'hidden',
  )
  const price = (bedrooms: number, cleanType: (typeof CLEAN_TYPES)[number]) =>
    quoteClean(catalogue, {
      cityId,
      bedrooms,
      bathrooms: includedBathrooms(bedrooms),
      cleanType,
      extras: [],
      frequency: 'once',
    }).subtotal

  return (
    <main className="h-full overflow-y-auto bg-ground">
      {(next || last) && (
        <div className="mx-auto box-border w-full max-w-[1080px] px-5 py-6">
          {next ? (
            <NextVisit
              booking={next}
              onOpen={() => navigation.navigate('Booking', { id: next.id })}
            />
          ) : (
            last && <BookAgain booking={last} onStart={() => navigation.navigate('Time')} />
          )}
        </div>
      )}

      <Band className="bg-sun">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_440px] lg:gap-16">
          <div>
            <h1 className="m-0 font-display text-[40px] leading-[1.05] tracking-[-0.02em] text-ink md:text-[60px]">
              {t.heroTitle}
            </h1>
            <p className={`${TEXT} mt-4 max-w-[34em] md:text-xl`}>
              {t.heroText(setting('free_cancel_hours'))}
            </p>
          </div>
          <div className="flex flex-col gap-5 rounded-[20px] bg-white p-5 md:p-6">
            {cities.length > 1 ? (
              <Choices
                label={t.yourCity}
                columns={2}
                value={cityId}
                onChange={setCity}
                options={cities.map((c) => ({
                  value: c.id,
                  label: nameOf(c, lang),
                  detail: isOpen(serviceStatus(catalogue, 'home_cleaning', c.id))
                    ? undefined
                    : t.comingSoon,
                }))}
              />
            ) : (
              isOpen(cleaning) && (
                <h2 className="m-0 font-title text-xl text-ink">{s.cleaningIn(cityName)}</h2>
              )
            )}
            {isOpen(cleaning) ? (
              <>
                <Choices
                  label={t.bedrooms}
                  columns={4}
                  value={draft.bedrooms}
                  onChange={setBedrooms}
                  options={t.bedroomOptions.map((label, i) => ({ value: i + 1, label }))}
                />
                <p className="m-0 font-title text-lg text-ink" aria-live="polite">
                  {s.yourPrice(formatMoney(quote.subtotal, lang), formatHours(quote.minutes, lang))}
                </p>
                {draft.promoCode !== '' && (
                  <p className="m-0 font-body text-base text-ink">{t.codeAdded(draft.promoCode)}</p>
                )}
                <Button label={t.book} onPress={() => navigation.navigate('Clean')} />
              </>
            ) : (
              <p className="m-0 font-title text-lg text-ink" aria-live="polite">
                {cleaning === 'paused' ? t.cleaningPaused(cityName) : t.cleaningSoon(cityName)}
              </p>
            )}
          </div>
        </div>
      </Band>

      <Band>
        <h2 className={TITLE}>{s.howTitle}</h2>
        <ol className="m-0 mt-8 grid list-none gap-7 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {s.steps.map((step, i) => (
            <li key={step.title} className="border-0 border-t-[3px] border-solid border-brand pt-4">
              <h3 className="m-0 font-title text-lg text-ink">
                {i + 1}. {step.title}
              </h3>
              <p className="m-0 mt-1.5 font-body text-base leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </Band>

      {cleaning !== 'hidden' && (
        <Band className="bg-white">
          <h2 className={TITLE}>{isOpen(cleaning) ? s.pricesTitle(cityName) : s.pricesSoon(cityName)}</h2>
          <p className={`${TEXT} mt-3`}>{s.pricesText}</p>
          <table className="mt-6 w-full border-collapse font-body text-[15px] text-ink md:text-[17px]">
            <thead>
              <tr>
                <th scope="col" className="py-3 pr-2 text-left align-bottom font-semibold">
                  {s.homeSize}
                </th>
                {CLEAN_TYPES.map((type) => (
                  <th key={type} scope="col" className="whitespace-nowrap py-3 pl-2 text-right align-bottom font-semibold">
                    {t.types[type]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.bedroomOptions.map((label, i) => (
                <tr key={label} className="border-0 border-t border-solid border-line">
                  <th scope="row" className="py-3 pr-2 text-left font-medium">
                    {s.size(i + 1)}
                  </th>
                  {CLEAN_TYPES.map((type) => (
                    <td key={type} className="py-3 pl-2 text-right tabular-nums">
                      {formatMoney(price(i + 1, type), lang)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="m-0 mt-8 grid gap-6 md:grid-cols-3">
            {CLEAN_TYPES.map((type) => (
              <div key={type}>
                <dt className="font-title text-lg text-ink">{t.types[type]}</dt>
                <dd className="m-0 mt-1 font-body text-base leading-relaxed text-muted">
                  {t.includes[type]}
                </dd>
              </div>
            ))}
          </dl>
          <p className={`${TEXT} mt-8`}>
            {s.repeatText(percent('repeat_weekly'), percent('repeat_biweekly'), percent('repeat_monthly'))}
          </p>
        </Band>
      )}

      <Band>
        <div className="grid gap-12 md:grid-cols-2 md:gap-16">
          <div>
            <h2 className={TITLE}>{s.checksTitle}</h2>
            <p className={`${TEXT} mt-3`}>{s.checksText}</p>
            <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0">
              {s.checks.map((check) => (
                <li key={check} className="font-medium text-base text-ink md:text-[17px]">
                  <span aria-hidden="true" className="mr-2.5 text-brand">
                    ✓
                  </span>
                  {check}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className={TITLE}>{t.plansChange}</h2>
            <p className={`${TEXT} mt-3`}>
              {t.cancelRule(
                setting('free_cancel_hours'),
                formatMoney(setting('late_cancel_fee'), lang),
                formatMoney(setting('late_cancel_cleaner_share'), lang),
              )}
            </p>
            <p className={`${TEXT} mt-3`}>{t.priceOnlyChanges}</p>
          </div>
        </div>
      </Band>

      {others.length > 0 && (
        <Band className="bg-white">
          <h2 className={TITLE}>{t.moreServices}</h2>
          <p className={`${TEXT} mt-3`}>
            {t.comingSoon}{lang === 'fr' ? ' : ' : ': '}
            {others.map((c) => nameOf(c, lang)).join(', ')}.
          </p>
        </Band>
      )}

      <Band className="bg-brand-soft">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-[38em]">
            <h2 className={TITLE}>{s.workTitle}</h2>
            <p className={`${TEXT} mt-3`}>{s.workText}</p>
          </div>
          <a href={CLEANER_SITE} className={`${LINK_BUTTON} shrink-0`}>
            {s.workButton}
          </a>
        </div>
      </Band>

      <footer className="px-5 py-8 text-center font-body text-[15px] text-muted">
        {otherSites.some((site) => site.name) && (
          <p className="m-0 mb-3">
            {s.otherCities}{lang === 'fr' ? ' : ' : ': '}
            {otherSites
              .filter((site) => site.name)
              .map((site, i) => (
                <span key={site.url}>
                  {i > 0 && ', '}
                  <a href={site.url} className="inline-block py-2 font-semibold text-brand">
                    {site.name}
                  </a>
                </span>
              ))}
          </p>
        )}
        <p className="m-0 mb-3">
          <button type="button" className={FOOTER_LINK} onClick={() => navigation.navigate('Help')}>
            {t.help}
          </button>
        </p>
        {offers && (
          <p className="m-0 mb-3">
            <button
              type="button"
              className={FOOTER_LINK}
              onClick={() => navigation.navigate('Offers')}
            >
              {t.getOffers}
            </button>
          </p>
        )}
        © {new Date().getFullYear()} {APP_NAME}
      </footer>
    </main>
  )
}
