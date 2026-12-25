import {
  type Catalogue,
  type CitySite,
  CITY_SITES,
  citySiteUrl,
  isOpen,
  serviceStatus,
} from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { isDemo } from './api'
import { nameOf, t } from './lang'

/** Whether the address answers. A browser may not read more than that from another address. */
function Connected({ site }: { site: CitySite }) {
  const answers = useQuery({
    queryKey: ['city-site', site.name],
    queryFn: () =>
      fetch(`${citySiteUrl(site)}icon.png`, { mode: 'no-cors', cache: 'no-store' }).then(
        () => true,
        () => false,
      ),
    enabled: !isDemo,
  })
  if (isDemo) return t('Preview', 'Aperçu')
  if (answers.data === undefined) return t('Checking…', 'Vérification…')
  return answers.data ? t('Online', 'En ligne') : t('Not connected yet', 'Pas encore connecté')
}

export function CitySites({ catalogue }: { catalogue: Catalogue }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t('City websites', 'Sites des villes')}</h2>
      <p className="text-muted">
        {t(
          'Each area has its own website for customers, and for cleaners at /pro. The table above and the prices decide what they show.',
          'Chaque région a son propre site pour les clients, et pour les préposés à /pro. Le tableau ci-dessus et les prix décident de ce qu’ils montrent.',
        )}
      </p>
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Website', 'Site')}</th>
              <th scope="col">{t('Open services', 'Services ouverts')}</th>
              <th scope="col">{t('Connection', 'Connexion')}</th>
            </tr>
          </thead>
          <tbody>
            {CITY_SITES.map((site) => (
              <tr key={site.name} className="align-top">
                <th scope="row">
                  <a
                    href={citySiteUrl(site)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand underline"
                  >
                    {new URL(citySiteUrl(site)).host}
                  </a>
                </th>
                <td>
                  {catalogue.cities
                    .filter((city) => site.cities.includes(city.id))
                    .map((city) => {
                      const open = catalogue.categories.filter((c) =>
                        isOpen(serviceStatus(catalogue, c.id, city.id)),
                      )
                      return (
                        <span key={city.id} className="block">
                          {nameOf(city)}
                          {t(': ', ' : ')}
                          {open.map(nameOf).join(', ') || t('none', 'aucun')}
                        </span>
                      )
                    })}
                </td>
                <td>
                  <Connected site={site} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
