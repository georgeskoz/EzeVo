import {
  type AdminUser,
  type Catalogue,
  STATUSES,
  type ServiceStatus,
  isOpen,
  serviceStatus,
  can,
} from '@marketplace/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CitySites } from '../CitySites'
import { api, errorText } from '../api'
import { nameOf, t } from '../lang'
import { STATUS } from '../status'

export function Services({ catalogue, admin }: { catalogue: Catalogue; admin: AdminUser }) {
  const queryClient = useQueryClient()
  const change = useMutation({
    mutationFn: (c: { category: string; city: string; status: ServiceStatus }) =>
      api.setServiceStatus(c.category, c.city, c.status),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalogue'] }),
        queryClient.invalidateQueries({ queryKey: ['history'] }),
      ]),
  })

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Services and cities', 'Services et villes')}</h1>
        <p className="mt-1 text-muted">
          {t('Changes show in the apps and on the websites right away. A service can open only once it is completely built.', 'Les changements paraissent tout de suite dans les applications et sur les sites. Un service ne peut ouvrir que s’il est complètement prêt.')}
        </p>
      </header>
      {change.error && (
        <p role="alert" className="text-danger">
          {errorText(change.error)}
        </p>
      )}
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Service', 'Service')}</th>
              {catalogue.cities.map((c) => (
                <th key={c.id} scope="col">
                  {nameOf(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {catalogue.categories.map((category) => (
              <tr key={category.id}>
                <th scope="row">
                  {nameOf(category)}
                  {!category.ready && (
                    <span className="block text-sm font-normal text-muted">{t('Not built yet', 'Pas encore prêt')}</span>
                  )}
                </th>
                {catalogue.cities.map((city) => {
                  const status = serviceStatus(catalogue, category.id, city.id)
                  return (
                    <td key={city.id}>
                      <select
                        aria-label={t(
                          `${category.name_en} in ${city.name_en}`,
                          `${category.name_fr} à ${city.name_fr}`,
                        )}
                        className={`input w-full min-w-[130px] ${isOpen(status) ? 'bg-brand-soft font-bold' : ''}`}
                        disabled={!can(admin, 'services', 'change') || change.isPending}
                        value={status}
                        onChange={(e) =>
                          change.mutate({
                            category: category.id,
                            city: city.id,
                            status: e.target.value as ServiceStatus,
                          })
                        }
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s} disabled={isOpen(s) && !category.ready}>
                            {t(...STATUS[s])}
                          </option>
                        ))}
                      </select>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CitySites catalogue={catalogue} />
    </div>
  )
}
