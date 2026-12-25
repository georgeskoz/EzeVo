import type { AdminUser } from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { t } from '../lang'

type Rights = Pick<AdminUser, 'email' | 'role' | 'can_edit_prices' | 'can_review_cleaners' | 'can_keep_books'>
const NEW: Rights = { email: '', role: 'operator', can_edit_prices: false, can_review_cleaners: false, can_keep_books: false }

const rights = (a: AdminUser) =>
  a.role === 'owner'
    ? t('Everything', 'Tout')
    : [
        t('Look at everything except applications', 'Tout consulter, sauf les candidatures'),
        a.can_edit_prices && t('change prices', 'modifier les prix'),
        a.can_review_cleaners && t('review cleaners', 'évaluer les préposés'),
        a.can_keep_books && t('do the accounting', 'tenir la comptabilité'),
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
        <h1 className="text-3xl font-bold">{t('Team', 'Équipe')}</h1>
        <p className="mt-1 text-muted">{t('Who can use this admin site, and what they may change.', 'Qui peut utiliser ce site d’administration, et ce que chacun peut modifier.')}</p>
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
                <th scope="col">{t('Email', 'Courriel')}</th>
                <th scope="col">{t('Role', 'Rôle')}</th>
                <th scope="col">{t('May do', 'Peut faire')}</th>
                {owner && <th scope="col">{t('Change', 'Modifier')}</th>}
              </tr>
            </thead>
            <tbody>
              {team.data.map((a) => (
                <tr key={a.user_id} className="align-top">
                  <th scope="row">{a.email}</th>
                  <td>{a.role === 'owner' ? t('Owner', 'Propriétaire') : t('Operator', 'Opérateur')}</td>
                  <td>{rights(a)}</td>
                  {owner && (
                    <td>
                      {a.user_id === admin.user_id ? (
                        <span className="text-muted">{t('This is you', 'C’est vous')}</span>
                      ) : (
                        <div className="flex gap-4">
                          <button
                            type="button"
                            className="min-h-[44px] font-semibold text-brand underline"
                            aria-label={`${t('Change', 'Modifier')} ${a.email}`}
                            onClick={() => setForm(a)}
                          >
                            {t('Change', 'Modifier')}
                          </button>
                          <button
                            type="button"
                            className="min-h-[44px] font-semibold text-danger underline"
                            aria-label={`${t('Remove', 'Retirer')} ${a.email}`}
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(a.user_id)}
                          >
                            {t('Remove', 'Retirer')}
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
          {t('Add someone', 'Ajouter quelqu’un')}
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
          <h2 className="text-xl font-semibold">{existing ? form.email : t('Add someone', 'Ajouter quelqu’un')}</h2>
          {!existing && (
            <label className="flex w-full max-w-md flex-col gap-1 text-sm font-semibold">
              {t('Their email', 'Son courriel')}
              <input
                className="input font-normal"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <span className="font-normal text-muted">
                {t('They must have signed in on this site once, so that the address is confirmed.', 'La personne doit s’être connectée une fois sur ce site, pour confirmer son adresse.')}
              </span>
            </label>
          )}
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={form.role === 'owner'}
              onChange={(e) => setForm({ ...form, role: e.target.checked ? 'owner' : 'operator' })}
            />
            {t('Owner: may do everything, payments and this page included', 'Propriétaire : peut tout faire, y compris les paiements et cette page')}
          </label>
          {form.role === 'operator' && (
            <>
              <label className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.can_edit_prices}
                  onChange={(e) => setForm({ ...form, can_edit_prices: e.target.checked })}
                />
                {t('May change prices and fees', 'Peut modifier les prix et les frais')}
              </label>
              <label className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.can_review_cleaners}
                  onChange={(e) => setForm({ ...form, can_review_cleaners: e.target.checked })}
                />
                {t('May review cleaners, their identity documents included', 'Peut évaluer les préposés, y compris leurs pièces d’identité')}
              </label>
              <label className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.can_keep_books}
                  onChange={(e) => setForm({ ...form, can_keep_books: e.target.checked })}
                />
                {t('May see the accounting and enter expenses, for an accountant', 'Peut voir la comptabilité et entrer des dépenses, pour un comptable')}
              </label>
            </>
          )}
          <div className="flex gap-3">
            <button type="submit" className="button" disabled={save.isPending}>
              {t('Save', 'Enregistrer')}
            </button>
            <button type="button" className="button-plain" onClick={() => setForm(null)}>
              {t('Cancel', 'Annuler')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
