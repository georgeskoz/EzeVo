import {
  CLEAN_TYPES,
  type CleanType,
  formatHour,
  formatHours,
  formatMoney,
  formatPercent,
  includedBathrooms,
  isOpen,
  quoteClean,
  serviceStatus,
  settingValue,
} from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  CLEANER_SITE,
  Choices,
  Figure,
  House,
  Icon,
  type IconName,
  K,
  Note,
  Street,
  Surface,
  Tile,
  Title,
  isBeta,
  isSite,
  nameOf,
  taxText,
  useCatalogue,
  usePlaceName,
  useRoomy,
  useUser,
} from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { nextAndLast, quoteDraft, useBookingsQuery, useRepeats } from '../data'
import type { ScreenProps } from '../navigation'
import { siteStrings } from '../site-strings'
import { useDraft, usePreferences, useStrings } from '../store'
import { BookAgain } from '../ui/BookAgain'
import { NextRepeat } from '../ui/NextRepeat'
import { ExpressInfo } from '../ui/Express'
import { NextVisit } from '../ui/NextVisit'
import { PlaceSelects } from '../ui/PlaceSelects'
import { ServiceTile, useOtherServices } from '../ui/Services'
import { SiteFooter } from '../ui/SiteFooter'
import { AppStart } from './AppStart'

const TITLE = 'm-0 text-balance font-title text-[30px] leading-[1.08] tracking-[-0.02em] md:text-[44px]'
const TEXT = 'm-0 font-body text-base leading-relaxed md:text-lg'

const Section = ({ children }: { children: ReactNode }) => (
  <section className="mx-auto box-border flex w-full max-w-[1208px] flex-col gap-7 px-5 pt-12 md:px-6 md:pt-20">
    {children}
  </section>
)

const STEP_ICONS: IconName[] = ['tag', 'calendar', 'user', 'pin']
const CHECK_ICONS: IconName[] = ['card', 'shield', 'file', 'phone', 'camera']
const PRICE_COLORS: Record<CleanType, string> = {
  standard: 'bg-white',
  deep: 'bg-sky-deep',
  move: 'bg-sun',
}

/** The home page of the website. The apps have their own, in AppStart.tsx and AppHome.tsx. */
function SiteHome({ navigation }: ScreenProps<'Home'>) {
  const { lang, t } = useStrings()
  const s = siteStrings[lang]
  const cityId = usePreferences((p) => p.cityId)
  const { draft, setBedrooms, begin } = useDraft()
  const catalogue = useCatalogue()
  const placeName = usePlaceName()
  const quote = quoteDraft(catalogue, { ...draft, express: false, windowStart: 9 }, cityId)
  const roomy = useRoomy()
  const others = useOtherServices()
  const { next, last } = nextAndLast(useBookingsQuery(useUser()).data)
  const asks = useRepeats()?.next
  const city = catalogue.cities.find((c) => c.id === cityId)
  const cityName = city ? nameOf(city, lang) : ''
  const cleaning = serviceStatus(catalogue, 'home_cleaning', cityId)
  const setting = (key: string) => settingValue(catalogue.settings, key, cityId)
  const percent = (key: string) => formatPercent(setting(key) / 100, lang)
  const price = (bedrooms: number, cleanType: CleanType) =>
    quoteClean(catalogue, {
      cityId,
      bedrooms,
      bathrooms: includedBathrooms(bedrooms),
      cleanType,
      extras: [],
      frequency: 'once',
    }).subtotal

  const book = (express: boolean) => {
    begin(express)
    navigation.navigate('Clean')
  }

  return (
    <main className="h-full overflow-y-auto bg-ground text-ink">
      <Surface tone="brand" className="overflow-hidden rounded-b-[34px] md:rounded-b-[56px]">
        <div className="mx-auto box-border grid w-full max-w-[1208px] items-center gap-9 px-5 pb-7 pt-4 md:px-6 lg:grid-cols-[1.25fr_1fr] lg:gap-16 lg:pt-12">
          <div className="flex min-w-0 flex-col gap-5">
            {next ? (
              <div className="flex max-w-[440px] flex-col gap-5">
                <NextVisit
                  booking={next}
                  onOpen={() => navigation.navigate('Booking', { id: next.id })}
                />
              </div>
            ) : (
              <>
                <Title size="huge">{t.heroTitle}</Title>
                <p className={`${TEXT} max-w-[520px] text-white md:text-xl`}>
                  {t.heroText(setting('free_cancel_hours'))}
                </p>
              </>
            )}
          </div>
          <Surface tone="white" className="min-w-0 gap-4 rounded-[34px] p-5 md:p-7">
            <h2 className="m-0 font-title text-[23px] leading-tight">
              {isOpen(cleaning)
                ? s.cleaningIn(cityName)
                : cleaning === 'paused'
                  ? t.cleaningPaused(cityName)
                  : t.cleaningSoon(cityName)}
            </h2>
            <PlaceSelects />
            {isOpen(cleaning) && (
              <>
                <Choices
                  label={t.bedrooms}
                  columns={4}
                  value={draft.bedrooms}
                  onChange={setBedrooms}
                  options={t.bedroomOptions.map((label, i) => ({ value: i + 1, label }))}
                />
                <div className="flex flex-col gap-1.5" aria-live="polite">
                  <div className="flex items-end justify-between gap-3">
                    <div className="flex flex-col">
                      <Body muted small>
                        {quote.taxes.length ? t.beforeTax : t.total}
                      </Body>
                      <Figure size={52}>{formatMoney(quote.subtotal, lang)}</Figure>
                    </div>
                    <Badge icon="clock">{t.about(formatHours(quote.minutes, lang))}</Badge>
                  </div>
                  {city && quote.taxes.length > 0 && (
                    <Body muted>
                      {s.withTax(
                        formatMoney(quote.total, lang, true),
                        taxText(catalogue, city.province, lang),
                        placeName(cityId),
                      )}
                    </Body>
                  )}
                </div>
                {draft.promoCode !== '' && <Body strong>{t.codeAdded(draft.promoCode)}</Body>}
                <Button kind="sun" label={t.book} onPress={() => book(false)} />
                <Button
                  kind="express"
                  icon="bolt"
                  label={t.expressHome}
                  onPress={() => book(true)}
                />
                {isBeta && (
                  <Note icon="alert" tone="sunSoft">
                    <Body small strong>
                      {s.testNote}
                    </Body>
                  </Note>
                )}
              </>
            )}
          </Surface>
        </div>
        <Street wide={roomy} />
      </Surface>

      {(!!asks?.length || (!next && last)) && (
        <div className="mx-auto box-border flex w-full max-w-[1208px] flex-col gap-4 px-5 pt-8 md:px-6">
          {asks?.map((ask) => (
            <NextRepeat
              key={ask.plan_id}
              next={ask}
              onBooked={(id) => navigation.navigate('Booking', { id })}
            />
          ))}
          {!asks?.length && last && (
            <BookAgain booking={last} onStart={() => navigation.navigate('Time')} />
          )}
        </div>
      )}

      {isOpen(cleaning) && (
        <Section>
          <div className="flex flex-wrap items-center gap-7 rounded-[40px] bg-express p-6 md:p-11 lg:gap-14">
            <div className="flex min-w-0 flex-[1.2_1_300px] flex-col gap-4">
              <Badge tone="ink" icon="bolt">
                {t.express}
              </Badge>
              <h2 className={TITLE}>{s.expressTitle}</h2>
              <p className={TEXT}>{s.expressText(formatMoney(setting('express_fee'), lang))}</p>
              <p className={TEXT}>
                {s.eveningText(
                  formatHour(setting('after_hours_start'), lang),
                  t.afterHoursRate(setting('after_hours_rate')),
                )}
              </p>
              <Button kind="dark" icon="bolt" label={s.expressButton} onPress={() => book(true)} />
            </div>
            <div className="min-w-0 flex-[1_1_300px]">
              <ExpressInfo />
            </div>
          </div>
        </Section>
      )}

      <Section>
        <h2 className={TITLE}>{s.howTitle}</h2>
        <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {s.steps.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-3.5 rounded-[30px] bg-white p-6">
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
              <h3 className="m-0 font-title text-[21px] leading-tight">{step.title}</h3>
              <p className="m-0 font-body text-base leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      {cleaning !== 'hidden' && (
        <Section>
          <div className="flex flex-col gap-2.5">
            <h2 className={TITLE}>
              {isOpen(cleaning) ? s.pricesTitle(placeName(cityId)) : s.pricesSoon(placeName(cityId))}
            </h2>
            <p className={`${TEXT} text-muted`}>{quote.taxes.length ? `${s.pricesTaxed} ` : ''}{s.pricesText}</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {CLEAN_TYPES.map((type) => (
              <div key={type} className={`flex flex-col gap-4 rounded-[34px] p-6 ${PRICE_COLORS[type]}`}>
                <h3 className="m-0 font-title text-[26px] leading-tight">{t.types[type]}</h3>
                <p className="m-0 flex-1 font-body text-base leading-relaxed">{t.includes[type]}</p>
                <dl className="m-0">
                  {t.bedroomOptions.map((label, i) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-3 border-0 border-t-[1.5px] border-solid border-ink/15 py-2.5"
                    >
                      <dt className="font-body text-base">{s.size(i + 1)}</dt>
                      <dd className="m-0 font-title text-2xl">{formatMoney(price(i + 1, type), lang)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 rounded-[26px] bg-mint px-5 py-4">
            <Tile name="repeat" bg={K.white} color={K.leaf} />
            <p className="m-0 flex-1 font-semibold text-base leading-relaxed">
              {s.repeatText(
                percent('repeat_weekly'),
                percent('repeat_biweekly'),
                percent('repeat_monthly'),
              )}
            </p>
          </div>
        </Section>
      )}

      <Section>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-[40px] bg-brand p-6 text-white md:p-11">
            <h2 className={TITLE}>{s.checksTitle}</h2>
            <p className={TEXT}>{s.checksText}</p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {s.checks.map((check, i) => (
                <li key={check} className="flex items-center gap-3.5 font-bold text-[17px]">
                  <Tile
                    name={CHECK_ICONS[i] ?? 'check'}
                    size={44}
                    bg="rgba(255, 255, 255, 0.16)"
                    color={K.sun}
                  />
                  {check}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-5">
            <div className="flex flex-1 flex-col gap-4 rounded-[40px] bg-sun-soft p-6 md:p-11">
              <h2 className="m-0 font-title text-[28px] leading-tight md:text-[36px]">{t.plansChange}</h2>
              <p className={TEXT}>
                {t.cancelRule(
                  setting('free_cancel_hours'),
                  formatMoney(setting('late_cancel_fee'), lang),
                  formatMoney(setting('late_cancel_cleaner_share'), lang),
                )}
              </p>
              <p className={TEXT}>{t.priceOnlyChanges}</p>
            </div>
            <div className="flex justify-center rounded-[40px] bg-sky-deep px-5 pt-7">
              <House lit={5} width={220} roof={K.brand} />
            </div>
          </div>
        </div>
      </Section>

      {others.length > 0 && (
        <Section>
          <div className="flex flex-wrap items-center gap-3.5">
            <h2 className={TITLE}>{t.moreServices}</h2>
            <Badge tone="sunSoft">{t.soon}</Badge>
          </div>
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            {others.map((service) => (
              <ServiceTile key={service.id} service={service} />
            ))}
          </div>
        </Section>
      )}

      <Section>
        <div className="flex flex-col gap-6 rounded-[40px] bg-ink p-7 text-white md:flex-row md:items-center md:justify-between md:p-12">
          <div className="flex max-w-[620px] flex-col gap-3.5">
            <h2 className={TITLE}>{s.workTitle}</h2>
            <p className={TEXT}>{s.workText}</p>
          </div>
          <a
            href={CLEANER_SITE}
            className="flex min-h-[60px] shrink-0 items-center justify-center gap-2.5 rounded-full bg-sun px-8 font-bold text-[17px] text-ink no-underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {s.workButton}
            <Icon name="right" size={18} weight={2.6} />
          </a>
        </div>
      </Section>

      <div className="h-12 md:h-20" />
      <SiteFooter
        onHelp={() => navigation.navigate('Help')}
        onOffers={() => navigation.navigate('Offers')}
      />
    </main>
  )
}

export const HomeScreen = isSite ? SiteHome : AppStart
