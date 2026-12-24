import {
  type ApplicationWarning,
  type AdminUser,
  type Catalogue,
  type Cleaner,
  type CleanerDocument,
  type CleanerStatus,
  DOCUMENT_KINDS,
  type DocumentKind,
  formatDate,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { Files } from '../Files'

const STATUS: Record<CleanerStatus, string> = {
  draft: 'Filling in',
  submitted: 'Waiting for you',
  approved: 'Approved',
  paused: 'Paused',
  rejected: 'Not approved',
}
const KIND: Record<DocumentKind, string> = {
  id: 'Photo ID',
  selfie: 'Selfie',
  record_check: 'Criminal record check',
  insurance: 'Insurance certificate',
  profile_photo: 'Profile photo',
}
const LOOK_FOR: Record<DocumentKind, string> = {
  id: 'The name matches the legal name, the birth date matches, and it has not expired.',
  selfie: 'It is the same person as on the ID.',
  record_check:
    'It is less than 6 months old and in the same name. If it lists a record, decide only on whether it relates to working in people’s homes, and write down why.',
  insurance: 'Commercial general liability, $2 million or more, in this person’s name.',
  profile_photo: 'A clear face. Customers will see it.',
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const latest = (cleaner: Cleaner, kind: DocumentKind) =>
  cleaner.documents.find((d) => d.kind === kind)

/** Applications first, then new documents from approved cleaners, such as a renewed certificate. */
const waitingFor = (c: Cleaner) =>
  c.status === 'submitted'
    ? 'Application'
    : c.status === 'approved' && DOCUMENT_KINDS.some((k) => latest(c, k)?.status === 'pending')
      ? 'New document'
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
        <h3 className="text-lg font-semibold">{KIND[kind]}</h3>
        <p className="text-sm font-semibold text-muted">
          {!document
            ? 'Missing'
            : { pending: 'To check', approved: 'Approved', rejected: 'Refused' }[document.status]}
        </p>
      </div>
      {document?.file_deleted_at && (
        <p className="text-muted">
          Checked, then deleted on {formatDate(document.file_deleted_at.slice(0, 10), 'en', { dateStyle: 'long' })}.
        </p>
      )}
      {document && !document.file_deleted_at && (
        <Files bucket="cleaner-documents" paths={[document.path]} label={KIND[kind]} />
      )}
      {document?.expires_on && <p>Ends on {formatDate(document.expires_on, 'en', { dateStyle: 'long' })}.</p>}
      {document?.note && <p>Note: {document.note}</p>}
      {document?.status === 'pending' && (
        <>
          <p className="text-muted">{LOOK_FOR[kind]}</p>
          {kind === 'insurance' && (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Insurance end date
              <input
                type="date"
                className="input font-normal"
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Note, needed to refuse. The cleaner can read it.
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
              aria-label={`Approve ${KIND[kind]}`}
              disabled={review.isPending}
              onClick={() => review.mutate(true)}
            >
              Approve
            </button>
            <button
              type="button"
              className="button-plain"
              aria-label={`Refuse ${KIND[kind]}`}
              disabled={review.isPending}
              onClick={() => review.mutate(false)}
            >
              Refuse
            </button>
          </div>
        </>
      )}
    </section>
  )
}

const WARNING: Record<ApplicationWarning, string> = {
  same_person: 'Another account has the same legal name and birth date.',
  same_phone: 'Another account uses the same phone number.',
  same_file: 'Another account sent exactly the same document.',
  reference_is_cleaner: 'One of the references is also a cleaner here.',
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
      <h2 className="text-lg font-semibold">Look at this before you decide</h2>
      <ul className="list-disc pl-5">
        {warnings.data.map((w) => (
          <li key={w}>{WARNING[w]}</li>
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
    ['Legal name', cleaner.legal_name],
    ['Email', cleaner.email],
    ['Phone', cleaner.phone],
    ['Birth date', cleaner.birth_date],
    ['Address', cleaner.home_address],
    ['HST or GST number', cleaner.hst_number ?? 'Not registered'],
    ['Languages', cleaner.languages.map((l) => ({ en: 'English', fr: 'French' })[l]).join(', ')],
    ['Supplies', cleaner.has_supplies ? 'Brings their own' : 'Needs the customer’s'],
    [
      'Areas',
      catalogue.areas
        .filter((a) => cleaner.areas.includes(a.id))
        .map((a) => a.name_en)
        .join(', '),
    ],
    [
      'Arrival hours',
      DAYS.map((day, d) => ({
        day,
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
          Back to all cleaners
        </button>
        <h1 className="text-3xl font-bold">{cleaner.display_name || cleaner.email}</h1>
        <p className="text-muted">{STATUS[cleaner.status]}</p>
        {cleaner.decision_note && <p>Last note: {cleaner.decision_note}</p>}
      </header>
      <Warnings cleanerId={cleaner.user_id} />
      <dl className="grid gap-x-6 gap-y-2 rounded-[14px] border border-line bg-white p-5 sm:grid-cols-[180px_1fr]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="break-words">{value || 'Not given yet'}</dd>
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
        <h2 className="text-xl font-semibold">Calls</h2>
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
          I spoke with both references
        </label>
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={call}
            disabled={checks.isPending || cleaner.status !== 'submitted'}
            onChange={(e) => checks.mutate({ references, call: e.target.checked })}
          />
          I held the video call
        </label>
        <Problem error={checks.error} />
      </section>
      {(cleaner.status === 'submitted' ||
        cleaner.status === 'approved' ||
        cleaner.status === 'paused') && (
        <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5">
          <h2 className="text-xl font-semibold">Your decision</h2>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Reason, needed for anything but an approval. The cleaner can read it.
            <input
              className="input font-normal"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Problem error={decide.error} />
          <div className="flex flex-wrap gap-3">
            {cleaner.status !== 'approved' && button('Approve this cleaner', 'approved', true)}
            {cleaner.status === 'submitted' && button('Send back for changes', 'draft')}
            {cleaner.status !== 'approved' && button('Do not approve', 'rejected')}
            {cleaner.status === 'approved' && button('Pause this cleaner', 'paused')}
          </div>
          {cleaner.status === 'approved' && (
            <p className="text-sm text-muted">
              Pausing stops new offers and hands accepted jobs to other cleaners.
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
        <h1 className="text-3xl font-bold">Cleaners</h1>
        <p className="mt-1 text-muted">
          A person approves every cleaner. Documents are visible only to the owner and to admins
          the owner allows.
        </p>
      </header>
      {problem && <p role="alert">{errorText(problem)}</p>}
      {rows.length === 0 && summaries.data && (
        <p className="text-muted">Nobody has signed up to clean yet.</p>
      )}
      {rows.length > 0 && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">Cleaner</th>
                <th scope="col">Status</th>
                <th scope="col">Waiting on you</th>
                <th scope="col">Jobs finished</th>
                <th scope="col">Cancelled in 30 days</th>
                {canReview && <th scope="col">Open</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.user_id}>
                  <th scope="row">{c.name || 'No name yet'}</th>
                  <td>{STATUS[c.status]}</td>
                  <td className="font-semibold">{c.waiting ?? ''}</td>
                  <td>{c.jobs_finished}</td>
                  <td className={c.recent_cancellations >= 4 ? 'font-semibold text-danger' : ''}>
                    {c.recent_cancellations}
                    {c.recent_cancellations >= 4 && ', review this account'}
                  </td>
                  {canReview && (
                    <td>
                      <button
                        type="button"
                        className="min-h-[44px] font-semibold text-brand underline"
                        aria-label={`Open ${c.name || 'cleaner without a name'}`}
                        onClick={() => setOpenId(c.user_id)}
                      >
                        Open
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
