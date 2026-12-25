import {
  type AdminUser,
  type Catalogue,
  CITY_SITES,
  type NewPromotion,
  type OfferChannel,
  type Promotion,
  type Promotions as Data,
  addDays,
  formatMoney,
  formatPercent,
  settingValue,
  today,
  can,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  offerEmail,
  offerLink,
  offerPost,
  offerSms,
} from '../../../../supabase/functions/_shared/offers'
import { api, errorText } from '../api'
import { formatDay, formatLongDate, lang, nameOf, t } from '../lang'
import { fromText } from '../settings'

const CARD = 'flex flex-col items-start gap-4 rounded-[14px] border border-line bg-white p-5'
const LABEL = 'flex w-full flex-col gap-1 text-sm font-semibold'
const LINK = 'min-h-[44px] font-semibold text-brand underline'
const money = (cents: number) => formatMoney(cents, lang)

const sizeOf = (p: NewPromotion) =>
  p.amount_cents === null ? formatPercent((p.percent_bps ?? 0) / 100, lang) : money(p.amount_cents)

const statusOf = (p: Promotion) =>
  p.stopped_at || p.ends_on < today() ? 'ended' : p.starts_on > today() ? 'planned' : 'running'

const useRefresh = () => {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['promotions'] })
}

function Problem({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  ) : null
}

function Address({ data, canChange }: { data: Data; canChange: boolean }) {
  const refresh = useRefresh()
  const [text, setText] = useState(data.mailing_address ?? '')
  const save = useMutation({ mutationFn: api.saveMailingAddress, onSuccess: refresh })
  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(text)
      }}
    >
      <h2 className="text-xl font-semibold">{t('Before you send offers', 'Avant d’envoyer des offres')}</h2>
      <p className="text-muted">
        {t(
          'The law lets you write only to people who agreed. Customers are asked when they book and on the “Our offers” page. They are asked once your mailing address is saved, because every offer must show it.',
          'La loi permet d’écrire seulement aux personnes qui ont accepté. On le demande aux clients à la réservation et à la page « Nos offres ». On commence à le demander quand votre adresse postale est enregistrée, car chaque offre doit la montrer.',
        )}
      </p>
      <p>
        {t(
          `Agreed so far: ${data.email_people} by email, ${data.sms_people} by text message.`,
          `Ont accepté jusqu’ici : ${data.email_people} par courriel, ${data.sms_people} par texto.`,
        )}{' '}
        {!data.sms_ready &&
          t('No account for text messages is connected yet.', 'Aucun compte de textos n’est encore connecté.')}
      </p>
      <label className={`${LABEL} max-w-xl`}>
        {t('Mailing address customers will see', 'Adresse postale que les clients verront')}
        <input
          className="input font-normal"
          value={text}
          minLength={10}
          maxLength={200}
          required
          disabled={!canChange}
          onChange={(e) => {
            save.reset()
            setText(e.target.value)
          }}
        />
        <span className="font-normal text-muted">
          {t('A post office box is fine.', 'Une case postale convient.')}
        </span>
      </label>
      <Problem error={save.error} />
      {canChange && (
        <button type="submit" className="button" disabled={save.isPending || text.trim() === data.mailing_address}>
          {save.isSuccess ? t('Saved', 'Enregistrée') : t('Save the address', 'Enregistrer l’adresse')}
        </button>
      )}
    </form>
  )
}

function Create({ catalogue, onDone }: { catalogue: Catalogue; onDone: () => void }) {
  const refresh = useRefresh()
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<'%' | '$'>('%')
  const [size, setSize] = useState('')
  const [least, setLeast] = useState('')
  const [cities, setCities] = useState(catalogue.cities.map((c) => c.id))
  const [starts, setStarts] = useState(today())
  const [ends, setEnds] = useState(addDays(today(), 30))
  const [limit, setLimit] = useState('')
  const [first, setFirst] = useState(true)
  const value = fromText(size, kind)
  const min = least.trim() ? fromText(least, '$') : 0
  const promotion: NewPromotion = {
    code: code.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    percent_bps: kind === '%' ? value : null,
    amount_cents: kind === '$' ? value : null,
    min_subtotal_cents: min ?? 0,
    city_ids: cities.length === catalogue.cities.length ? null : cities,
    starts_on: starts,
    ends_on: ends,
    max_uses: limit ? Number(limit) : null,
    first_booking_only: first,
  }
  const valid =
    promotion.code.length >= 3 && !!value && min !== null && cities.length > 0 && !!starts && ends >= starts
  const save = useMutation({
    mutationFn: () => api.createPromotion(promotion),
    onSuccess: async () => {
      await refresh()
      onDone()
    },
  })

  // What it means for everyone, on an ordinary clean.
  const city = catalogue.cities.find((c) => c.id === cities[0])
  const setting = (key: string) => (city ? settingValue(catalogue.settings, key, city.id) : 0)
  const price = Math.max(setting('base_2'), min ?? 0)
  const share = Math.round((price * setting('commission')) / 10_000)
  const off = kind === '%' ? Math.round((price * (value ?? 0)) / 10_000) : (value ?? 0)

  return (
    <form
      className={CARD}
      onChange={() => save.reset()}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-xl font-semibold">{t('New promotion', 'Nouvelle promotion')}</h2>
      <div className="grid w-full gap-4 sm:grid-cols-2">
        <label className={LABEL}>
          {t('Code', 'Code')}
          <input
            className="input font-normal uppercase"
            value={code}
            maxLength={20}
            autoComplete="off"
            onChange={(e) => setCode(e.target.value)}
          />
          <span className="font-normal text-muted">
            {t('3 to 20 letters and digits, without accents.', 'De 3 à 20 lettres et chiffres, sans accents.')}
          </span>
        </label>
        <div className="flex gap-2">
          <label className={LABEL}>
            {t('Discount', 'Rabais')}
            <input
              className="input w-full font-normal"
              inputMode="decimal"
              value={size}
              onChange={(e) => setSize(e.target.value)}
            />
          </label>
          <label className={LABEL}>
            {t('In', 'En')}
            <select className="input font-normal" value={kind} onChange={(e) => setKind(e.target.value as '%' | '$')}>
              <option value="%">{t('Percent', 'Pourcentage')}</option>
              <option value="$">{t('Dollars', 'Dollars')}</option>
            </select>
          </label>
        </div>
        <label className={LABEL}>
          {t('First day', 'Premier jour')}
          <input className="input font-normal" type="date" required value={starts} onChange={(e) => setStarts(e.target.value)} />
        </label>
        <label className={LABEL}>
          {t('Last day, included', 'Dernier jour, inclus')}
          <input className="input font-normal" type="date" required min={starts} value={ends} onChange={(e) => setEnds(e.target.value)} />
        </label>
        <label className={LABEL}>
          {t('Smallest price before tax, if any', 'Prix minimum avant taxes, s’il y en a un')}
          <input className="input font-normal" inputMode="decimal" value={least} onChange={(e) => setLeast(e.target.value)} />
        </label>
        <label className={LABEL}>
          {t('Most bookings in total, if limited', 'Nombre maximum de réservations, s’il y en a un')}
          <input className="input font-normal" type="number" min={1} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="text-sm font-semibold">{t('Cities', 'Villes')}</legend>
        {catalogue.cities.map((c) => (
          <label key={c.id} className="flex min-h-[44px] items-center gap-2">
            <input
              type="checkbox"
              checked={cities.includes(c.id)}
              onChange={(e) =>
                setCities(catalogue.cities.map((x) => x.id).filter((id) => (id === c.id ? e.target.checked : cities.includes(id))))
              }
            />
            {nameOf(c)}
          </label>
        ))}
      </fieldset>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} />
        {t('Only for a customer’s first booking', 'Seulement pour la première réservation d’un client')}
      </label>
      <p className="text-muted">
        {t(
          'Each customer can use a code once. The discount comes out of EzeVo’s share, and the cleaner is paid in full.',
          'Chaque client peut utiliser un code une fois. Le rabais vient de la part d’EzeVo, et le préposé est payé en entier.',
        )}
      </p>
      {city && !!value && (
        <p aria-live="polite" className="rounded-[10px] bg-brand-soft px-4 py-3">
          {t(
            `Example in ${city.name_en}, before tax: on a ${money(price)} clean the customer pays ${money(price - off)}, the cleaner gets ${money(price - share)} and EzeVo keeps ${money(share - off)}.`,
            `Exemple à ${city.name_fr}, avant taxes : pour un ménage de ${money(price)}, le client paie ${money(price - off)}, le préposé reçoit ${money(price - share)} et EzeVo garde ${money(share - off)}.`,
          )}
        </p>
      )}
      <Problem error={save.error} />
      <div className="flex gap-3">
        <button type="submit" className="button" disabled={!valid || save.isPending}>
          {t('Create the promotion', 'Créer la promotion')}
        </button>
        <button type="button" className="button-plain" onClick={onDone}>
          {t('Cancel', 'Annuler')}
        </button>
      </div>
    </form>
  )
}

function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className={LINK}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {copied ? t('Copied', 'Copié') : label}
    </button>
  )
}

/** Links and words to paste on social media, one for each city website. */
function Share({ promotion, catalogue }: { promotion: Promotion; catalogue: Catalogue }) {
  const cities = promotion.city_ids ?? catalogue.cities.map((c) => c.id)
  return (
    <div className="flex w-full flex-col gap-4">
      <p className="text-muted">
        {t(
          'Paste one of these in a post. The link opens the website with the code already filled in.',
          'Collez un de ces textes dans une publication. Le lien ouvre le site avec le code déjà inscrit.',
        )}
      </p>
      {CITY_SITES.filter((site) => site.cities.some((id) => cities.includes(id))).map((site) => {
        const city = site.cities[0] ?? 'toronto'
        const names = catalogue.cities.filter((c) => site.cities.includes(c.id)).map(nameOf)
        return (
          <section key={site.name} className="flex flex-col items-start gap-2">
            <h3 className="font-semibold">{names.join(', ')}</h3>
            <p className="break-all">{offerLink(city, promotion.code)}</p>
            <Copy text={offerLink(city, promotion.code)} label={t('Copy the link', 'Copier le lien')} />
            <div className="grid w-full gap-3 md:grid-cols-2">
              {(['en', 'fr'] as const).map((l) => (
                <div key={l} className="rounded-[10px] bg-ground p-4">
                  <p lang={l} className="whitespace-pre-line break-words">
                    {offerPost(promotion, l, city)}
                  </p>
                  <Copy
                    text={offerPost(promotion, l, city)}
                    label={l === 'en' ? t('Copy the English post', 'Copier le texte anglais') : t('Copy the French post', 'Copier le texte français')}
                  />
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function Send({ promotion, channel, data }: { promotion: Promotion; channel: OfferChannel; data: Data }) {
  const refresh = useRefresh()
  const [note, setNote] = useState({ en: '', fr: '' })
  const [shown, setShown] = useState(lang)
  const [asking, setAsking] = useState(false)
  const send = useMutation({
    mutationFn: (test: boolean) => api.sendPromotion(promotion.id, channel, note, test),
    onSuccess: refresh,
    onSettled: () => setAsking(false),
  })
  const people = channel === 'email' ? promotion.email_audience : promotion.sms_audience
  const city_id = promotion.city_ids?.[0] ?? 'toronto'
  const preview = {
    language: shown,
    token: null,
    city_id,
    note: note[shown].trim() || null,
    mailing_address: data.mailing_address ?? t('(your mailing address)', '(votre adresse postale)'),
    promotion,
  }
  return (
    <div className="flex w-full flex-col items-start gap-4">
      <div className="grid w-full gap-4 md:grid-cols-2">
        {(['en', 'fr'] as const).map((l) => (
          <label key={l} className={LABEL}>
            {l === 'en' ? t('Your words in English, if you like', 'Vos mots en anglais, si vous voulez') : t('Your words in French, if you like', 'Vos mots en français, si vous voulez')}
            <textarea
              className="input min-h-[88px] py-2 font-normal"
              lang={l}
              maxLength={300}
              value={note[l]}
              onChange={(e) => setNote({ ...note, [l]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="flex gap-3">
        {(['en', 'fr'] as const).map((l) => (
          <button key={l} type="button" aria-pressed={shown === l} className={`button-plain ${shown === l ? '!border-brand !bg-brand-soft' : ''}`} onClick={() => setShown(l)}>
            {l === 'en' ? t('Show in English', 'Voir en anglais') : t('Show in French', 'Voir en français')}
          </button>
        ))}
      </div>
      {channel === 'email' ? (
        <iframe
          title={t('Preview of the email', 'Aperçu du courriel')}
          sandbox=""
          srcDoc={offerEmail(preview).html}
          className="h-[520px] w-full max-w-xl rounded-[14px] border border-line"
        />
      ) : (
        <p className="w-full max-w-xl break-words rounded-[14px] bg-ground p-4">{offerSms(preview)}</p>
      )}
      {channel === 'sms' && (
        <p className="text-muted">
          {t(
            'Each text is billed by the text-message company, and a long one counts as several. Texts go out between 9 AM and 8 PM.',
            'La compagnie de textos facture chaque envoi, et un long texto compte pour plusieurs. Les textos partent entre 9 h et 20 h.',
          )}
        </p>
      )}
      <Problem error={send.error} />
      {send.isSuccess && (
        <p role="status" className="font-semibold">
          {send.variables
            ? t('The test is on its way to you.', 'L’essai est en route vers vous.')
            : t(`On its way. Messages: ${send.data}.`, `En route. Messages : ${send.data}.`)}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="button-plain" disabled={send.isPending} onClick={() => send.mutate(true)}>
          {t('Send a test to me', 'M’envoyer un essai')}
        </button>
        {asking ? (
          <button type="button" className="button" disabled={send.isPending} onClick={() => send.mutate(false)}>
            {t(`Yes, send it now to ${people}`, `Oui, envoyer maintenant à ${people}`)}
          </button>
        ) : (
          <button type="button" className="button" disabled={send.isPending || people === 0 || (send.isSuccess && !send.variables)} onClick={() => setAsking(true)}>
            {t(`Send to those who agreed (${people})`, `Envoyer à ceux qui ont accepté (${people})`)}
          </button>
        )}
      </div>
      {asking && (
        <p className="text-muted">
          {t('This cannot be undone, and can be done once for each promotion.', 'Cet envoi est définitif et se fait une seule fois par promotion.')}
        </p>
      )}
    </div>
  )
}

function Item(props: { promotion: Promotion; catalogue: Catalogue; data: Data; admin: AdminUser }) {
  const { promotion: p, catalogue, data, admin } = props
  const refresh = useRefresh()
  const [open, setOpen] = useState<'share' | OfferChannel | null>(null)
  const [ending, setEnding] = useState(false)
  const stop = useMutation({ mutationFn: api.stopPromotion, onSuccess: refresh })
  const status = statusOf(p)
  const canChange = can(admin, 'promotions', 'change')
  const names = catalogue.cities.filter((c) => p.city_ids?.includes(c.id)).map(nameOf)
  const sent = (channel: OfferChannel) => p.sends.find((s) => s.channel === channel)
  const tab = (id: 'share' | OfferChannel, label: string) => (
    <button type="button" className="button-plain" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
      {label}
    </button>
  )
  return (
    <section className={CARD} aria-label={p.code}>
      <div>
        <h2 className="text-xl font-semibold">
          {p.code}
          {t(': ', ' : ')}
          {t(`${sizeOf(p)} off`, `${sizeOf(p)} de rabais`)}
        </h2>
        <p className={status === 'running' ? 'font-semibold text-brand' : 'text-muted'}>
          {status === 'running'
            ? t(`Running until ${formatLongDate(p.ends_on)}`, `En cours jusqu’au ${formatLongDate(p.ends_on)}`)
            : status === 'planned'
              ? t(`Starts ${formatLongDate(p.starts_on)}`, `Commence le ${formatLongDate(p.starts_on)}`)
              : t('Ended', 'Terminée')}
        </p>
        <p className="text-muted">
          {[
            names.join(', ') || t('All cities', 'Toutes les villes'),
            p.first_booking_only && t('first booking only', 'première réservation seulement'),
            p.min_subtotal_cents > 0 && t(`from ${money(p.min_subtotal_cents)}`, `à partir de ${money(p.min_subtotal_cents)}`),
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      </div>
      <p>
        {p.max_uses === null
          ? t(`Bookings with it: ${p.uses}`, `Réservations avec ce code : ${p.uses}`)
          : t(`Bookings with it: ${p.uses} of ${p.max_uses}`, `Réservations avec ce code : ${p.uses} sur ${p.max_uses}`)}
        {t(`. Discounts given: ${money(p.given_cents)}.`, `. Rabais accordés : ${money(p.given_cents)}.`)}
        {p.sends.map((s) => (
          <span key={s.channel} className="block text-muted">
            {s.channel === 'email' ? t('Emails', 'Courriels') : t('Texts', 'Textos')}
            {t(
              `, ${formatDay(s.created_at)}: ${s.sent} of ${s.people} sent`,
              `, ${formatDay(s.created_at)} : ${s.sent} sur ${s.people} envoyés`,
            )}
            {s.failed > 0 && t(`, ${s.failed} not delivered`, `, ${s.failed} non livrés`)}
          </span>
        ))}
      </p>
      {status !== 'ended' && (
        <div className="flex flex-wrap gap-3">
          {tab('share', t('Share on social media', 'Publier sur les réseaux sociaux'))}
          {canChange && status === 'running' && !sent('email') && tab('email', t('Send by email', 'Envoyer par courriel'))}
          {canChange && status === 'running' && !sent('sms') && data.sms_ready && tab('sms', t('Send by text message', 'Envoyer par texto'))}
          {canChange && (
            <button
              type="button"
              className="min-h-[44px] px-2 font-semibold text-danger underline"
              disabled={stop.isPending}
              onClick={() => (ending ? stop.mutate(p.id) : setEnding(true))}
            >
              {ending ? t('Yes, end it now', 'Oui, la terminer maintenant') : t('End it early', 'La terminer plus tôt')}
            </button>
          )}
        </div>
      )}
      <Problem error={stop.error} />
      {status !== 'ended' && open === 'share' && <Share promotion={p} catalogue={catalogue} />}
      {status === 'running' && open && open !== 'share' && (
        <Send key={open} promotion={p} channel={open} data={data} />
      )}
    </section>
  )
}

export function Promotions({ catalogue, admin }: { catalogue: Catalogue; admin: AdminUser }) {
  const [creating, setCreating] = useState(false)
  const promotions = useQuery({
    queryKey: ['promotions'],
    queryFn: api.getPromotions,
    refetchInterval: 15_000,
  })
  const data = promotions.data
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Promotions', 'Promotions')}</h1>
        <p className="mt-1 text-muted">
          {t(
            'Codes that lower the price for a limited time. Share them on social media, or send them to customers who agreed to receive offers.',
            'Des codes qui baissent le prix pour un temps limité. Publiez-les sur les réseaux sociaux, ou envoyez-les aux clients qui ont accepté de recevoir des offres.',
          )}
        </p>
      </header>
      <Problem error={promotions.error} />
      {creating ? (
        <Create catalogue={catalogue} onDone={() => setCreating(false)} />
      ) : (
        can(admin, 'promotions', 'change') && (
          <button type="button" className="button self-start" onClick={() => setCreating(true)}>
            {t('New promotion', 'Nouvelle promotion')}
          </button>
        )
      )}
      {data?.promotions.length === 0 && (
        <p className="text-muted">{t('There are no promotions yet.', 'Il n’y a pas encore de promotion.')}</p>
      )}
      {data?.promotions.map((p) => (
        <Item key={p.id} promotion={p} catalogue={catalogue} data={data} admin={admin} />
      ))}
      {data && <Address data={data} canChange={can(admin, 'promotions', 'change')} />}
    </div>
  )
}
