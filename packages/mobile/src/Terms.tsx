import { LINKS, TERMS_VERSION, type User } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking } from 'react-native'
import { api, isPro } from './connect'
import { queryClient } from './data'
import { useLanguage, useSharedStrings } from './language'
import { List } from './List'
import { Body, Card, Toggle } from './ui'

/**
 * Asks once for a yes to each version of the terms. Off while the terms have no page (links.json in
 * core). In Quebec the French text has to be handed over before the English one can be chosen.
 */
export function useTerms(user: User | null | undefined, inQuebec: boolean) {
  const lang = useLanguage((s) => s.lang)
  const kind = isPro() ? 'cleaner' : 'customer'
  const pages = LINKS[isPro() ? 'cleanerTerms' : 'terms']
  const exists = !!pages.en && !!pages.fr
  const [checked, setChecked] = useState(false)
  const [frenchSeen, setFrenchSeen] = useState(false)
  const accepted = useQuery({
    queryKey: ['terms', kind, user?.id],
    queryFn: () => api.hasAcceptedTerms(kind, TERMS_VERSION),
    enabled: exists && !!user,
  })
  const asks = exists && !!user && accepted.data !== true
  return {
    /** Nothing may be sent before this. */
    waiting: asks && !checked,
    accept: async () => {
      if (!asks) return
      await api.acceptTerms(kind, TERMS_VERSION, lang)
      queryClient.setQueryData(['terms', kind, user?.id], true)
    },
    card: asks && accepted.data === false && (
      <TermsCard
        pages={pages}
        frenchFirst={inQuebec && lang === 'en' && !frenchSeen}
        bothLanguages={inQuebec && lang === 'en'}
        onFrench={() => setFrenchSeen(true)}
        checked={checked}
        onChange={setChecked}
      />
    ),
  }
}

function TermsCard(props: {
  pages: { en: string; fr: string }
  frenchFirst: boolean
  bothLanguages: boolean
  onFrench: () => void
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const { pages, frenchFirst, bothLanguages } = props
  const open = (page: string) => Linking.openURL(page).catch(() => {})
  return (
    <Card>
      {bothLanguages && <Body muted>{t.termsFrenchFirst}</Body>}
      <List
        items={[
          bothLanguages && {
            icon: 'file',
            title: 'Conditions d’utilisation (français)',
            onPress: () => {
              props.onFrench()
              open(pages.fr)
            },
          },
          !frenchFirst && { icon: 'file', title: t.terms, onPress: () => open(pages[lang]) },
          !!LINKS.privacy[lang] && {
            icon: 'shield',
            title: t.privacy,
            onPress: () => open(LINKS.privacy[lang]),
          },
        ]}
      />
      {!frenchFirst && (
        <Toggle label={t.termsAccept} checked={props.checked} onChange={props.onChange} />
      )}
    </Card>
  )
}
