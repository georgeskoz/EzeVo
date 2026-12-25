import {
  type ApplicationWarning,
  type AdminUser,
  type Catalogue,
  type Cleaner,
  type CleanerDocument,
  type CleanerStatus,
  DOCUMENT_KINDS,
  type DocumentKind,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { Files } from '../Files'
import { type Words, formatLongDate, nameOf, t } from '../lang'

const STATUS: Record<CleanerStatus, Words> = {
  draft: ['Filling in', 'En préparation'],
  submitted: ['Waiting for you', 'En attente de votre décision'],
  approved: ['Approved', 'Approuvé'],
  paused: ['Paused', 'En pause'],
  rejected: ['Not approved', 'Non approuvé'],
}
const KIND: Record<DocumentKind, Words> = {
  id: ['Photo ID', 'Pièce d’identité'],
  selfie: ['Selfie', 'Égoportrait'],
  record_check: ['Criminal record check', 'Vérification du casier judiciaire'],
  insurance: ['Insurance certificate', 'Attestation d’assurance'],
  profile_photo: ['Profile photo', 'Photo de profil'],
}
const LOOK_FOR: Record<DocumentKind, Words> = {
  id: ['The name matches the legal name, the birth date matches, and it has not expired.', 'Le nom correspond au nom légal, la date de naissance correspond et la pièce n’est pas expirée.'],
  selfie: ['It is the same person as on the ID.', 'C’est la même personne que sur la pièce d’identité.'],
  record_check:
    ['It is less than 6 months old and in the same name. If it lists a record, decide only on whether it relates to working in people’s homes, and write down why.', 'Elle date de moins de 6 mois et porte le même nom. Si elle montre un dossier, décidez seulement selon son lien avec le travail chez les gens, et notez pourquoi.'],
  insurance: ['Commercial general liability, $2 million or more, in this person’s name.', 'Responsabilité civile commerciale, 2 millions de dollars ou plus, au nom de cette personne.'],
  profile_photo: ['A clear face. Customers will see it.', 'Un visage bien visible. Les clients verront la photo.'],
}
const DAYS: Words[] = [
  ['Sun', 'dim.'],
  ['Mon', 'lun.'],
  ['Tue', 'mar.'],
  ['Wed', 'mer.'],
  ['Thu', 'jeu.'],
  ['Fri', 'ven.'],
  ['Sat', 'sam.'],
]
const DOCUMENT_STATUS: Record<CleanerDocument['status'], Words> = {
  pending: ['To check', 'À vérifier'],
  approved: ['Approved', 'Approuvé'],
  rejected: ['Refused', 'Refusé'],
}

const latest = (cleaner: Cleaner, kind: DocumentKind) =>
  cleaner.documents.find((d) => d.kind === kind)

/** Applications first, then new documents from approved cleaners, such as a renewed certificate. */
const waitingFor = (c: Cleaner) =>
  c.status === 'submitted'
    ? t('Application', 'Candidature')
    : c.status === 'approved' && DOCUMENT_KINDS.some((k) => latest(c, k)?.status === 'pending')
      ? t('New document', 'Nouveau document')
      : null

function useChange<T>(run: (value: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['applications'] }),
        queryClient.invalidateQueries({ queryKey: ['cleaner-summaries'] }),
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
      ]),
  })
}

const Problem = ({ error }: { error: unknown }) =>
  error ? (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  ) : null

function DocumentReview({ kind, document }: { kind: DocumentKind; document?: CleanerDocument }) {
  const [note, setNote] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
  const review = useChange((approve: boolean) =>
    api.reviewDocument(document?.id ?? '', { approve, note, expiresOn: expiresOn || null }),
  )
  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold">{t(...KIND[kind])}</h3>
        <p className="text-sm font-semibold text-muted">
          {document ? t(...DOCUMENT_STATUS[document.status]) : t('Missing', 'Manquant')}
        </p>
      </div>
      {document?.file_deleted_at && (
        <p className="text-muted">
          {t('Checked, then deleted on', 'Vérifié, puis supprimé le')}{' '}
          {formatLongDate(document.file_deleted_at)}.
        </p>
      )}
      {document && !document.file_deleted_at && (
        <Files bucket="cleaner-documents" paths={[document.path]} label={t(...KIND[kind])} />
      )}
      {document?.expires_on && (
        <p>
          {t('Ends on', 'Se termine le')} {formatLongDate(document.expires_on)}.
        </p>
      )}
      {document?.note && <p>{t('Note: ', 'Note : ')}{document.note}</p>}
      {document?.status === 'pending' && (
        <>
          <p className="text-muted">{t(...LOOK_FOR[kind])}</p>
          {kind === 'insurance' && (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('Insurance end date', 'Date de fin de l’assurance')}
              <input
                type="date"
                className="input font-normal"
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('Note, needed to refuse. The cleaner can read it.', 'Note, nécessaire pour refuser. Le préposé peut la lire.')}
            <input
              className="input font-normal"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Problem error={review.error} />
          <div className="flex gap-3">
            <button
              type="button"
              className="button"
              aria-label={`${t('Approve', 'Approuver')} ${t(...KIND[kind])}`}
              disabled={review.isPending}
              onClick={() => review.mutate(true)}
            >
              {t('Approve', 'Approuver')}
            </button>
            <button
              type="button"
              className="button-plain"
              aria-label={`${t('Refuse', 'Refuser')} ${t(...KIND[kind])}`}
              disabled={review.isPending}
              onClick={() => review.mutate(false)}
            >
              {t('Refuse', 'Refuser')}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

const WARNING: Record<ApplicationWarning, Words> = {
  same_person: ['Another account has the same legal name and birth date.', 'Un autre compte a le même nom légal et la même date de naissance.'],
  same_phone: ['Another account uses the same phone number.', 'Un autre compte utilise le même numéro de téléphone.'],
  same_file: ['Another account sent exactly the same document.', 'Un autre compte a envoyé exactement le même document.'],
  reference_is_cleaner: ['One of the references is also a cleaner here.', 'Une des références est aussi un préposé ici.'],
}

function Warnings({ cleanerId }: { cleanerId: string }) {
  const warnings = useQuery({
    queryKey: ['warnings', cleanerId],
    queryFn: () => api.getApplicationWarnings(cleanerId),
  })
  if (warnings.error) return <Problem error={warnings.error} />
  if (!warnings.data?.length) return null
  return (
    <section className="rounded-[14px] border-2 border-danger bg-white p-5">
      <h2 className="text-lg font-semibold">{t('Look at this before you decide', 'Regardez ceci avant de décider')}</h2>
      <ul className="list-disc pl-5">
        {warnings.data.map((w) => (
          <li key={w}>{t(...WARNING[w])}</li>
        ))}
      </ul>
    </section>
  )
}

function CleanerPage(props: { cleaner: Cleaner; catalogue: Catalogue; onBack: () => void }) {
  const { cleaner, catalogue } = props
  const [note, setNote] = useState('')
  const checks = useChange((c: { references: boolean; call: boolean }) =>
    api.saveCleanerChecks(cleaner.user_id, c.references, c.call),
  )
  const decide = useChange((status: 'approved' | 'draft' | 'rejected' | 'paused') =>
    api.decideCleaner(cleaner.user_id, status, note),
  )
  const { references_checked: references, call_done: call } = cleaner
  const facts = [
    [t('Legal name', 'Nom légal'), cleaner.legal_name],
    [t('Email', 'Courriel'), cleaner.email],
    [t('Phone', 'Téléphone'), cleaner.phone],
    [t('Birth date', 'Date de naissance'), cleaner.birth_date],
    [t('Address', 'Adresse'), cleaner.home_address],
    [t('HST or GST number', 'Numéro de TVH ou de TPS'), cleaner.hst_number ?? t('Not registered', 'Non inscrit')],
    [t('Languages', 'Langues'), cleaner.languages.map((l) => ({ en: t('English', 'Anglais'), fr: t('French', 'Français') })[l]).join(', ')],
    [t('Supplies', 'Produits'), cleaner.has_supplies ? t('Brings their own', 'Apporte les siens') : t('Needs the customer’s', 'A besoin de ceux du client')],
    [
      t('Areas', 'Secteurs'),
      catalogue.areas
        .filter((a) => cleaner.areas.includes(a.id))
        .map((a) => nameOf(a))
        .join(', '),
    ],
    [
      t('Arrival hours', 'Heures d’arrivée'),
      DAYS.map((day, d) => ({
        day: t(...day),
        hours: cleaner.slots.filter((s) => Math.floor(s / 100) === d).map((s) => s % 100),
      }))
        .filter((x) => x.hours.length)
        .map((x) => `${x.day} ${x.hours.sort((a, b) => a - b).join(', ')}`)
        .join('; '),
    ],
  ]
  const button = (label: string, status: Parameters<typeof decide.mutate>[0], primary = false) => (
    <button
      type="button"
      className={primary ? 'button' : 'button-plain'}
      disabled={decide.isPending}
      onClick={() => decide.mutate(status)}
    >
      {label}
    </button>
  )

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header className="flex flex-col items-start gap-2">
        <button type="button" className="min-h-[44px] font-semibold text-brand" onClick={props.onBack}>
          {t('Back to all cleaners', 'Retour à tous les préposés')}
        </button>
        <h1 className="text-3xl font-bold">{cleaner.display_name || cleaner.email}</h1>
        <p className="text-muted">{t(...STATUS[cleaner.status])}</p>
        {cleaner.decision_note && <p>{t('Last note: ', 'Dernière note : ')}{cleaner.decision_note}</p>}
      </header>
      <Warnings cleanerId={cleaner.user_id} />
      <dl className="grid gap-x-6 gap-y-2 rounded-[14px] border border-line bg-white p-5 sm:grid-cols-[180px_1fr]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="break-words">{value || t('Not given yet', 'Pas encore fourni')}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        {DOCUMENT_KINDS.map((kind) => {
          const document = latest(cleaner, kind)
          return <DocumentReview key={document?.id ?? kind} kind={kind} document={document} />
        })}
      </div>
      <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5">
        <h2 className="text-xl font-semibold">{t('Calls', 'Appels')}</h2>
        <ul>
          {cleaner.reference_contacts.map((r) => (
            <li key={r.phone}>
              {r.name}, {r.phone}
            </li>
          ))}
        </ul>
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={references}
            disabled={checks.isPending || cleaner.status !== 'submitted'}
            onChange={(e) => checks.mutate({ references: e.target.checked, call })}
          />
          {t('I spoke with both references', 'J’ai parlé aux deux références')}
        </label>
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={call}
            disabled={checks.isPending || cleaner.status !== 'submitted'}
            onChange={(e) => checks.mutate({ references, call: e.target.checked })}
          />
          {t('I held the video call', 'J’ai fait l’appel vidéo')}
        </label>
        <Problem error={checks.error} />
      </section>
      {(cleaner.status === 'submitted' ||
        cleaner.status === 'approved' ||
        cleaner.status === 'paused') && (
        <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5">
          <h2 className="text-xl font-semibold">{t('Your decision', 'Votre décision')}</h2>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('Reason, needed for anything but an approval. The cleaner can read it.', 'Raison, nécessaire sauf pour une approbation. Le préposé peut la lire.')}
            <input
              className="input font-normal"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Problem error={decide.error} />
          <div className="flex flex-wrap gap-3">
            {cleaner.status !== 'approved' && button(t('Approve this cleaner', 'Approuver ce préposé'), 'approved', true)}
            {cleaner.status === 'submitted' && button(t('Send back for changes', 'Renvoyer pour corrections'), 'draft')}
            {cleaner.status !== 'approved' && button(t('Do not approve', 'Ne pas approuver'), 'rejected')}
            {cleaner.status === 'approved' && button(t('Pause this cleaner', 'Mettre en pause'), 'paused')}
          </div>
          {cleaner.status === 'approved' && (
            <p className="text-sm text-muted">
              {t('Pausing stops new offers and hands accepted jobs to other cleaners.', 'La pause arrête les nouvelles offres et confie les ménages acceptés à d’autres préposés.')}
            </p>
          )}
        </section>
      )}
    </div>
  )
}

export function Cleaners({ catalogue, admin }: { catalogue: Catalogue; admin: AdminUser }) {
  const canReview = admin.role === 'owner' || admin.can_review_cleaners
  const [openId, setOpenId] = useState<string | null>(null)
  const summaries = useQuery({ queryKey: ['cleaner-summaries'], queryFn: api.getCleanerSummaries })
  const applications = useQuery({
    queryKey: ['applications'],
    queryFn: api.getApplications,
    enabled: canReview,
  })
  const find = (id: string | null) => applications.data?.find((c) => c.user_id === id)
  const opened = find(openId)
  if (opened) {
    return <CleanerPage cleaner={opened} catalogue={catalogue} onBack={() => setOpenId(null)} />
  }

  const problem = summaries.error ?? applications.error
  const rows = (summaries.data ?? [])
    .map((s) => {
      const application = find(s.user_id)
      return { ...s, waiting: application ? waitingFor(application) : null }
    })
    .sort((a, b) => Number(!!b.waiting) - Number(!!a.waiting))
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Cleaners', 'Préposés')}</h1>
        <p className="mt-1 text-muted">
          {t(
            'A person approves every cleaner. Documents are visible only to the owner and to admins the owner allows.',
            'Chaque préposé est approuvé par une personne. Les documents sont visibles seulement pour le propriétaire et les administrateurs qu’il autorise.',
          )}
        </p>
      </header>
      {problem && <p role="alert">{errorText(problem)}</p>}
      {rows.length === 0 && summaries.data && (
        <p className="text-muted">{t('Nobody has signed up to clean yet.', 'Personne ne s’est encore inscrit pour faire des ménages.')}</p>
      )}
      {rows.length > 0 && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Cleaner', 'Préposé')}</th>
                <th scope="col">{t('Status', 'Statut')}</th>
                <th scope="col">{t('Waiting on you', 'En attente de vous')}</th>
                <th scope="col">{t('Jobs finished', 'Ménages terminés')}</th>
                <th scope="col">{t('Cancelled in 30 days', 'Annulés en 30 jours')}</th>
                {canReview && <th scope="col">{t('Open', 'Ouvrir')}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.user_id}>
                  <th scope="row">{c.name || t('No name yet', 'Pas encore de nom')}</th>
                  <td>{t(...STATUS[c.status])}</td>
                  <td className="font-semibold">{c.waiting ?? ''}</td>
                  <td>{c.jobs_finished}</td>
                  <td className={c.recent_cancellations >= 4 ? 'font-semibold text-danger' : ''}>
                    {c.recent_cancellations}
                    {c.recent_cancellations >= 4 && t(', review this account', ', vérifiez ce compte')}
                  </td>
                  {canReview && (
                    <td>
                      <button
                        type="button"
                        className="min-h-[44px] font-semibold text-brand underline"
                        aria-label={`${t('Open', 'Ouvrir')} ${c.name || t('cleaner without a name', 'préposé sans nom')}`}
                        onClick={() => setOpenId(c.user_id)}
                      >
                        {t('Open', 'Ouvrir')}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
