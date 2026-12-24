import type { AdminUser, Catalogue, City, Setting } from '@marketplace/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { History } from '../History'
import { api, errorText } from '../api'
import {
  EXTRAS,
  FEES,
  HOMES,
  REPEATS,
  ROWS,
  type Row,
  fromText,
  idOf,
  problemWith,
  toText,
} from '../settings'

interface Edit {
  /** The value on screen when the admin started typing. */
  old: number
  text: string
}

export function Prices(props: {
  catalogue: Catalogue
  admin: AdminUser
  onUnsaved: (unsaved: boolean) => void
}) {
  const { catalogue, admin, onUnsaved } = props
  const queryClient = useQueryClient()
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const canEdit = admin.role === 'owner' || admin.can_edit_prices
  const settings = new Map(catalogue.settings.map((s) => [idOf(s), s]))

  const valueOf = (setting: Setting) => {
    const edit = edits[idOf(setting)]
    const unit = ROWS.get(setting.key)?.unit
    return edit && unit ? fromText(edit.text, unit) : setting.value
  }
  const problemOf = (setting: Setting) => {
    const value = valueOf(setting)
    const problem = problemWith(setting.key, value)
    if (problem || setting.key !== 'late_cancel_cleaner_share') return problem
    const fee = settings.get(`late_cancel_fee:${setting.city_id}`)
    return (value ?? 0) > ((fee && valueOf(fee)) ?? Number.POSITIVE_INFINITY)
      ? 'Higher than the fee.'
      : null
  }

  const changes = Object.entries(edits).flatMap(([id, edit]) => {
    const setting = settings.get(id)
    const value = setting && valueOf(setting)
    if (!setting || value === edit.old) return []
    return [{ key: setting.key, city_id: setting.city_id, old: edit.old, value: value ?? null }]
  })
  const invalid = catalogue.settings.some((s) => ROWS.has(s.key) && problemOf(s))
  const unsaved = changes.length > 0
  useEffect(() => onUnsaved(unsaved), [unsaved, onUnsaved])

  const save = useMutation({
    mutationFn: () =>
      api.saveSettings(
        'home_cleaning',
        changes.flatMap((c) => (c.value === null ? [] : [{ ...c, value: c.value }])),
      ),
    async onSuccess() {
      await queryClient.invalidateQueries({ queryKey: ['catalogue'] })
      queryClient.invalidateQueries({ queryKey: ['history'] })
      setEdits({})
    },
  })

  function edit(setting: Setting, text: string) {
    save.reset()
    const id = idOf(setting)
    setEdits((all) => ({ ...all, [id]: { old: all[id]?.old ?? setting.value, text } }))
  }
  function undo() {
    save.reset()
    setEdits({})
    queryClient.invalidateQueries({ queryKey: ['catalogue'] })
  }

  const table = (title: string, rows: Row[], cities: (City | null)[], heading: string) => (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th scope="col">{heading}</th>
              {cities.map((city) => (
                <th key={city?.id ?? 'all'} scope="col">
                  {city?.name_en ?? 'All cities'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {cities.map((city) => {
                  const id = `${row.key}:${city?.id ?? 'all'}`
                  const setting = settings.get(id)
                  if (!setting) return <td key={id} />
                  const problem = problemOf(setting)
                  const changed = changes.some((c) => idOf(c) === id)
                  return (
                    <td key={id} className="align-top">
                      <span className="flex items-center gap-1.5">
                        {row.unit === '$' && <span className="text-muted">$</span>}
                        <input
                          className={`input w-24 ${problem ? '!border-danger' : changed ? '!border-brand bg-brand-soft font-semibold' : ''}`}
                          inputMode={row.unit === 'hours' ? 'numeric' : 'decimal'}
                          aria-label={`${row.label}, ${city?.name_en ?? 'all cities'}`}
                          aria-invalid={!!problem}
                          aria-describedby={problem ? `${id}-problem` : undefined}
                          disabled={!canEdit || save.isPending}
                          value={edits[id]?.text ?? toText(setting.value, row.unit)}
                          onChange={(e) => edit(setting, e.target.value)}
                        />
                        {row.unit !== '$' && <span className="text-muted">{row.unit}</span>}
                      </span>
                      {problem && (
                        <span id={`${id}-problem`} className="mt-1 block text-sm text-danger">
                          {problem}
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )

  const count = `${changes.length} unsaved ${changes.length === 1 ? 'change' : 'changes'}`
  return (
    <div className="flex max-w-6xl flex-col gap-7">
      <header className="sticky top-0 z-10 -mx-5 -mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-line bg-ground px-5 py-4 md:-mx-8 md:-mt-8 md:px-8">
        <div>
          <h1 className="text-3xl font-bold">Prices and fees</h1>
          <p className="mt-1 text-muted">Home cleaning, before tax. For new bookings only.</p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <span role="status" className="text-muted">
              {unsaved ? count : save.isSuccess ? 'Saved for new bookings' : ''}
            </span>
            {unsaved && (
              <button type="button" className="button-plain" disabled={save.isPending} onClick={undo}>
                Undo
              </button>
            )}
            <button
              type="button"
              className="button"
              disabled={!unsaved || invalid || save.isPending}
              onClick={() => save.mutate()}
            >
              Save changes
            </button>
          </div>
        ) : (
          <p className="text-muted">You can look, but not change these.</p>
        )}
        {save.error && (
          <p role="alert" className="w-full text-danger">
            {errorText(save.error)}
          </p>
        )}
      </header>
      {table('Standard clean', HOMES, catalogue.cities, 'Home')}
      {table('Fees and cancellation', FEES, catalogue.cities, 'Setting')}
      <div className="grid gap-7 lg:grid-cols-2">
        {table('Extras', EXTRAS, [null], 'Extra')}
        <div className="flex flex-col gap-7">
          {table('Repeat-visit discounts', REPEATS, [null], 'How often')}
          <p className="text-muted">
            Discounts start with the second visit. Booked cleans keep the price and cancellation
            rule the customer agreed to.
          </p>
        </div>
      </div>
      <History cities={catalogue.cities} categories={catalogue.categories} />
    </div>
  )
}
