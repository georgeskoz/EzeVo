import { APP_NAME, CITY_SITES, citySiteUrl } from '@marketplace/core'
import {
  CLEANER_SITE,
  Logo,
  Surface,
  citySite,
  nameOf,
  provinceName,
  provincesOf,
  useCatalogue,
} from '@marketplace/mobile'
import { useMailingAddress } from '../data'
import { siteStrings } from '../site-strings'
import { usePreferences, useStrings } from '../store'

const LINK =
  'inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent p-0 text-left font-semibold text-base text-white no-underline hover:underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-sun'

/** The cities by province. On a city's own site, the others lead to theirs. */
export function SiteFooter(props: { onHelp: () => void; onOffers: () => void }) {
  const { lang, t } = useStrings()
  const catalogue = useCatalogue()
  const setCity = usePreferences((s) => s.setCity)
  const offers = useMailingAddress()
  return (
    <footer>
      <Surface tone="ink">
        <div className="mx-auto box-border flex w-full max-w-[1208px] flex-wrap justify-between gap-x-12 gap-y-7 px-5 py-11 md:px-6">
          <div className="flex flex-col gap-3">
            <Logo />
            <span className="font-body text-[15px] text-[#C5D0E3]">
              © {new Date().getFullYear()} {APP_NAME}
            </span>
          </div>
          {provincesOf(catalogue).map((province) => (
            <div key={province} className="flex flex-col">
              <span className="font-body text-[15px] text-[#C5D0E3]">{provinceName(province, t)}</span>
              {catalogue.cities
                .filter((c) => c.province === province)
                .map((c) => {
                  const site = CITY_SITES.find((x) => x.cities.includes(c.id))
                  return citySite && site && site !== citySite ? (
                    <a key={c.id} href={citySiteUrl(site)} className={LINK}>
                      {nameOf(c, lang)}
                    </a>
                  ) : (
                    <button
                      key={c.id}
                      type="button"
                      className={LINK}
                      onClick={() => {
                        setCity(c.id)
                        document.querySelector('main')?.scrollTo({ top: 0 })
                      }}
                    >
                      {nameOf(c, lang)}
                    </button>
                  )
                })}
            </div>
          ))}
          <div className="flex flex-col">
            <button type="button" className={LINK} onClick={props.onHelp}>
              {t.help}
            </button>
            {offers && (
              <button type="button" className={LINK} onClick={props.onOffers}>
                {t.getOffers}
              </button>
            )}
            <a href={CLEANER_SITE} className={LINK}>
              {siteStrings[lang].workButton}
            </a>
          </div>
        </div>
      </Surface>
    </footer>
  )
}
