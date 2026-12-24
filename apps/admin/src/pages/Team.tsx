import type { AdminUser } from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'

type Rights = Pick<AdminUser, 'email' | 'role' | 'can_edit_prices' | 'can_review_cleaners'>
const NEW: Rights = { email: '', role: 'operator', can_edit_prices: false, can_review_cleaners: false }

const rights = (a: AdminUser) =>
  a.role === 'owner'
    ? 'Everything'
    : [
        'Look at everything except applications',
        a.can_edit_prices && 'change prices',
        a.can_review_cleaners && 'review cleaners',
      ]
        .filter(Boolean)
        .join(', ')

export function Team({ admin }: { admin: AdminUser }) {
  const owner = admin.role === 'owner'
  const queryClient = useQueryClient()
  const [form, setForm] = useState<Rights | null>(null)
  const team = useQuery({ queryKey: ['team'], queryFn: api.getTeam })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['team'] })
  const save = useMutation({
    mutationFn: api.saveAdmin,
    onSuccess: async () => {
      await refresh()
      setForm(null)
    },
  })
  const remove = useMutation({ mutationFn: api.removeAdmin, onSuccess: refresh })
  const problem = team.error ?? save.error ?? remove.error
  const existing = team.data?.some((a) => a.email === form?.email)
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">Team</h1>
        <p className="mt-1 text-muted">Who can use this admin site, and what they may change.</p>
      </header>
      {problem && (
        <p role="alert" className="text-danger">
          {errorText(problem)}
        </p>
      )}
      {!!team.data && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">May do</th>
                {owner && <th scope="col">Change</th>}
              </tr>
            </thead>
            <tbody>
              {team.data.map((a) => (
                <tr key={a.user_id} className="align-top">
                  <th scope="row">{a.email}</th>
                  <td>{a.role === 'owner' ? 'Owner' : 'Operator'}</td>
                  <td>{rights(a)}</td>
                  {owner && (
                    <td>
                      {a.user_id === admin.user_id ? (
                        <span className="text-muted">This is you</span>
                      ) : (
                        <div className="flex gap-4">
                          <button
                            type="button"
                            className="min-h-[44px] font-semibold text-brand underline"
                            aria-label={`Change ${a.email}`}
                            onClick={() => setForm(a)}
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            className="min-h-[44px] font-semibold text-danger underline"
                            aria-label={`Remove ${a.email}`}
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(a.user_id)}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {owner && !form && (
        <button type="button" className="button self-start" onClick={() => setForm(NEW)}>
          Add someone
        </button>
      )}
      {form && (
        <form
          className="flex flex-col items-start gap-4 rounded-[14px] border border-line bg-white p-5"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate(form)
          }}
        >
          <h2 className="text-xl font-semibold">{existing ? form.email : 'Add someone'}</h2>
          {!existing && (
            <label className="flex w-full max-w-md flex-col gap-1 text-sm font-semibold">
              Their email
              <input
                className="input font-normal"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <span className="font-normal text-muted">
                They must have signed in on this site once, so that the address is confirmed.
              </span>
            </label>
          )}
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={form.role === 'owner'}
              onChange={(e) => setForm({ ...form, role: e.target.checked ? 'owner' : 'operator' })}
            />
            Owner: may do everything, payments and this page included
          </label>
          {form.role === 'operator' && (
            <>
              <label className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.can_edit_prices}
                  onChange={(e) => setForm({ ...form, can_edit_prices: e.target.checked })}
                />
                May change prices and fees
              </label>
              <label className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.can_review_cleaners}
                  onChange={(e) => setForm({ ...form, can_review_cleaners: e.target.checked })}
                />
                May review cleaners, their identity documents included
              </label>
            </>
          )}
          <div className="flex gap-3">
            <button type="submit" className="button" disabled={save.isPending}>
              Save
            </button>
            <button type="button" className="button-plain" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
