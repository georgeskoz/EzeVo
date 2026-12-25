import {
  ADMIN_PARTS,
  type AdminInput,
  type AdminLevel,
  type AdminPart,
  type AdminUser,
  type JobRole,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { nameOf, t } from '../lang'
import { PAGES } from '../parts'

const CARD = 'flex flex-col items-start gap-4 rounded-[14px] border border-line bg-white p-5'
const LABEL = 'flex w-full max-w-md flex-col gap-1 text-sm font-semibold'
const LINK = 'min-h-[44px] font-semibold underline'

/** Their job role, in the language on screen. */
export const jobOf = (admin: AdminUser) =>
  admin.superadmin ? t('Superadmin', 'Superadministrateur') : admin.job_role ? nameOf(admin.job_role) : ''

const listOf = (role: JobRole, level: AdminLevel) =>
  ADMIN_PARTS.filter((part) => role.rights[part] === level)
    .map((part) => t(...PAGES[part]))
    .join(', ')

function Rights({ role }: { role: JobRole }) {
  const change = listOf(role, 'change')
  const see = listOf(role, 'see')
  return (
    <>
      {change && (
        <span className="block">
          {t('See and change: ', 'Voir et modifier : ')}
          {change}
        </span>
      )}
      {see && (
        <span className="block text-muted">
          {t('See only: ', 'Voir seulement : ')}
          {see}
        </span>
      )}
      {!change && !see && t('Only this page', 'Seulement cette page')}
    </>
  )
}

function Problem({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  ) : null
}

function useSave<T>(save: (value: T) => Promise<void>, onDone?: () => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['team'] })
      onDone?.()
    },
  })
}

function PersonForm(props: { start: AdminInput; roles: JobRole[]; onDone: (added?: string) => void }) {
  const { start, roles, onDone } = props
  const isNew = !start.email
  const [form, setForm] = useState(start)
  const save = useSave(api.saveAdmin, () => onDone(isNew ? form.email.trim() : undefined))
  const chosen = roles.find((r) => r.id === form.job_role_id)
  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(form)
      }}
    >
      <h2 className="text-xl font-semibold">{isNew ? t('Add someone', 'Ajouter quelqu’un') : start.email}</h2>
      {isNew && (
        <label className={LABEL}>
          {t('Their email', 'Son courriel')}
          <input
            className="input font-normal"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </label>
      )}
      <label className={LABEL}>
        {t('Their name', 'Son nom')}
        <input
          className="input font-normal"
          required
          maxLength={80}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </label>
      <label className={LABEL}>
        {t('Position', 'Poste')}
        <input
          className="input font-normal"
          maxLength={80}
          value={form.position}
          onChange={(e) => setForm({ ...form, position: e.target.value })}
        />
        <span className="font-normal text-muted">
          {t('Their title, for example “Manager, Montreal”. It gives no access by itself.', 'Son titre, par exemple « Responsable, Montréal ». Il ne donne aucun accès à lui seul.')}
        </span>
      </label>
      <label className={LABEL}>
        {t('Job role', 'Rôle')}
        <select
          className="input font-normal"
          required
          value={form.superadmin ? 'superadmin' : (form.job_role_id ?? '')}
          onChange={(e) => {
            const superadmin = e.target.value === 'superadmin'
            setForm({ ...form, superadmin, job_role_id: superadmin ? null : e.target.value })
          }}
        >
          <option value="" disabled>
            {t('Choose', 'Choisir')}
          </option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {nameOf(r)}
            </option>
          ))}
          <option value="superadmin">{t('Superadmin', 'Superadministrateur')}</option>
        </select>
      </label>
      {chosen && (
        <p className="text-sm">
          <Rights role={chosen} />
        </p>
      )}
      {form.superadmin && (
        <p className="rounded-[10px] bg-sun p-3 text-sm font-semibold">
          {t('A superadmin can do everything, and can add or remove other people.', 'Un superadministrateur peut tout faire, et peut ajouter ou retirer d’autres personnes.')}
        </p>
      )}
      <Problem error={save.error} />
      <div className="flex gap-3">
        <button type="submit" className="button" disabled={save.isPending}>
          {t('Save', 'Enregistrer')}
        </button>
        <button type="button" className="button-plain" onClick={() => onDone()}>
          {t('Cancel', 'Annuler')}
        </button>
      </div>
    </form>
  )
}

type RoleInput = Omit<JobRole, 'id'> & { id: string | null }

function RoleForm({ start, onDone }: { start: RoleInput; onDone: () => void }) {
  const [form, setForm] = useState(start)
  const save = useSave(api.saveJobRole, onDone)
  const setRight = (part: AdminPart, level: AdminLevel | null) => {
    const { [part]: _, ...rights } = form.rights
    setForm({ ...form, rights: level ? { ...rights, [part]: level } : rights })
  }
  const levels: [AdminLevel | null, string][] = [
    [null, t('No access', 'Aucun accès')],
    ['see', t('See only', 'Voir seulement')],
    ['change', t('See and change', 'Voir et modifier')],
  ]
  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(form)
      }}
    >
      <h3 className="text-lg font-semibold">{start.id ? nameOf(start) : t('New job role', 'Nouveau rôle')}</h3>
      <label className={LABEL}>
        {t('Name in English', 'Nom en anglais')}
        <input
          className="input font-normal"
          required
          maxLength={60}
          value={form.name_en}
          onChange={(e) => setForm({ ...form, name_en: e.target.value })}
        />
      </label>
      <label className={LABEL}>
        {t('Name in French', 'Nom en français')}
        <input
          className="input font-normal"
          required
          maxLength={60}
          value={form.name_fr}
          onChange={(e) => setForm({ ...form, name_fr: e.target.value })}
        />
      </label>
      <div className="table-card w-full">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Page', 'Page')}</th>
              {levels.map(([level, name]) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ADMIN_PARTS.map((part) => (
              <tr key={part}>
                <th scope="row">{t(...PAGES[part])}</th>
                {levels.map(([level, name]) => (
                  <td key={name}>
                    <label className="flex min-h-[44px] min-w-[44px] items-center">
                      <input
                        type="radio"
                        className="h-5 w-5"
                        name={part}
                        aria-label={`${t(...PAGES[part])}${t(': ', ' : ')}${name}`}
                        checked={(form.rights[part] ?? null) === level}
                        onChange={() => setRight(part, level)}
                      />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="list-disc pl-5 text-sm text-muted">
        <li>{t('Changing Bookings includes settling problems and blocking customers.', 'Modifier les réservations comprend régler les problèmes et bloquer des clients.')}</li>
        <li>{t('Changing Cleaners includes seeing identity documents.', 'Modifier les préposés comprend voir les pièces d’identité.')}</li>
        <li>{t('Changing Payments means giving refunds.', 'Modifier les paiements, c’est rembourser.')}</li>
        <li>{t('Changing Promotions includes sending them to customers.', 'Modifier les promotions comprend les envoyer aux clients.')}</li>
        <li>{t('Only a superadmin can manage the team or switch payments on and off.', 'Seul un superadministrateur peut gérer l’équipe, ou activer et désactiver les paiements.')}</li>
      </ul>
      <Problem error={save.error} />
      <div className="flex gap-3">
        <button type="submit" className="button" disabled={save.isPending}>
          {t('Save', 'Enregistrer')}
        </button>
        <button type="button" className="button-plain" onClick={onDone}>
          {t('Cancel', 'Annuler')}
        </button>
      </div>
    </form>
  )
}

/** Asks once more before it removes. */
function Remove({ name, pending, onRemove }: { name: string; pending: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false)
  const label = asking ? t('Yes, remove', 'Oui, retirer') : t('Remove', 'Retirer')
  return (
    <button
      type="button"
      className={`${LINK} text-danger`}
      aria-label={`${label} ${name}`}
      disabled={pending}
      onClick={() => (asking ? onRemove() : setAsking(true))}
    >
      {label}
    </button>
  )
}

function JobRoles({ roles, people }: { roles: JobRole[]; people: AdminUser[] }) {
  const [form, setForm] = useState<RoleInput | null>(null)
  const remove = useSave(api.deleteJobRole)
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t('Job roles', 'Rôles')}</h2>
      <p className="text-muted">
        {t('A job role decides what its people see and change. A change counts at once for everyone who has it.', 'Un rôle décide de ce que ses membres voient et modifient. Un changement vaut aussitôt pour tous ceux qui l’ont.')}
      </p>
      <Problem error={remove.error} />
      {form ? (
        <RoleForm key={form.id} start={form} onDone={() => setForm(null)} />
      ) : (
        <button
          type="button"
          className="button self-start"
          onClick={() => setForm({ id: null, name_en: '', name_fr: '', rights: {} })}
        >
          {t('New job role', 'Nouveau rôle')}
        </button>
      )}
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Job role', 'Rôle')}</th>
              <th scope="col">{t('May do', 'Peut faire')}</th>
              <th scope="col">{t('People', 'Personnes')}</th>
              <th scope="col">{t('Change', 'Modifier')}</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => {
              const count = people.filter((p) => p.job_role?.id === r.id).length
              return (
                <tr key={r.id} className="align-top">
                  <th scope="row">{nameOf(r)}</th>
                  <td>
                    <Rights role={r} />
                  </td>
                  <td>{count}</td>
                  <td>
                    <div className="flex flex-wrap gap-x-4">
                      <button
                        type="button"
                        className={`${LINK} text-brand`}
                        aria-label={`${t('Change', 'Modifier')} ${nameOf(r)}`}
                        onClick={() => setForm(r)}
                      >
                        {t('Change', 'Modifier')}
                      </button>
                      {count === 0 && (
                        <Remove name={nameOf(r)} pending={remove.isPending} onRemove={() => remove.mutate(r.id)} />
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function Team({ admin }: { admin: AdminUser }) {
  const [form, setForm] = useState<AdminInput | null>(null)
  const [added, setAdded] = useState<string>()
  const team = useQuery({ queryKey: ['team'], queryFn: api.getTeam })
  const remove = useSave(api.removeAdmin)
  const open = (start: AdminInput) => {
    setAdded(undefined)
    setForm(start)
  }
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Team', 'Équipe')}</h1>
        <p className="mt-1 text-muted">{t('Who can use this admin site, and what they may change.', 'Qui peut utiliser ce site d’administration, et ce que chacun peut modifier.')}</p>
      </header>
      <Problem error={team.error ?? remove.error} />
      {added && (
        <p role="status" className="rounded-[14px] bg-brand-soft p-4">
          {t(
            `${added} is on the team. No email was sent: ask them to open ${location.origin}${location.pathname} and sign in with that address.`,
            `${added} fait partie de l’équipe. Aucun courriel n’a été envoyé : demandez à la personne d’ouvrir ${location.origin}${location.pathname} et de se connecter avec cette adresse.`,
          )}
        </p>
      )}
      {team.data && admin.superadmin && !form && (
        <button
          type="button"
          className="button self-start"
          onClick={() => open({ email: '', name: '', position: '', superadmin: false, job_role_id: null })}
        >
          {t('Add someone', 'Ajouter quelqu’un')}
        </button>
      )}
      {team.data && form && (
        <PersonForm
          key={form.email}
          start={form}
          roles={team.data.job_roles}
          onDone={(email) => {
            setForm(null)
            setAdded(email)
          }}
        />
      )}
      {team.data && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Person', 'Personne')}</th>
                <th scope="col">{t('Position', 'Poste')}</th>
                <th scope="col">{t('Job role', 'Rôle')}</th>
                <th scope="col">{t('May do', 'Peut faire')}</th>
                {admin.superadmin && <th scope="col">{t('Change', 'Modifier')}</th>}
              </tr>
            </thead>
            <tbody>
              {team.data.people.map((a) => (
                <tr key={a.email} className="align-top">
                  <th scope="row">
                    {a.name || a.email}
                    {a.name && <span className="block text-sm font-normal text-muted">{a.email}</span>}
                    {!a.user_id && (
                      <span className="block text-sm font-normal text-muted">{t('Has not signed in yet', 'Ne s’est pas encore connecté')}</span>
                    )}
                  </th>
                  <td>{a.position}</td>
                  <td>
                    {jobOf(a)}
                    {a.main_account && <span className="block text-sm text-muted">{t('Main account', 'Compte principal')}</span>}
                  </td>
                  <td>{a.job_role ? <Rights role={a.job_role} /> : t('Everything', 'Tout')}</td>
                  {admin.superadmin && (
                    <td>
                      {a.user_id === admin.user_id ? (
                        <span className="text-muted">{t('This is you', 'C’est vous')}</span>
                      ) : a.main_account ? (
                        <span className="text-muted">{t('Protected', 'Protégé')}</span>
                      ) : (
                        <div className="flex flex-wrap gap-x-4">
                          <button
                            type="button"
                            className={`${LINK} text-brand`}
                            aria-label={`${t('Change', 'Modifier')} ${a.email}`}
                            onClick={() =>
                              open({
                                email: a.email,
                                name: a.name,
                                position: a.position,
                                superadmin: a.superadmin,
                                job_role_id: a.job_role?.id ?? null,
                              })
                            }
                          >
                            {t('Change', 'Modifier')}
                          </button>
                          <Remove name={a.email} pending={remove.isPending} onRemove={() => remove.mutate(a.email)} />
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
      {team.data && admin.superadmin && <JobRoles roles={team.data.job_roles} people={team.data.people} />}
    </div>
  )
}
