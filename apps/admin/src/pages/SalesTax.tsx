import {
  type Catalogue,
  type Sales,
  type TaxSettings,
  SALES_LIMIT,
  formatMoney,
  formatPercent,
  lastQuarters,
  salesLimit,
  today,
} from '@marketplace/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { formatLongDate, lang, t } from '../lang'
import { fromText, toText } from '../settings'

const CARD = 'rounded-[14px] border border-line bg-white p-5 flex flex-col gap-4'
const LABEL = 'flex flex-col gap-1 text-sm font-semibold'
const money = (cents: number) => formatMoney(cents, lang, true)

/** From when each tax is charged, or null. It takes both a number and a date. */
const starts = (s: TaxSettings) => ({
  gst_hst: (s.gst_hst_number && s.gst_hst_since) || null,
  qst: (s.qst_number && s.qst_since) || null,
})

function startText(tax: 'gst_hst' | 'qst', since: string | null) {
  const name = tax === 'qst' ? t('QST, in Quebec', 'TVQ, au Québec') : t('GST/HST', 'TPS/TVH')
  if (!since) return t(`${name}: not charged to customers.`, `${name} : non facturée aux clients.`)
  return since > today()
    ? t(`${name}: charged for visits from ${formatLongDate(since)}.`, `${name} : facturée pour les visites à partir du ${formatLongDate(since)}.`)
    : t(`${name}: charged since ${formatLongDate(since)}.`, `${name} : facturée depuis le ${formatLongDate(since)}.`)
}

function Meter({ name, cents }: { name: string; cents: number }) {
  const part = Math.max(0, Math.min(1, cents / SALES_LIMIT))
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap justify-between gap-x-4">
        <span className="font-semibold">{name}</span>
        <span>{t(`${money(cents)} of ${formatMoney(SALES_LIMIT, lang)}`, `${money(cents)} sur ${formatMoney(SALES_LIMIT, lang)}`)}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-brand-soft" aria-hidden="true">
        <div
          className={`h-full rounded-full ${cents > SALES_LIMIT ? 'bg-danger' : 'bg-brand'}`}
          style={{ width: `${part * 100}%` }}
        />
      </div>
    </div>
  )
}

/** Whether customers pay sales tax, and how close the company is to having to charge it. */
export function SalesLimit({ sales, settings }: { sales: Sales; settings: TaxSettings }) {
  const start = starts(settings)
  const limit = salesLimit(sales, settings)
  const registered = !!start.gst_hst && !!start.qst
  const quarter = sales.quarters[0]?.start ?? lastQuarters(today())[0] ?? ''
  const old = settings.other_sales_on !== null && settings.other_sales_on < quarter
  return (
    <section className={CARD}>
      <h2 className="text-xl font-semibold">{t('Sales tax and the $30,000 limit', 'Les taxes et la limite de 30 000 $')}</h2>
      <ul className="font-semibold">
        <li>{startText('gst_hst', start.gst_hst)}</li>
        <li>{startText('qst', start.qst)}</li>
      </ul>
      {sales.untaxed > 0 && (
        <p className="rounded-[14px] bg-danger-soft p-4">
          {t(
            `Visits booked without the tax, for a day on which it is due: ${sales.untaxed}. The customers keep the price they agreed to, so ask your accountant how to pay the tax on these.`,
            `Visites réservées sans les taxes, pour un jour où elles sont dues : ${sales.untaxed}. Les clients gardent le prix convenu. Demandez à votre comptable comment payer les taxes sur ces visites.`,
          )}
        </p>
      )}
      {!registered && (
        <>
          {limit.status === 'over' && (
            <p role="alert" className="rounded-[14px] bg-danger-soft p-4 font-semibold">
              {limit.due === 'now'
                ? t(
                    'Sales passed $30,000 in one quarter. The tax is due from the sale that passed it. Register now, then enter the numbers and the date below.',
                    'Les ventes ont dépassé 30 000 $ en un seul trimestre. Les taxes sont dues à partir de la vente qui a dépassé la limite. Inscrivez-vous maintenant, puis entrez les numéros et la date ci-dessous.',
                  )
                : t(
                    `Sales passed $30,000 in four quarters. Register, and charge the tax from ${formatLongDate(limit.due ?? '')} at the latest. Enter the numbers and the date below.`,
                    `Les ventes ont dépassé 30 000 $ en quatre trimestres. Inscrivez-vous et percevez les taxes à partir du ${formatLongDate(limit.due ?? '')} au plus tard. Entrez les numéros et la date ci-dessous.`,
                  )}
            </p>
          )}
          {limit.status === 'near' && (
            <p role="status" className="rounded-[14px] bg-sun p-4 font-semibold">
              {t(
                'Sales are close to $30,000. Call your accountant now, so that the numbers are ready in time.',
                'Les ventes approchent 30 000 $. Appelez votre comptable dès maintenant pour avoir les numéros à temps.',
              )}
            </p>
          )}
          <Meter name={t('This quarter', 'Ce trimestre')} cents={limit.quarter} />
          <Meter name={t('This quarter and the three before it', 'Ce trimestre et les trois précédents')} cents={limit.year} />
          <p className="text-muted">
            {t(
              'The limit counts every taxable sale of the company, and of the companies it is associated with, not only EzeVo. EzeVo’s own sales are counted here at the full price of the cleans, before tax. You get an email at 80% and when the limit is passed.',
              'La limite compte toutes les ventes taxables de l’entreprise et des entreprises qui lui sont associées, et pas seulement EzeVo. Les ventes d’EzeVo sont comptées ici au plein prix des ménages, avant taxes. Vous recevez un courriel à 80 % et quand la limite est dépassée.',
            )}
          </p>
          {settings.other_sales_year === null ? (
            <p className="rounded-[14px] bg-sun p-4">
              {t(
                'The company’s other sales are not entered yet, so this may show too little. Enter them below, even if they are 0.',
                'Les autres ventes de l’entreprise ne sont pas encore entrées : ces chiffres peuvent être trop bas. Entrez-les ci-dessous, même si elles sont de 0.',
              )}
            </p>
          ) : (
            old && (
              <p className="rounded-[14px] bg-sun p-4">
                {t(
                  `The other sales were entered on ${formatLongDate(settings.other_sales_on ?? '')}, before this quarter. Check them again below.`,
                  `Les autres ventes ont été entrées le ${formatLongDate(settings.other_sales_on ?? '')}, avant ce trimestre. Vérifiez-les ci-dessous.`,
                )}
              </p>
            )
          )}
        </>
      )}
    </section>
  )
}

export function TaxForm({ settings, catalogue }: { settings: TaxSettings; catalogue: Catalogue }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(settings)
  const [texts, setTexts] = useState({
    rate: settings.income_tax_bps === null ? '' : toText(settings.income_tax_bps, '%'),
    quarter: settings.other_sales_quarter === null ? '' : toText(settings.other_sales_quarter, '$'),
    year: settings.other_sales_year === null ? '' : toText(settings.other_sales_year, '$'),
  })
  const [sure, setSure] = useState(false)
  const bps = texts.rate.trim() ? fromText(texts.rate, '%') : null
  const badRate = !!texts.rate.trim() && (bps === null || bps > 6000)
  const year = texts.year.trim() ? fromText(texts.year, '$') : null
  const quarter = texts.quarter.trim() ? fromText(texts.quarter, '$') : year === null ? null : 0
  const badSales =
    (!!texts.year.trim() && year === null) ||
    (!!texts.quarter.trim() && (quarter === null || year === null)) ||
    (quarter ?? 0) > (year ?? 0)
  const next = starts(form)
  const now = starts(settings)
  const changes = next.gst_hst !== now.gst_hst || next.qst !== now.qst
  const half =
    !!form.gst_hst_number !== !!form.gst_hst_since || !!form.qst_number !== !!form.qst_since

  const save = useMutation({
    mutationFn: () =>
      api.saveTaxSettings({
        ...form,
        income_tax_bps: bps,
        other_sales_quarter: quarter,
        other_sales_year: year,
      }),
    onSuccess: () => {
      setSure(false)
      return Promise.all(
        ['books', 'tax-settings', 'sales', 'catalogue'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      )
    },
  })
  const touch = () => {
    save.reset()
    setSure(false)
  }
  const field = (key: 'gst_hst_number' | 'gst_hst_since' | 'qst_number' | 'qst_since', label: string) => (
    <label className={LABEL}>
      {label}
      <input
        className="input font-normal"
        type={key.endsWith('since') ? 'date' : 'text'}
        maxLength={40}
        value={form[key] ?? ''}
        onChange={(e) => {
          touch()
          setForm({ ...form, [key]: e.target.value || null })
        }}
      />
    </label>
  )
  const amount = (key: keyof typeof texts, label: string, bad: boolean, help: string) => (
    <label className={LABEL}>
      {label}
      <input
        className="input font-normal"
        inputMode="decimal"
        aria-invalid={bad}
        value={texts[key]}
        onChange={(e) => {
          touch()
          setTexts({ ...texts, [key]: e.target.value })
        }}
      />
      <span className="font-normal text-muted">{help}</span>
    </label>
  )
  const rates = [...new Set(catalogue.cities.map((c) => c.province))].map((province) =>
    [
      province === 'QC' ? t('Quebec', 'Québec') : 'Ontario',
      catalogue.taxes
        .filter((x) => x.province === province && (x.code === 'qst' ? next.qst : next.gst_hst))
        .map((x) => `${lang === 'fr' ? x.name_fr : x.name_en} ${formatPercent(x.rate / 1000, lang)}`)
        .join(' + ') || t('no tax', 'aucune taxe'),
    ].join(t(': ', ' : ')),
  )

  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault()
        if (changes && !sure) setSure(true)
        else save.mutate()
      }}
    >
      <h2 className="text-xl font-semibold">{t('Tax settings', 'Réglages des taxes')}</h2>
      <p className="text-muted">
        {t(
          'Customers pay sales tax for visits from the date you enter here, and never before. It takes both the number and the date. From the same day, the tax on your expenses can be claimed back.',
          'Les clients paient les taxes pour les visites à partir de la date entrée ici, et jamais avant. Il faut le numéro et la date. À partir du même jour, les taxes sur vos dépenses peuvent être récupérées.',
        )}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {field('gst_hst_number', t('GST/HST number', 'Numéro de TPS/TVH'))}
        {field('gst_hst_since', t('Registered for GST/HST since', 'Inscrit à la TPS/TVH depuis le'))}
        {field('qst_number', t('QST number', 'Numéro de TVQ'))}
        {field('qst_since', t('Registered for QST since', 'Inscrit à la TVQ depuis le'))}
        {amount(
          'quarter',
          t('Other taxable sales this quarter, before tax', 'Autres ventes taxables ce trimestre, avant taxes'),
          badSales,
          t('Of the company and those it is associated with, without EzeVo.', 'De l’entreprise et de celles qui lui sont associées, sans EzeVo.'),
        )}
        {amount(
          'year',
          t('Other taxable sales, this quarter and the three before it', 'Autres ventes taxables, ce trimestre et les trois précédents'),
          badSales,
          t('This includes the figure for this quarter.', 'Ce montant comprend celui de ce trimestre.'),
        )}
        {amount(
          'rate',
          t('Income tax rate of the company, in percent', 'Taux d’impôt de l’entreprise, en pourcentage'),
          badRate,
          t(
            'It depends on the province where the company is based, not on the customer. Ask your accountant for it.',
            'Il dépend de la province où l’entreprise est établie, et non du client. Demandez-le à votre comptable.',
          ),
        )}
      </div>
      {half && (
        <p className="text-danger">
          {t(
            'A number without a date, or a date without a number: that tax is not charged.',
            'Un numéro sans date, ou une date sans numéro : cette taxe n’est pas facturée.',
          )}
        </p>
      )}
      {sure && (
        <div role="alert" className="flex flex-col gap-2 rounded-[14px] bg-sun p-4">
          <p className="font-semibold">
            {t('This changes what customers pay:', 'Ceci change ce que les clients paient :')}
          </p>
          <ul>
            <li>{startText('gst_hst', next.gst_hst)}</li>
            <li>{startText('qst', next.qst)}</li>
            {rates.map((rate) => (
              <li key={rate}>{rate}</li>
            ))}
          </ul>
          <p>
            {t(
              'Visits already booked keep their price. Only charge a tax for which the company is registered.',
              'Les visites déjà réservées gardent leur prix. Facturez seulement une taxe pour laquelle l’entreprise est inscrite.',
            )}
          </p>
        </div>
      )}
      {save.error && (
        <p role="alert" className="text-danger">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" className="button" disabled={badRate || badSales || save.isPending}>
          {sure ? t('Yes, change it', 'Oui, changer') : t('Save tax settings', 'Enregistrer les réglages')}
        </button>
        <span role="status">{save.isSuccess && t('Saved', 'Enregistré')}</span>
      </div>
    </form>
  )
}
