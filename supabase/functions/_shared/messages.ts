// The words of every email and phone notification, in English and French.

export const APP_NAME = 'EzeVo'

type Lang = 'en' | 'fr'
type Pair = [en: string, fr: string]

export interface Message {
  id: string
  kind: string
  app: 'customer' | 'cleaner' | 'admin'
  created_at: string
  email: string
  language: Lang
  push_tokens: string[]
  data: {
    note?: string | null
    document?: string
    answer?: string
    date?: string
    extra_cents?: number
    reason?: string
    from?: string
    refund_cents?: number
    tip_cents?: number
    payout_cents?: number
    same_cleaner_first?: boolean
    minutes?: number
    // A cleaner's monthly statement
    month?: string
    test?: boolean
    legal_name?: string | null
    hst_number?: string | null
    lines?: {
      day: string
      kind: 'visit' | 'late_fee' | 'refund' | 'tip'
      reference: string
      price: number
      fee: number
      pay: number
      tax: number
    }[]
    year_price?: number
    year_pay?: number
    payouts?: { day: string; cents: number }[]
    // The $30,000 limit
    sales_cents?: number
    passed?: boolean
    // The next repeat visit, while it waits for a yes
    visit_date?: string
    window_start?: number
    total_cents?: number
  }
  booking: MessageBooking | null
}

export interface MessageBooking {
  id: string
  reference: string
  visit_date: string
  window_start: number
  /** Today, for a fee. */
  express?: boolean
  /** Express with no window: as soon as possible. */
  asap?: boolean
  clean_type: 'standard' | 'deep' | 'move'
  bedrooms: number
  bathrooms: number
  frequency: string
  cleaner_name: string | null
  cancellation_fee_cents: number | null
  // For customers
  contact_name?: string
  street?: string
  unit?: string | null
  quote?: {
    lines: { code: string; cents: number }[]
    taxes: { code: string; cents: number }[]
    total: number
  }
  taxes?: { code: string; name_en: string; name_fr: string; rate: number }[]
  /** Ours, for the customer's receipt. */
  tax_numbers?: { gst_hst: string | null; qst: string | null } | null
  late_cancel_fee_cents?: number
  free_cancel_hours?: number
  // For cleaners
  pay_cents?: number
  area_en?: string
  area_fr?: string
  late_cancel_cleaner_share_cents?: number
}

export interface Written {
  title: string
  /** The first line is also the phone notification. */
  lines: string[]
  /** Rows of a small table, in emails only. A bold row ends a list of prices. */
  rows: { label: string; value: string; bold?: boolean }[]
  /** Emailed even when the person has notifications on. */
  alwaysEmail: boolean
  /** Not worth a phone notification. */
  emailOnly?: boolean
}

const locale = (lang: Lang) => (lang === 'fr' ? 'fr-CA' : 'en-CA')
export const money = (cents: number, lang: Lang) =>
  new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency: 'CAD',
    currencyDisplay: 'narrowSymbol',
  }).format(cents / 100)
const day = (date: string, lang: Lang) =>
  new Intl.DateTimeFormat(locale(lang), {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
function hours(start: number, lang: Lang) {
  const end = (start + 2) % 24
  if (lang === 'fr') return `de ${start} h à ${end} h`
  const hour = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`
  return `${hour(start)} to ${hour(end)}`
}

const LINES: Record<string, Pair> = {
  base: ['Standard clean', 'Ménage régulier'],
  type_deep: ['Deep clean', 'Grand ménage'],
  type_move: ['Move-out clean', 'Ménage de départ'],
  extra_bathroom: ['Extra bathroom', 'Salle de bain de plus'],
  extra_oven: ['Inside oven', 'Intérieur du four'],
  extra_fridge: ['Inside fridge', 'Intérieur du frigo'],
  extra_cabinets: ['Inside cabinets', 'Intérieur des armoires'],
  extra_windows: ['Interior windows', 'Fenêtres (intérieur)'],
  express: ['Express fee', 'Frais Express'],
  after_hours: ['After hours', 'Soir et nuit'],
  adjustment: ['Added at your home, approved by you', 'Ajout sur place, approuvé par vous'],
  repeat_discount: ['Repeat visit discount', 'Rabais de visite régulière'],
  promotion: ['Promotion', 'Promotion'],
}
const DOCUMENTS: Record<string, Pair> = {
  id: ['photo ID', 'pièce d’identité'],
  selfie: ['selfie', 'égoportrait'],
  record_check: ['criminal record check', 'vérification du casier judiciaire'],
  insurance: ['insurance certificate', 'certificat d’assurance'],
  profile_photo: ['profile photo', 'photo de profil'],
}

export function write(message: Message): Written {
  const { language: lang, data, booking: b } = message
  const say = (en: string, fr: string) => (lang === 'fr' ? fr : en)
  const pick = (pair: Pair | undefined) => (pair ? pair[lang === 'fr' ? 1 : 0] : '')
  const cash = (cents: number | null | undefined) => money(cents ?? 0, lang)
  const arrival = b?.asap
    ? say('as soon as possible', 'dès que possible')
    : hours(b?.window_start ?? 0, lang)
  const when = b ? `${day(b.visit_date, lang)}, ${arrival}` : ''
  const name = b?.cleaner_name ?? say('Your cleaner', 'La personne qui fait votre ménage')
  const note = data.note ? [`“${data.note}”`] : []

  const visit = () => {
    if (!b) return []
    const address = [b.unit, b.street].filter(Boolean).join(' - ')
    return [
      { label: say('Booking', 'Réservation'), value: b.reference },
      { label: say('Arrival', 'Arrivée'), value: when },
      ...(address ? [{ label: say('Address', 'Adresse'), value: address }] : []),
      ...(message.app === 'cleaner'
        ? [
            { label: say('Area', 'Secteur'), value: say(b.area_en ?? '', b.area_fr ?? '') },
            { label: say('You receive', 'Vous recevez'), value: cash(b.pay_cents), bold: true },
          ]
        : []),
    ]
  }
  const price = () => [
    ...(b?.quote?.lines ?? []).map((l) => ({ label: pick(LINES[l.code]), value: cash(l.cents) })),
    ...(b?.quote?.taxes ?? []).map((x) => {
      const tax = b?.taxes?.find((y) => y.code === x.code)
      return { label: tax ? say(tax.name_en, tax.name_fr) : x.code, value: cash(x.cents) }
    }),
    { label: 'Total', value: cash(b?.quote?.total), bold: true },
    ...(b?.quote?.taxes ?? []).flatMap(({ code }) => {
      const number = code === 'qst' ? b?.tax_numbers?.qst : b?.tax_numbers?.gst_hst
      const label = code === 'qst' ? say('QST number', 'Numéro de TVQ') : say('GST/HST number', 'Numéro de TPS/TVH')
      return number ? [{ label, value: number }] : []
    }),
  ]
  const plannedRule = say(
    `Cancel free until ${b?.free_cancel_hours} hours before, or within 5 minutes of booking. After that it costs ${cash(b?.late_cancel_fee_cents)}.`,
    `Annulation gratuite jusqu’à ${b?.free_cancel_hours} heures avant, ou dans les 5 minutes suivant la réservation. Ensuite, elle coûte ${cash(b?.late_cancel_fee_cents)}.`,
  )
  const expressRule = say(
    `Cancel free until a cleaner accepts. After that it costs ${cash(b?.late_cancel_fee_cents)}.`,
    `Annulation gratuite jusqu’à ce que quelqu’un accepte. Ensuite, elle coûte ${cash(b?.late_cancel_fee_cents)}.`,
  )
  const cancelRule = b?.express ? expressRule : plannedRule
  const fee = b?.cancellation_fee_cents
    ? say(
        `The late-cancellation fee is ${cash(b.cancellation_fee_cents)}.`,
        `Les frais d’annulation tardive sont de ${cash(b.cancellation_fee_cents)}.`,
      )
    : say('You pay nothing.', 'Vous ne payez rien.')

  const searching = b?.express
    ? say(
        'We are asking all cleaners near you who take Express jobs, at once. The first to accept comes to you. If nobody can come, you pay nothing.',
        'Nous demandons en même temps à toutes les personnes près de chez vous qui acceptent Express. La première qui accepte vient chez vous. Si personne ne peut venir, vous ne payez rien.',
      )
    : data.same_cleaner_first
      ? say(
          'We are asking the same cleaner first, for up to 12 hours. If they cannot come, we ask others. If nobody can, you pay nothing.',
          'Nous demandons d’abord à la même personne, pendant 12 heures au plus. Si elle n’est pas libre, nous demandons à d’autres. Si personne ne peut venir, vous ne payez rien.',
        )
      : say(
          'We received your request. We will tell you within 2 hours if someone accepts. If nobody can come, you pay nothing.',
          'Nous avons reçu votre demande. Nous vous dirons dans les 2 heures si quelqu’un accepte. Si personne ne peut venir, vous ne payez rien.',
        )

  const email = (title: string, lines: string[], rows: Written['rows'] = []): Written => ({
    title,
    lines,
    rows,
    alwaysEmail: true,
  })
  const quick = (title: string, ...lines: string[]): Written => ({
    title,
    lines,
    rows: [],
    alwaysEmail: false,
  })

  if (message.kind === 'chat_message') {
    return quick(
      say(`New message from ${data.from}`, `Nouveau message de ${data.from}`),
      say('Open the app to read it and answer.', 'Ouvrez l’application pour le lire et répondre.'),
    )
  }

  switch (`${message.app}:${message.kind}`) {
    case 'customer:requested':
      return {
        ...email(
          say('We are looking for your cleaner', 'Nous cherchons quelqu’un pour votre ménage'),
          [
            searching,
            cancelRule,
          ],
          [...visit(), ...price()],
        ),
        emailOnly: true,
      }
    case 'customer:moved':
      return {
        ...email(
          say('Your visit is moved', 'Votre visite est déplacée'),
          [say(`New time: ${when}.`, `Nouveau moment : ${when}.`), searching],
          visit(),
        ),
        emailOnly: true,
      }
    case 'customer:repeat_booked':
      return email(
        say('Your next clean is planned', 'Votre prochain ménage est prévu'),
        [
          say(
            'We are asking your cleaner first. If they cannot come, we ask others.',
            'Nous demandons d’abord à la même personne. Si elle n’est pas libre, nous demandons à d’autres.',
          ),
          cancelRule,
          say(
            'You can stop the repeat visits in the app at any time.',
            'Vous pouvez arrêter les visites régulières dans l’application en tout temps.',
          ),
        ],
        [...visit(), ...price()],
      )
    case 'customer:repeat_asked': {
      const next = `${day(data.visit_date ?? '', lang)}, ${hours(data.window_start ?? 0, lang)}`
      return quick(
        say('Shall we book your next clean?', 'Réservons-nous votre prochain ménage?'),
        say(
          `${next}, for ${cash(data.total_cents)} in total. Open the app to say yes.`,
          `${next}, pour ${cash(data.total_cents)} en tout. Ouvrez l’application pour dire oui.`,
        ),
        say('Nothing is booked until you do.', 'Rien n’est réservé d’ici là.'),
      )
    }
    case 'customer:accepted':
      return email(
        say(`${name} accepted your clean`, `${name} fera votre ménage`),
        [
          say(`Arriving ${when}.`, `Arrivée : ${when}.`),
          say(
            'Open the app to see their photo and what we checked.',
            'Ouvrez l’application pour voir sa photo et ce que nous avons vérifié.',
          ),
          cancelRule,
        ],
        [
          ...(b?.contact_name ? [{ label: say('Client', 'Client ou cliente'), value: b.contact_name }] : []),
          ...(b?.cleaner_name ? [{ label: say('Cleaning by', 'Ménage fait par'), value: b.cleaner_name }] : []),
          ...visit(),
          ...price(),
        ],
      )
    case 'customer:no_match':
      return email(say('Nobody could take this time', 'Personne n’était libre à ce moment'), [
        say(
          'You pay nothing. Open the app to try another time.',
          'Vous ne payez rien. Ouvrez l’application pour essayer un autre moment.',
        ),
      ], visit())
    case 'customer:cleaner_cancelled':
      return email(
        say('We are finding you another cleaner', 'Nous vous cherchons quelqu’un d’autre'),
        [
          say(
            'Your cleaner can no longer come. We are asking others now, and you pay nothing if nobody can.',
            'La personne prévue ne peut plus venir. Nous demandons à d’autres, et vous ne payez rien si personne n’est libre.',
          ),
        ],
        visit(),
      )
    case 'customer:reminder':
      return email(say('Your clean is tomorrow', 'Votre ménage est demain'), [
        say(`${name} arrives ${when}.`, `Arrivée de ${name} : ${when}.`),
      ], visit())
    case 'customer:on_the_way':
      return quick(
        say(`${name} is on the way`, `${name} est en route`),
        say('Open the app to follow the visit.', 'Ouvrez l’application pour suivre la visite.'),
      )
    case 'customer:running_late':
      return quick(
        say(`${name} is running late`, `${name} aura du retard`),
        say(`About ${data.minutes} minutes later than planned.`, `Environ ${data.minutes} minutes de plus que prévu.`),
      )
    case 'customer:arrived':
      return quick(
        say(`${name} has arrived`, `${name} est sur place`),
        say('They will check the home, then start.', 'Le ménage commence après une courte vérification du logement.'),
      )
    case 'customer:in_progress':
      return quick(
        say('Your clean has started', 'Votre ménage est commencé'),
        say('See each task as it is done in the app.', 'Suivez chaque tâche dans l’application.'),
      )
    case 'customer:price_requested':
      return email(say('Your cleaner asks for a new price', 'On vous propose un nouveau prix'), [
        say(
          `They ask to add ${cash(data.extra_cents)} before tax. Work starts only after you answer in the app.`,
          `On vous demande d’ajouter ${cash(data.extra_cents)} avant taxes. Le ménage commence seulement après votre réponse dans l’application.`,
        ),
        ...(data.reason ? [`“${data.reason}”`] : []),
      ])
    case 'customer:finished':
      return email(
        say('Your clean is finished', 'Votre ménage est terminé'),
        [
          say(
            'Tell us in the app within 24 hours if something was missed. You can report damage for 7 days.',
            'Dites-nous dans l’application, dans les 24 heures, si quelque chose a été oublié. Vous avez 7 jours pour signaler un bris.',
          ),
        ],
        [...visit(), ...price()],
      )
    case 'customer:cancelled':
      return email(say('Your booking is cancelled', 'Votre réservation est annulée'), [fee], visit())
    case 'customer:payment_failed':
      return email(
        say('Your booking is cancelled', 'Votre réservation est annulée'),
        [
          say(
            'Your card did not work, so the visit could not go ahead. You pay nothing.',
            'Votre carte n’a pas fonctionné et la visite ne pouvait pas avoir lieu. Vous ne payez rien.',
          ),
        ],
        visit(),
      )
    case 'customer:card_declined':
      return email(
        say('Your card was refused', 'Votre carte a été refusée'),
        [
          say(
            'Open your booking in the app and add another card, so the payment can go through.',
            'Ouvrez votre réservation dans l’application et ajoutez une autre carte pour que le paiement passe.',
          ),
        ],
        visit(),
      )
    case 'customer:refunded':
      return email(
        say(`We refunded ${cash(data.refund_cents)}`, `Remboursement de ${cash(data.refund_cents)}`),
        [
          say(
            'It goes back to the card you paid with, usually within 10 business days.',
            'Le montant retourne sur la carte utilisée, habituellement dans les 10 jours ouvrables.',
          ),
        ],
        visit(),
      )
    case 'customer:no_access':
      return email(
        say('Your cleaner could not get in', 'Personne n’a pu entrer chez vous'),
        [
          say(
            'They waited 20 minutes and could not reach you, so the visit is closed.',
            'La personne a attendu 20 minutes sans pouvoir vous joindre, et la visite est fermée.',
          ),
          fee,
        ],
        visit(),
      )
    case 'customer:cleaner_left':
      return email(
        say('Your cleaner had to leave', 'La personne a dû partir'),
        [
          say(
            'A person on our team is looking into it and will contact you.',
            'Un membre de notre équipe s’en occupe et vous contactera.',
          ),
        ],
        visit(),
      )
    case 'customer:problem_received':
      return {
        ...email(say('We received your report', 'Nous avons reçu votre signalement'), [
          say(
            'A person will answer within 2 business days.',
            'Une personne vous répondra d’ici 2 jours ouvrables.',
          ),
        ], visit()),
        emailOnly: true,
      }
    case 'customer:problem_answered':
      return email(say('Our answer to your report', 'Notre réponse à votre signalement'), [
        data.answer ?? '',
      ], visit())

    case 'cleaner:welcome':
      return {
        ...email(say(`Welcome to ${APP_NAME} Pro`, `Bienvenue chez ${APP_NAME} Pro`), [
          say(
            'There are 6 steps before your first job: your details and two references, ID and selfie, criminal record check, insurance, profile photo, and your areas and hours.',
            'Il y a 6 étapes avant votre premier ménage : vos coordonnées et deux références, pièce d’identité et égoportrait, vérification du casier judiciaire, assurance, photo de profil, puis vos secteurs et vos heures.',
          ),
          say(
            'You can stop and come back at any time. A person looks at every application.',
            'Vous pouvez arrêter et revenir quand vous voulez. Une personne étudie chaque demande.',
          ),
          say(
            'We never ask for your password, your social insurance number or a payment to join.',
            'Nous ne demandons jamais de mot de passe, de numéro d’assurance sociale ni de paiement pour vous inscrire.',
          ),
        ]),
        emailOnly: true,
      }
    case 'cleaner:submitted':
      return {
        ...email(say('We received your application', 'Nous avons reçu votre demande'), [
          say(
            'A person will check your documents, call your references and arrange a short video call.',
            'Une personne vérifiera vos documents, appellera vos références et organisera un court appel vidéo.',
          ),
        ]),
        emailOnly: true,
      }
    case 'cleaner:approved':
      return email(say('You are approved', 'Votre demande est approuvée'), [
        say(
          'Job offers that match your areas and hours now show in the app.',
          'Les offres qui correspondent à vos secteurs et à vos heures s’affichent maintenant dans l’application.',
        ),
      ])
    case 'cleaner:sent_back':
      return email(say('Your application needs a change', 'Votre demande a besoin d’une correction'), [
        say('Open the app to change it and send it again.', 'Ouvrez l’application pour la corriger et la renvoyer.'),
        ...note,
      ])
    case 'cleaner:rejected':
      return email(
        say('We cannot approve your application', 'Nous ne pouvons pas approuver votre demande'),
        [
          say(
            'A person made this decision. Answer this email if you think something is wrong.',
            'Une personne a pris cette décision. Répondez à ce courriel si vous croyez qu’il y a une erreur.',
          ),
          ...note,
        ],
      )
    case 'cleaner:paused':
      return email(say('Your account is paused', 'Votre compte est en pause'), [
        say(
          'You will not get new offers for now, and your accepted jobs go to other cleaners.',
          'Vous ne recevrez pas de nouvelles offres pour le moment, et vos ménages acceptés sont confiés à d’autres.',
        ),
        ...note,
      ])
    case 'cleaner:document_rejected': {
      const document = pick(DOCUMENTS[data.document ?? ''])
      return email(
        say(`Please replace your ${document}`, `À remplacer : ${document}`),
        [
          say('Open the app to add a new one.', 'Ouvrez l’application pour en ajouter un nouveau.'),
          ...note,
        ],
      )
    }
    case 'cleaner:insurance_ending': {
      const date = data.date ? day(data.date, lang) : ''
      return email(say('Your insurance ends soon', 'Votre assurance se termine bientôt'), [
        say(
          `It ends on ${date}. Add the new certificate in the app to keep getting jobs after that.`,
          `Elle se termine le ${date}. Ajoutez le nouveau certificat dans l’application pour continuer à recevoir des ménages.`,
        ),
      ])
    }
    case 'cleaner:new_offer':
      return quick(
        b?.express
          ? say(`Express job: ${cash(b.pay_cents)}`, `Ménage Express : ${cash(b.pay_cents)}`)
          : say(`New job offer: ${cash(b?.pay_cents)}`, `Nouvelle offre : ${cash(b?.pay_cents)}`),
        `${say(b?.area_en ?? '', b?.area_fr ?? '')}, ${when}.${b?.express ? say(' The first to accept gets it.', ' La première personne qui accepte l’obtient.') : ''}`,
      )
    case 'cleaner:job_reminder':
      return quick(say('You have a job tomorrow', 'Vous avez un ménage demain'), `${when}.`)
    case 'cleaner:job_cancelled':
      return email(
        say('The customer cancelled this job', 'Ce ménage est annulé'),
        [
          b?.cancellation_fee_cents
            ? say(
                `Your part of the late-cancellation fee is ${cash(b.late_cancel_cleaner_share_cents)}.`,
                `Votre part des frais d’annulation tardive est de ${cash(b.late_cancel_cleaner_share_cents)}.`,
              )
            : say('This time is free again.', 'Cette plage est de nouveau libre.'),
        ],
        visit(),
      )
    case 'cleaner:job_moved': {
      const old = data.date ? day(data.date, lang) : ''
      return email(
        say('The customer moved this job', 'Ce ménage est déplacé'),
        [
          say(
            `Your job on ${old} is off your schedule. The new time is ${when}.`,
            `Votre ménage du ${old} n’est plus à votre horaire. Le nouveau moment : ${when}.`,
          ),
          say(
            'If it matches your hours, we ask you first. Look in your job offers.',
            'S’il convient à vos heures, nous vous demandons en premier. Regardez vos offres.',
          ),
        ],
        visit(),
      )
    }
    case 'cleaner:job_payment_failed':
      return email(
        say('This job is cancelled', 'Ce ménage est annulé'),
        [
          say(
            'The customer’s card did not work. Please do not go. This time is free again.',
            'Le paiement n’a pas fonctionné. Ne vous déplacez pas. Cette plage est de nouveau libre.',
          ),
        ],
        visit(),
      )
    case 'cleaner:payouts_held':
      return email(say('Your payouts are paused', 'Vos versements sont suspendus'), [
        say(
          'A customer reported a problem with a visit. Your payouts wait until we settle it, usually within 2 business days. You can keep taking jobs.',
          'Un problème a été signalé après une visite. Vos versements attendent que nous le réglions, habituellement d’ici 2 jours ouvrables. Vous pouvez continuer à accepter des ménages.',
        ),
      ])
    case 'cleaner:payouts_resumed':
      return email(say('Your payouts are back on', 'Vos versements reprennent'), [
        say(
          'The reported problem is settled. What is ready goes to your bank account as usual.',
          'Le problème signalé est réglé. L’argent disponible arrive dans votre compte comme d’habitude.',
        ),
      ])
    case 'cleaner:statement': {
      const lines = data.lines ?? []
      const month = new Intl.DateTimeFormat(locale(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(`${data.month}T12:00:00Z`))
      const sum = (key: 'price' | 'fee' | 'pay' | 'tax', of = lines) =>
        of.reduce((total, l) => total + l[key], 0)
      // Only a tip, or a tip given back, has no price.
      const tips = lines.filter((l) => !l.price && !l.fee)
      const kinds: Record<string, Pair> = {
        visit: ['Clean', 'Ménage'],
        late_fee: ['Late cancellation', 'Annulation tardive'],
        refund: ['Refund', 'Remboursement'],
        tip: ['Tip', 'Pourboire'],
      }
      const short = (date: string) =>
        new Intl.DateTimeFormat(locale(lang), { month: 'short', day: 'numeric', timeZone: 'UTC' })
          .format(new Date(`${date}T12:00:00Z`))
      const tax = sum('tax')
      const payouts = data.payouts ?? []
      return {
        ...email(
          say(`Your statement for ${month}`, `Votre relevé : ${month}`),
          [
            ...(data.test
              ? [say('These are test payments, not real income.', 'Ce sont des paiements d’essai, et non de vrais revenus.')]
              : []),
            say(
              'Keep this email for your tax return. You report this income and pay your own taxes.',
              'Gardez ce courriel pour votre déclaration de revenus. Vous déclarez ce revenu et payez vos propres impôts.',
            ),
            ...(tax
              ? [
                  say(
                    `Customers also paid ${cash(tax)} in sales tax. ${APP_NAME} sends it to the government. It is not part of your pay.`,
                    `Les clients ont aussi payé ${cash(tax)} de taxes. ${APP_NAME} les verse au gouvernement. Elles ne font pas partie de votre paie.`,
                  ),
                ]
              : []),
            ...(payouts.length
              ? [
                  say(
                    'What you earned in a week is sent to you the Monday after, so payouts and earnings of a month can differ.',
                    'Ce que vous gagnez dans une semaine est versé le lundi suivant. Les versements et les gains d’un mois peuvent donc différer.',
                  ),
                ]
              : []),
            say(
              'If your sales, from all your work, pass $30,000 in four quarters in a row, you may have to register for GST/HST, and in Quebec for QST. Ask an accountant.',
              'Si vos ventes, pour tout votre travail, dépassent 30 000 $ en quatre trimestres de suite, vous pourriez devoir vous inscrire à la TPS/TVH et, au Québec, à la TVQ. Consultez un comptable.',
            ),
          ],
          [
            ...(data.legal_name ? [{ label: say('For', 'Pour'), value: data.legal_name }] : []),
            ...(data.hst_number
              ? [{ label: say('Your GST/HST number', 'Votre numéro de TPS/TVH'), value: data.hst_number }]
              : []),
            ...lines.map((l) => ({
              label: `${short(l.day)}, ${pick(kinds[l.kind])}, ${l.reference}`,
              value: l.fee ? `${cash(l.price)} − ${cash(l.fee)} = ${cash(l.pay)}` : cash(l.pay),
            })),
            { label: say('Price of your cleans', 'Prix de vos ménages'), value: cash(sum('price')) },
            { label: say(`${APP_NAME}’s fee`, `Frais d’${APP_NAME}`), value: cash(-sum('fee')) },
            { label: say('Tips', 'Pourboires'), value: cash(sum('pay', tips)) },
            { label: say('You earned', 'Vous avez gagné'), value: cash(sum('pay')), bold: true },
            {
              label: say('Since January 1: price of your cleans', 'Depuis le 1er janvier : prix de vos ménages'),
              value: cash(data.year_price),
            },
            {
              label: say('Since January 1: you earned', 'Depuis le 1er janvier : vous avez gagné'),
              value: cash(data.year_pay),
            },
            ...payouts.map((p) => ({
              label: say(`Sent to you on ${short(p.day)}`, `Versé le ${short(p.day)}`),
              value: cash(p.cents),
            })),
          ],
        ),
        emailOnly: true,
      }
    }
    // We do not know which language an administrator reads, so it says both.
    case 'admin:sales_limit': {
      const sales = [money(data.sales_cents ?? 0, 'en'), money(data.sales_cents ?? 0, 'fr')]
      return email(
        data.passed
          ? 'Sales passed $30,000 / Les ventes dépassent 30 000 $'
          : 'Sales are close to $30,000 / Les ventes approchent 30 000 $',
        [
          data.passed
            ? `Sales in four quarters are ${sales[0]}. The company must now register for GST/HST and QST and charge the tax. If one quarter alone passed $30,000, the tax is due already.`
            : `Sales in four quarters are ${sales[0]}. Above $30,000, the company must register for GST/HST and QST and charge the tax. This is a good time to call your accountant.`,
          'Customers start paying the tax once you enter the numbers and the date in Accounting, Sales tax.',
          data.passed
            ? `Les ventes de quatre trimestres sont de ${sales[1]}. L’entreprise doit maintenant s’inscrire à la TPS/TVH et à la TVQ et percevoir les taxes. Si un seul trimestre dépasse 30 000 $, les taxes sont déjà dues.`
            : `Les ventes de quatre trimestres sont de ${sales[1]}. Au-dessus de 30 000 $, l’entreprise doit s’inscrire à la TPS/TVH et à la TVQ et percevoir les taxes. C’est le bon moment pour appeler votre comptable.`,
          'Les clients commencent à payer les taxes quand vous entrez les numéros et la date dans Comptabilité, Taxes de vente.',
        ],
      )
    }
    case 'cleaner:payout_sent':
      return quick(
        say(`${cash(data.payout_cents)} is on its way to you`, `${cash(data.payout_cents)} en route vers vous`),
        say(
          'This is your weekly payout. It can take up to 7 days to reach your bank account. See the visits under Earnings.',
          'C’est votre versement de la semaine. Il peut mettre jusqu’à 7 jours à arriver dans votre compte bancaire. Voyez les visites sous Revenus.',
        ),
      )
    case 'cleaner:tip':
      return quick(
        say(`You got a ${cash(data.tip_cents)} tip`, `Pourboire reçu : ${cash(data.tip_cents)}`),
        say(`For booking ${b?.reference}. All of it is yours.`, `Pour la réservation ${b?.reference}. Il vous revient en entier.`),
      )
    case 'cleaner:job_price_approved':
      return quick(
        say('Your new price is approved', 'Votre nouveau prix est approuvé'),
        say(`You now receive ${cash(b?.pay_cents)}. You can start.`, `Vous recevez maintenant ${cash(b?.pay_cents)}. Vous pouvez commencer.`),
      )
    case 'cleaner:job_price_declined':
      return quick(
        say('The customer kept the original price', 'Le prix de départ est maintenu'),
        say('Agree on what to leave out before you start.', 'Entendez-vous sur ce qui sera laissé de côté avant de commencer.'),
      )
    case 'cleaner:job_confirmed':
      return quick(
        say('The customer is happy with your work', 'Votre travail est apprécié'),
        say(`They confirmed booking ${b?.reference}.`, `La réservation ${b?.reference} est confirmée.`),
      )
  }
  throw new Error(`No words for ${message.app}:${message.kind}`)
}

export const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

export function toHtml(written: Written, lang: Lang): string {
  const lines = written.lines.map((l) => `<p style="margin:0 0 14px">${escape(l)}</p>`).join('')
  const rows = written.rows
    .map(({ label, value, bold }) => {
      const style = `padding:6px 0;vertical-align:top${bold ? ';font-weight:700' : ''}`
      return `<tr><td style="${style};padding-right:16px">${escape(label)}</td><td style="${style};text-align:right">${escape(value)}</td></tr>`
    })
    .join('')
  const footer =
    lang === 'fr'
      ? `Vous recevez ce courriel à cause de votre compte ${APP_NAME}.`
      : `You receive this email because of your ${APP_NAME} account.`
  return `<!DOCTYPE html><html lang="${lang}-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#F4F7FB"><div style="max-width:520px;margin:0 auto;padding:24px 20px;font:16px/1.5 Arial,sans-serif;color:#13233B"><p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#1F4BD8">${APP_NAME}</p><div style="background:#fff;border:1px solid #D5DDEA;border-radius:16px;padding:22px"><h1 style="margin:0 0 14px;font-size:22px;line-height:1.25">${escape(written.title)}</h1>${lines}${rows ? `<table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #D5DDEA;font-size:15px">${rows}</table>` : ''}</div><p style="margin:16px 0 0;font-size:13px;color:#52627A">${footer}</p></div></body></html>`
}

export const toText = (written: Written): string =>
  [
    written.title,
    ...written.lines,
    written.rows.map((r) => `${r.label}: ${r.value}`).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
