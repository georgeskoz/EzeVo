import {
  type AdminUser,
  type Catalogue,
  STATUSES,
  type ServiceStatus,
  isOpen,
  serviceStatus,
} from '@marketplace/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorText } from '../api'

const LABELS: Record<ServiceStatus, string> = {
  hidden: 'Hidden',
  coming_soon: 'Coming soon',
  pilot: 'Pilot',
  active: 'Active',
  paused: 'Paused',
}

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
        <h1 className="text-3xl font-bold">Services and cities</h1>
        <p className="mt-1 text-muted">
          Changes show in the app right away. A service can open only once it is completely built.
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
              <th scope="col">Service</th>
              {catalogue.cities.map((c) => (
                <th key={c.id} scope="col">
                  {c.name_en}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {catalogue.categories.map((category) => (
              <tr key={category.id}>
                <th scope="row">
                  {category.name_en}
                  {!category.ready && (
                    <span className="block text-sm font-normal text-muted">Not built yet</span>
                  )}
                </th>
                {catalogue.cities.map((city) => {
                  const status = serviceStatus(catalogue, category.id, city.id)
                  return (
                    <td key={city.id}>
                      <select
                        aria-label={`${category.name_en} in ${city.name_en}`}
                        className={`input w-full min-w-[130px] ${isOpen(status) ? 'bg-brand-soft font-bold' : ''}`}
                        disabled={admin.role !== 'owner' || change.isPending}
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
                            {LABELS[s]}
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
    </div>
  )
}
