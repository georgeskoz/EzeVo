import {
  type BookEntry,
  type Catalogue,
  EXPENSE_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type TaxSettings,
  formatMoney,
  formatPercent,
  isTaxPayment,
  summarizeBooks,
  today,
} from '@marketplace/core'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { api, errorText } from '../api'
import { CATEGORIES, PERIODS, type Period, daysOf, taxInside, toCsv } from '../books'
import { Files } from '../Files'
import { formatLongDate, lang, t } from '../lang'
import { fromText, toText } from '../settings'

const money = (cents: number) =>
  cents < 0 ? `−${formatMoney(-cents, lang, true)}` : formatMoney(cents, lang, true)
const provinceName = (code: string) =>
  ({ ON: 'Ontario', QC: t('Quebec', 'Québec'), '': t('Whole business', 'Toute l’entreprise') })[code] ?? code

const CARD = 'rounded-[14px] border border-line bg-white p-5'
const LABEL = 'flex flex-col gap-1 text-sm font-semibold'
const LINK = 'min-h-[44px] font-semibold underline'

function Problem({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  ) : null
}

function Figure({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <div className={CARD}>
      <dt className="text-sm font-semibold text-muted">{name}</dt>
      <dd className="mt-1 font-title text-2xl font-bold">{value}</dd>
      <dd className="mt-1 text-sm text-muted">{children}</dd>
    </div>
  )
}

/** `start` fills the form: an expense to correct, or to enter again for another month. */
function ExpenseForm({
  start,
  replaces,
  catalogue,
  onDone,
}: {
  start: Expense | null
  replaces: string | null
  catalogue: Catalogue
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const amount = (cents: number) => (cents ? toText(Math.abs(cents), '$') : '')
  // The same number for every try, so that a second click adds nothing.
  const [id] = useState(() => crypto.randomUUID())
  const [form, setForm] = useState({
    paid_on: (replaces && start?.paid_on) || today(),
    vendor: start?.vendor ?? '',
    category: start?.category ?? ('' as ExpenseCategory | ''),
    province: start?.province ?? '',
    total: amount(start?.total_cents ?? 0),
    gst_hst: amount(start?.gst_hst_cents ?? 0),
    qst: amount(start?.qst_cents ?? 0),
    back: (start?.total_cents ?? 0) < 0,
    note: start?.note ?? '',
  })
  const [file, setFile] = useState<File | null>(null)
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  const cents = (text: string) => (text.trim() ? fromText(text, '$') : 0)
  const taxPayment = isTaxPayment(form.category)
  const total = cents(form.total)
  const gst_hst = taxPayment ? 0 : cents(form.gst_hst)
  const qst = taxPayment ? 0 : cents(form.qst)
  const valid =
    !!total && gst_hst !== null && qst !== null && gst_hst + qst < total && !!form.vendor.trim()
  const provinces = [...new Set(catalogue.cities.map((c) => c.province))]

  const save = useMutation({
    mutationFn: async () => {
      if (!form.category || !valid) return
      const sign = form.back ? -1 : 1
      const uri = file && URL.createObjectURL(file)
      try {
        await api.saveExpense(
          {
            id,
            paid_on: form.paid_on,
            vendor: form.vendor.trim(),
            category: form.category,
            province: taxPayment ? null : form.province || null,
            total_cents: sign * total,
            gst_hst_cents: sign * gst_hst || 0,
            qst_cents: sign * qst || 0,
            note: form.note.trim() || null,
            // The receipt of last month does not belong to this month.
            receipt_path: replaces ? (start?.receipt_path ?? null) : null,
          },
          uri ? { id: crypto.randomUUID(), uri, mimeType: file.type } : null,
          replaces,
        )
      } finally {
        if (uri) URL.revokeObjectURL(uri)
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['books'] })
      onDone()
    },
  })

  return (
    <form
      className={`${CARD} flex flex-col gap-4`}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-xl font-semibold">
        {replaces ? t('Correct this expense', 'Corriger cette dépense') : t('Add an expense', 'Ajouter une dépense')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={LABEL}>
          {t('What it was for', 'Pour quoi')}
          <select
            className="input font-normal"
            required
            value={form.category}
            onChange={(e) => set({ category: e.target.value as ExpenseCategory })}
          >
            <option value="">{t('Choose', 'Choisir')}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(...CATEGORIES[c])}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          {t('Paid to', 'Payé à')}
          <input
            className="input font-normal"
            required
            maxLength={120}
            value={form.vendor}
            onChange={(e) => set({ vendor: e.target.value })}
          />
        </label>
        <label className={LABEL}>
          {t('Date paid', 'Date du paiement')}
          <input
            className="input font-normal"
            type="date"
            required
            max={today()}
            value={form.paid_on}
            onChange={(e) => set({ paid_on: e.target.value })}
          />
        </label>
        <label className={LABEL}>
          {t('Total in Canadian dollars, with taxes', 'Total en dollars canadiens, taxes comprises')}
          <input
            className="input font-normal"
            inputMode="decimal"
            required
            value={form.total}
            onChange={(e) => set({ total: e.target.value })}
          />
        </label>
        {!taxPayment && (
          <>
            <label className={LABEL}>
              {t('GST or HST on the receipt', 'TPS ou TVH sur le reçu')}
              <input
                className="input font-normal"
                inputMode="decimal"
                value={form.gst_hst}
                onChange={(e) => set({ gst_hst: e.target.value })}
              />
            </label>
            <label className={LABEL}>
              {t('QST on the receipt', 'TVQ sur le reçu')}
              <input
                className="input font-normal"
                inputMode="decimal"
                value={form.qst}
                onChange={(e) => set({ qst: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap items-center gap-x-4 sm:col-span-2">
              <span className="text-sm text-muted">
                {t('Work the tax out from the total, if all of it was taxed:', 'Calculer la taxe à partir du total, si tout était taxé :')}
              </span>
              {provinces.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`${LINK} text-brand`}
                  disabled={!total}
                  onClick={() => {
                    const inside = taxInside(total ?? 0, catalogue.taxes.filter((x) => x.province === p))
                    set({ gst_hst: amount(inside.gst_hst), qst: amount(inside.qst) })
                  }}
                >
                  {provinceName(p)}
                </button>
              ))}
            </div>
            <label className={LABEL}>
              {t('Which province it was for', 'Pour quelle province')}
              <select
                className="input font-normal"
                value={form.province}
                onChange={(e) => set({ province: e.target.value })}
              >
                {['', ...provinces].map((p) => (
                  <option key={p} value={p}>
                    {provinceName(p)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className={LABEL}>
          {t('Receipt, a photo or PDF', 'Reçu, photo ou PDF')}
          <input
            className="input py-2 font-normal"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <label className={`${LABEL} sm:col-span-2`}>
          {t('Note', 'Note')}
          <input
            className="input font-normal"
            maxLength={500}
            value={form.note}
            onChange={(e) => set({ note: e.target.value })}
          />
        </label>
      </div>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" checked={form.back} onChange={(e) => set({ back: e.target.checked })} />
        {t('This is money we got back', 'C’est de l’argent qu’on nous a rendu')}
      </label>
      <Problem error={save.error} />
      <div className="flex gap-3">
        <button type="submit" className="button" disabled={!valid || save.isPending}>
          {t('Save', 'Enregistrer')}
        </button>
        <button type="button" className="button-plain" onClick={onDone}>
          {t('Cancel', 'Annuler')}
        </button>
      </div>
    </form>
  )
}

function TaxForm({ settings }: { settings: TaxSettings }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(settings)
  const [rate, setRate] = useState(
    settings.income_tax_bps === null ? '' : toText(settings.income_tax_bps, '%'),
  )
  const bps = rate.trim() ? fromText(rate, '%') : null
  const badRate = !!rate.trim() && (bps === null || bps > 6000)
  const save = useMutation({
    mutationFn: () => api.saveTaxSettings({ ...form, income_tax_bps: bps }),
    onSuccess: () =>
      Promise.all(
        ['books', 'tax-settings'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  })
  const field = (key: 'gst_hst_number' | 'gst_hst_since' | 'qst_number' | 'qst_since', label: string) => (
    <label className={LABEL}>
      {label}
      <input
        className="input font-normal"
        type={key.endsWith('since') ? 'date' : 'text'}
        maxLength={40}
        value={form[key] ?? ''}
        onChange={(e) => {
          save.reset()
          setForm({ ...form, [key]: e.target.value || null })
        }}
      />
    </label>
  )
  return (
    <form
      className={`${CARD} flex flex-col gap-4`}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-xl font-semibold">{t('Tax settings', 'Réglages des taxes')}</h2>
      <p className="text-muted">
        {t(
          'Tax paid on expenses counts as money to claim back only from the day of registration.',
          'La taxe payée sur les dépenses compte comme récupérable seulement à partir du jour de l’inscription.',
        )}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {field('gst_hst_number', t('GST/HST number', 'Numéro de TPS/TVH'))}
        {field('gst_hst_since', t('Registered for GST/HST since', 'Inscrit à la TPS/TVH depuis le'))}
        {field('qst_number', t('QST number', 'Numéro de TVQ'))}
        {field('qst_since', t('Registered for QST since', 'Inscrit à la TVQ depuis le'))}
        <label className={LABEL}>
          {t('Income tax rate of the company, in percent', 'Taux d’impôt de l’entreprise, en pourcentage')}
          <input
            className="input font-normal"
            inputMode="decimal"
            aria-invalid={badRate}
            value={rate}
            onChange={(e) => {
              save.reset()
              setRate(e.target.value)
            }}
          />
          <span className="font-normal text-muted">
            {t(
              'It depends on the province where the company is based, not on the customer. Ask your accountant for it.',
              'Il dépend de la province où l’entreprise est établie, et non du client. Demandez-le à votre comptable.',
            )}
          </span>
        </label>
      </div>
      <Problem error={save.error} />
      <div className="flex items-center gap-4">
        <button type="submit" className="button" disabled={badRate || save.isPending}>
          {t('Save tax settings', 'Enregistrer les réglages')}
        </button>
        <span role="status">{save.isSuccess && t('Saved', 'Enregistré')}</span>
      </div>
    </form>
  )
}

function Expenses({
  entries,
  canChange,
  onOpen,
}: {
  entries: BookEntry[]
  canChange: boolean
  onOpen: (expense: Expense, correct: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [receipt, setReceipt] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const open = useMutation({
    mutationFn: ({ id }: { id: string; correct: boolean }) => api.getExpense(id),
    onSuccess: (expense, { correct }) => onOpen(expense, correct),
  })
  const remove = useMutation({
    mutationFn: api.voidExpense,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['books'] })
      setRemoving(null)
    },
  })
  return (
    <>
      <Problem error={open.error ?? remove.error} />
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Paid to', 'Payé à')}</th>
              <th scope="col">{t('For', 'Pour')}</th>
              <th scope="col">{t('Province', 'Province')}</th>
              <th scope="col">{t('Total', 'Total')}</th>
              <th scope="col">{t('Tax to claim back', 'Taxe à récupérer')}</th>
              <th scope="col">{t('Change', 'Modifier')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="align-top">
                <th scope="row">
                  {e.label}
                  <span className="block text-sm font-normal text-muted">{formatLongDate(e.day)}</span>
                  {e.note && <span className="block text-sm font-normal text-muted">{e.note}</span>}
                </th>
                <td>{e.category && t(...CATEGORIES[e.category])}</td>
                <td>{e.kind === 'expense' && provinceName(e.province ?? '')}</td>
                <td>{money(e.total)}</td>
                <td>{e.kind === 'expense' && money(e.gst_hst + e.qst)}</td>
                <td>
                  <div className="flex flex-wrap gap-x-4">
                    {e.receipt_path && (
                      <button
                        type="button"
                        className={`${LINK} text-brand`}
                        aria-expanded={receipt === e.id}
                        aria-label={`${t('Receipt', 'Reçu')} ${e.label}`}
                        onClick={() => setReceipt(receipt === e.id ? null : e.id)}
                      >
                        {t('Receipt', 'Reçu')}
                      </button>
                    )}
                    {canChange && (
                      <>
                        <button
                          type="button"
                          className={`${LINK} text-brand`}
                          aria-label={`${t('Correct', 'Corriger')} ${e.label}`}
                          onClick={() => open.mutate({ id: e.id, correct: true })}
                        >
                          {t('Correct', 'Corriger')}
                        </button>
                        <button
                          type="button"
                          className={`${LINK} text-brand`}
                          aria-label={`${t('Enter again', 'Entrer de nouveau')} ${e.label}`}
                          onClick={() => open.mutate({ id: e.id, correct: false })}
                        >
                          {t('Enter again', 'Entrer de nouveau')}
                        </button>
                        <button
                          type="button"
                          className={`${LINK} text-danger`}
                          aria-label={`${removing === e.id ? t('Yes, remove', 'Oui, retirer') : t('Remove', 'Retirer')} ${e.label}`}
                          disabled={remove.isPending}
                          onClick={() => (removing === e.id ? remove.mutate(e.id) : setRemoving(e.id))}
                        >
                          {removing === e.id ? t('Yes, remove', 'Oui, retirer') : t('Remove', 'Retirer')}
                        </button>
                      </>
                    )}
                  </div>
                  {receipt === e.id && e.receipt_path && (
                    <Files bucket="receipts" paths={[e.receipt_path]} label={t('Receipt', 'Reçu')} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Accounting({ catalogue, canChange }: { catalogue: Catalogue; canChange: boolean }) {
  const [period, setPeriod] = useState<Period>('this_year')
  const [custom, setCustom] = useState(() => daysOf('this_year', today()))
  const [withTests, setWithTests] = useState(false)
  const [form, setForm] = useState<{ start: Expense | null; replaces: string | null } | null>(null)
  const [from, to] = period === 'custom' ? custom : daysOf(period, today())
  const books = useQuery({
    queryKey: ['books', from, to, withTests],
    queryFn: () => api.getBooks(from, to, withTests),
    enabled: !!from && !!to,
    placeholderData: keepPreviousData,
  })
  const settings = useQuery({ queryKey: ['tax-settings'], queryFn: api.getTaxSettings })

  const entries = books.data?.entries ?? []
  const sums = summarizeBooks(entries, settings.data?.income_tax_bps ?? null)
  const spent = entries.filter((e) => e.kind === 'expense' || e.kind === 'tax_payment')
  const owed = books.data?.owed ?? { gst_hst: 0, qst: 0 }
  // Stripe Canada: 2.9% and 30 cents for each card payment. We pay it, not the cleaner.
  const cardFees = entries
    .filter((e) => e.kind === 'visit' || e.kind === 'late_fee')
    .reduce((sum, e) => sum + Math.round(e.total * 0.029) + 30, 0)
  const missing = settings.data && [
    !settings.data.gst_hst_number && t('GST/HST', 'TPS/TVH'),
    !settings.data.qst_number && t('QST', 'TVQ'),
  ].filter(Boolean).join(t(' and ', ' et '))

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toCsv(entries)], { type: 'text/csv;charset=utf-8' }))
    link.download = `${withTests ? 'TEST-' : ''}ezevo-${from}-${to}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Accounting', 'Comptabilité')}</h1>
        <p className="mt-1 text-muted">
          {t(
            'Income comes from the payments by itself. You enter the expenses. The figures are a guide until your accountant has checked them.',
            'Les revenus viennent des paiements automatiquement. Vous entrez les dépenses. Les chiffres sont indicatifs tant que votre comptable ne les a pas vérifiés.',
          )}
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-4">
        <label className={LABEL}>
          {t('Period', 'Période')}
          <select
            className="input font-normal"
            value={period}
            onChange={(e) => {
              setCustom([from, to])
              setPeriod(e.target.value as Period)
            }}
          >
            {Object.entries(PERIODS).map(([id, name]) => (
              <option key={id} value={id}>
                {t(...name)}
              </option>
            ))}
          </select>
        </label>
        {period === 'custom' && (
          <>
            <label className={LABEL}>
              {t('From', 'Du')}
              <input
                type="date"
                className="input font-normal"
                value={from}
                onChange={(e) => setCustom([e.target.value, to])}
              />
            </label>
            <label className={LABEL}>
              {t('To', 'Au')}
              <input
                type="date"
                className="input font-normal"
                value={to}
                onChange={(e) => setCustom([from, e.target.value])}
              />
            </label>
          </>
        )}
        <button type="button" className="button-plain" disabled={!entries.length} onClick={download}>
          {t('Download for the accountant', 'Télécharger pour le comptable')}
        </button>
        <label className="flex min-h-[44px] items-center gap-3">
          <input type="checkbox" checked={withTests} onChange={(e) => setWithTests(e.target.checked)} />
          {t('Include test payments', 'Inclure les paiements d’essai')}
        </label>
      </div>

      {withTests ? (
        <p role="status" className="rounded-[14px] bg-sun p-4 font-semibold">
          {t('These figures include test payments. They are not real income.', 'Ces chiffres comprennent des paiements d’essai. Ce ne sont pas de vrais revenus.')}
        </p>
      ) : (
        catalogue.paymentMode !== 'off' && (
          <p className="text-muted">
            {t('Payments are in test mode, so they are not counted as income.', 'Les paiements sont en mode essai et ne comptent donc pas comme des revenus.')}
          </p>
        )
      )}
      {missing && (
        <p className="rounded-[14px] bg-danger-soft p-4">
          {t(
            `The price of every clean includes sales tax, but no ${missing} number is entered below. Only a registered business may charge it: register before real payments start.`,
            `Le prix de chaque ménage comprend les taxes, mais aucun numéro de ${missing} n’est entré ci-dessous. Seule une entreprise inscrite peut les facturer : inscrivez-vous avant les premiers vrais paiements.`,
          )}
        </p>
      )}
      <Problem error={books.error ?? settings.error} />

      {books.data && (
        <>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Figure name={t('Our share', 'Notre part')} value={money(sums.total.share)}>
              {t(`Paid cleans: ${sums.total.visits}. After refunds and without tax`, `Ménages payés : ${sums.total.visits}. Après remboursements et sans taxes`)}
            </Figure>
            <Figure name={t('Expenses', 'Dépenses')} value={money(sums.total.expenses)}>
              {t('Without the tax we can claim back', 'Sans la taxe récupérable')}
            </Figure>
            <Figure
              name={sums.total.profit < 0 ? t('Loss', 'Perte') : t('Profit', 'Profit')}
              value={money(sums.total.profit)}
            >
              {t('Before income tax', 'Avant impôt')}
            </Figure>
            <Figure name={t('Sales tax to send', 'Taxes de vente à verser')} value={money(owed.gst_hst + owed.qst)}>
              {t(`Up to ${formatLongDate(to)}, since the first day. Below zero, it comes back to you.`, `Jusqu’au ${formatLongDate(to)}, depuis le premier jour. Sous zéro, on vous le rend.`)}
            </Figure>
            <Figure
              name={t('Income tax to set aside', 'Impôt à mettre de côté')}
              value={sums.incomeTax === null ? '–' : money(sums.incomeTax)}
            >
              {sums.incomeTax === null
                ? t('Enter the company’s rate below', 'Entrez le taux de l’entreprise ci-dessous')
                : t(
                    `An estimate at ${formatPercent((settings.data?.income_tax_bps ?? 0) / 100, lang)}. Already paid: ${money(sums.incomeTaxPaid)}`,
                    `Une estimation à ${formatPercent((settings.data?.income_tax_bps ?? 0) / 100, lang)}. Déjà payé : ${money(sums.incomeTaxPaid)}`,
                  )}
            </Figure>
          </dl>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">{t('By province', 'Par province')}</h2>
            <p className="text-muted">
              {t(
                'The tax follows the home that is cleaned, not the address of the customer or the cleaner.',
                'La taxe suit le logement nettoyé, et non l’adresse du client ou du préposé.',
              )}
            </p>
            {sums.provinces.length === 0 ? (
              <p className="text-muted">{t('Nothing in this period yet.', 'Rien pour cette période.')}</p>
            ) : (
              <div className="table-card">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('Province', 'Province')}</th>
                      <th scope="col">{t('Customers paid', 'Payé par les clients')}</th>
                      <th scope="col">{t('Sales tax', 'Taxes de vente')}</th>
                      <th scope="col">{t('To the cleaners', 'Aux préposés')}</th>
                      <th scope="col">{t('Our share', 'Notre part')}</th>
                      <th scope="col">{t('Expenses', 'Dépenses')}</th>
                      <th scope="col">{t('Profit', 'Profit')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...sums.provinces, ['total', sums.total] as const].map(([code, s]) => (
                      <tr key={code} className={code === 'total' ? 'font-semibold' : ''}>
                        <th scope="row">{code === 'total' ? t('Total', 'Total') : provinceName(code)}</th>
                        {[s.paid, s.tax, s.cleaner, s.share, s.expenses, s.profit].map((cents, i) => (
                          <td key={i} className="whitespace-nowrap">{money(cents)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">{t('Sales tax', 'Taxes de vente')}</h2>
            <div className="table-card">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('Tax', 'Taxe')}</th>
                    <th scope="col">{t('Collected', 'Perçue')}</th>
                    <th scope="col">{t('To claim back', 'À récupérer')}</th>
                    <th scope="col">{t('Sent', 'Versée')}</th>
                    <th scope="col">{t('Still to send', 'Reste à verser')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(['gst_hst', 'qst'] as const).map((tax) => (
                    <tr key={tax}>
                      <th scope="row">{tax === 'qst' ? t('QST', 'TVQ') : t('GST/HST', 'TPS/TVH')}</th>
                      <td>{money(sums.taxes[tax].collected)}</td>
                      <td>{money(sums.taxes[tax].claimed)}</td>
                      <td>{money(sums.taxes[tax].sent)}</td>
                      <td className="font-semibold">{money(owed[tax])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">{t('Expenses and tax payments', 'Dépenses et paiements de taxes')}</h2>
            {cardFees > 0 && !sums.categories.some(([c]) => c === 'payment_fees') && (
              <p className="text-muted">
                {t(
                  `Stripe’s fees for these payments are not entered yet: about ${money(cardFees)}. Enter the amount on Stripe’s invoice.`,
                  `Les frais de Stripe pour ces paiements ne sont pas encore entrés : environ ${money(cardFees)}. Entrez le montant de la facture de Stripe.`,
                )}
              </p>
            )}
            {!canChange ? null : form ? (
              <ExpenseForm
                key={`${form.replaces}-${form.start?.id}`}
                {...form}
                catalogue={catalogue}
                onDone={() => setForm(null)}
              />
            ) : (
              <button
                type="button"
                className="button self-start"
                onClick={() => setForm({ start: null, replaces: null })}
              >
                {t('Add an expense', 'Ajouter une dépense')}
              </button>
            )}
            {sums.categories.length > 1 && (
              <ul className="flex flex-wrap gap-2">
                {sums.categories.map(([category, cents]) => (
                  <li key={category} className="rounded-[10px] bg-brand-soft px-3 py-2 text-sm">
                    {t(...CATEGORIES[category])}: <strong>{money(cents)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {spent.length > 0 && (
              <Expenses
                entries={spent}
                canChange={canChange}
                onOpen={(start, correct) => setForm({ start, replaces: correct ? start.id : null })}
              />
            )}
          </section>
        </>
      )}
      {canChange && settings.data && <TaxForm settings={settings.data} />}
    </div>
  )
}
