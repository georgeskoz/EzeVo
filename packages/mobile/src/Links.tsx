import { LINKS } from '@marketplace/core'
import { Linking } from 'react-native'
import { isPro } from './connect'
import { useLanguage, useSharedStrings } from './language'
import { List } from './List'

/** The privacy policy, the terms and our address, once each has a page (links.json in core). */
export function Links() {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const privacy = LINKS.privacy[lang]
  const terms = LINKS[isPro() ? 'cleanerTerms' : 'terms'][lang]
  const { email } = LINKS
  if (!privacy && !terms && !email) return null
  const open = (address: string) => () => {
    Linking.openURL(address).catch(() => {})
  }
  return (
    <List
      items={[
        !!email && {
          icon: 'chat',
          title: t.writeUs,
          detail: email,
          onPress: open(`mailto:${email}`),
        },
        !!privacy && { icon: 'shield', title: t.privacy, onPress: open(privacy) },
        !!terms && { icon: 'file', title: t.terms, onPress: open(terms) },
      ]}
    />
  )
}
