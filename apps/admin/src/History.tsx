import type { Category, City } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { api, errorText } from './api'
import { ROWS, display } from './settings'

const when = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' })

export function History({ cities, categories }: { cities: City[]; categories: Category[] }) {
  const history = useQuery({ queryKey: ['history'], queryFn: api.getHistory })
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">Recent changes</h2>
      {history.error && <p role="alert">{errorText(history.error)}</p>}
      {history.data?.length === 0 && <p className="text-muted">Nothing has been changed yet.</p>}
      {!!history.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What</th>
                <th scope="col">City</th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
                <th scope="col">Who</th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{when.format(new Date(h.changed_at))}</td>
                  <td>
                    {ROWS.get(h.item)?.label ??
                      `${categories.find((c) => c.id === h.category_id)?.name_en}: ${h.item.replaceAll('_', ' ')}`}
                  </td>
                  <td>{cities.find((c) => c.id === h.city_id)?.name_en ?? 'All cities'}</td>
                  <td>{display(h.item, h.old_value)}</td>
                  <td className="font-semibold">{display(h.item, h.new_value)}</td>
                  <td>{h.changed_by_email ?? 'Database'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
