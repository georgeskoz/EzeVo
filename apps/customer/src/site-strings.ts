import type { Lang } from '@marketplace/core'

// Words only the home page of the website uses.

const en = {
  cleaningIn: (city: string) => `Home cleaning in ${city}`,
  withTax: (total: string, taxes: string, place: string) => `${total} with ${taxes} in ${place}`,
  testNote: 'This is a test. No cleaner will come and nothing is charged.',

  expressTitle: 'Need a clean today?',
  expressText: (fee: string) =>
    `Choose Express, at any time of day, and someone comes as soon as possible for ${fee} more.`,
  eveningText: (from: string, rate: string) =>
    `After ${from} the price is ${rate}, and the Express fee is not added.`,
  expressButton: 'Book Express',

  howTitle: 'How it works',
  steps: [
    { title: 'See your price', text: 'Tell us the size of your home and the kind of clean. The price is there before you give your name.' },
    { title: 'Choose a day', text: 'Pick a date and a two-hour arrival window, day or evening, once or as a repeat visit.' },
    { title: 'A cleaner accepts', text: 'We tell you who is coming. If nobody accepts, we tell you within 2 hours and you pay nothing.' },
    { title: 'Follow the visit', text: 'See when your cleaner is on the way, write to each other, and tell us if something was missed.' },
  ],

  pricesTitle: (city: string) => `Prices in ${city}`,
  pricesSoon: (city: string) => `Planned prices in ${city}`,
  pricesTaxed: 'Before tax.',
  pricesText: 'For one visit. Extras like the inside of the oven are added when you book.',
  homeSize: 'Home size',
  size: (bedrooms: number) => (bedrooms === 1 ? 'Studio or 1 bedroom' : `${bedrooms} bedrooms`),
  repeatText: (weekly: string, biweekly: string, monthly: string) =>
    `Repeat visits cost less from the second one: ${weekly} off every week, ${biweekly} off every 2 weeks, ${monthly} off every month.`,

  checksTitle: 'Who comes to your home',
  checksText: 'Before a cleaner gets a first job, a person on our team checks:',
  checks: ['An identity document', 'A criminal record check', 'Insurance', 'Two references, by phone', 'Who they are, on a video call'],

  workTitle: 'Do you clean homes?',
  workText: 'Choose your areas and hours. You see what you receive before you accept a job, and you can always say no.',
  workButton: 'Clean with us',
}

export type SiteStrings = typeof en

const fr: SiteStrings = {
  cleaningIn: (city) => `Ménage à domicile à ${city}`,
  withTax: (total, taxes, place) => `${total} avec ${taxes}, ${place}`,
  testNote: 'Ceci est un essai. Personne ne viendra et rien n’est facturé.',

  expressTitle: 'Besoin d’un ménage aujourd’hui?',
  expressText: (fee) =>
    `Choisissez Express, à toute heure, et quelqu’un vient dès que possible pour ${fee} de plus.`,
  eveningText: (from, rate) => `Après ${from}, le travail se paie ${rate} et les frais Express ne s’ajoutent pas.`,
  expressButton: 'Réserver Express',

  howTitle: 'Comment ça marche',
  steps: [
    { title: 'Voyez votre prix', text: 'Indiquez la taille du logement et le type de ménage. Le prix s’affiche avant même de donner votre nom.' },
    { title: 'Choisissez un jour', text: 'Prenez une date et une plage d’arrivée de deux heures, de jour ou de soir, une seule fois ou régulièrement.' },
    { title: 'Quelqu’un accepte', text: 'Nous vous disons qui viendra. Si personne n’accepte, vous le savez dans les 2 heures et ne payez rien.' },
    { title: 'Suivez la visite', text: 'Voyez quand la personne est en route, écrivez-vous, et dites-nous si quelque chose a été oublié.' },
  ],

  pricesTitle: (city) => `Prix à ${city}`,
  pricesSoon: (city) => `Prix prévus à ${city}`,
  pricesTaxed: 'Avant taxes.',
  pricesText: 'Pour une visite. Les extras, comme l’intérieur du four, s’ajoutent à la réservation.',
  homeSize: 'Taille du logement',
  size: (bedrooms) => ['3½ ou moins', '4½', '5½', '4 chambres'][bedrooms - 1] ?? '',
  repeatText: (weekly, biweekly, monthly) =>
    `Les visites régulières coûtent moins cher dès la deuxième : ${weekly} de rabais chaque semaine, ${biweekly} toutes les 2 semaines, ${monthly} chaque mois.`,

  checksTitle: 'Qui vient chez vous',
  checksText: 'Avant le tout premier ménage, un membre de notre équipe vérifie :',
  checks: ['Une pièce d’identité', 'Le casier judiciaire', 'L’assurance', 'Deux références, par téléphone', 'L’identité, lors d’un appel vidéo'],

  workTitle: 'Vous faites des ménages?',
  workText: 'Choisissez vos secteurs et vos heures. Vous voyez ce que vous recevez avant d’accepter, et vous pouvez toujours refuser.',
  workButton: 'Travailler avec nous',
}

export const siteStrings: Record<Lang, SiteStrings> = { en, fr }
