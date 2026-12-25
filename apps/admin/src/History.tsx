import type { Category, City, HistoryEntry, ServiceStatus } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { api, errorText } from './api'
import { formatMoment, nameOf, t } from './lang'
import { ROWS, display } from './settings'
import { STATUS } from './status'

export function History({ cities, categories }: { cities: City[]; categories: Category[] }) {
  const history = useQuery({ queryKey: ['history'], queryFn: api.getHistory })
  const cityName = (id: string | null) => {
    const city = cities.find((c) => c.id === id)
    return city ? nameOf(city) : t('All cities', 'Toutes les villes')
  }
  const what = (h: HistoryEntry) => {
    const row = ROWS.get(h.item)
    if (row) return t(...row.label)
    if (h.item === 'promotion') return t('Promotion', 'Promotion')
    if (h.item === 'payments') return t('Payments', 'Paiements')
    const category = categories.find((c) => c.id === h.category_id)
    return t(`${category?.name_en}: status`, `${category?.name_fr} : statut`)
  }
  const value = (item: string, stored: string | null) => {
    if (stored && stored in STATUS) return t(...STATUS[stored as ServiceStatus])
    if (item === 'promotion') return stored === 'stopped' ? t('Ended', 'Terminée') : (stored ?? '')
    if (stored === 'off') return t('Off', 'Désactivés')
    if (stored === 'test') return t('Test', 'Test')
    return display(item, stored)
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t('Recent changes', 'Changements récents')}</h2>
      {history.error && <p role="alert">{errorText(history.error)}</p>}
      {history.data?.length === 0 && <p className="text-muted">{t('Nothing has been changed yet.', 'Rien n’a encore été modifié.')}</p>}
      {!!history.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('When', 'Quand')}</th>
                <th scope="col">{t('What', 'Quoi')}</th>
                <th scope="col">{t('City', 'Ville')}</th>
                <th scope="col">{t('Before', 'Avant')}</th>
                <th scope="col">{t('After', 'Après')}</th>
                <th scope="col">{t('Who', 'Qui')}</th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{formatMoment(h.changed_at)}</td>
                  <td>
                    {what(h)}
                  </td>
                  <td>{cityName(h.city_id)}</td>
                  <td>{value(h.item, h.old_value)}</td>
                  <td className="font-semibold">{value(h.item, h.new_value)}</td>
                  <td>{h.changed_by_email ?? t('Database', 'Base de données')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
