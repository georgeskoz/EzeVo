import { type Cleaner, DOCUMENT_KINDS, type DocumentKind, addDays, formatDate, today } from '@marketplace/core'
import { Body, Button, Card, Heading, type IconName, List } from '@marketplace/mobile'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { isInPlace, latest, useStrings } from '../data'
import type { Routes } from '../navigation'

export const PAPER_ICONS: Record<DocumentKind, IconName> = {
  id: 'card',
  selfie: 'camera',
  profile_photo: 'heart',
  record_check: 'shield',
  insurance: 'file',
}

const isRefused = (cleaner: Cleaner, kind: DocumentKind) =>
  latest(cleaner, kind)?.status === 'rejected'

/** Refused or out of date: nothing goes on until there is a new one. */
export const toReplace = (cleaner: Cleaner) =>
  DOCUMENT_KINDS.filter((kind) => latest(cleaner, kind) && !isInPlace(cleaner, kind))

const useOpen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<Routes>>()
  return (kind: DocumentKind) => navigation.navigate('Documents', { kinds: [kind] })
}

/** Every document and where it stands. */
export function Papers({ cleaner }: { cleaner: Cleaner }) {
  const { t } = useStrings()
  const open = useOpen()
  const note = (kind: DocumentKind) => {
    const document = latest(cleaner, kind)
    if (!document) return t.toDo
    if (document.status === 'rejected') return t.toFix
    if (!isInPlace(cleaner, kind)) return t.expired
    return document.status === 'approved' ? t.approved : t.inReview
  }
  return (
    <List
      items={DOCUMENT_KINDS.map((kind) => ({
        icon: PAPER_ICONS[kind],
        title: t.documents[kind],
        note: note(kind),
        look: toReplace(cleaner).includes(kind)
          ? 'todo'
          : latest(cleaner, kind)?.status === 'approved'
            ? 'done'
            : undefined,
        onPress: () => open(kind),
      }))}
    />
  )
}

/** The documents that need something from the cleaner, on the first page they see. */
export function PapersToReplace({ cleaner }: { cleaner: Cleaner }) {
  const { lang, t } = useStrings()
  const open = useOpen()
  const insuranceEnd = cleaner.documents.find(
    (d) => d.kind === 'insurance' && d.status === 'approved',
  )?.expires_on
  const endsSoon =
    !!insuranceEnd &&
    insuranceEnd >= today() &&
    insuranceEnd <= addDays(today(), 30) &&
    latest(cleaner, 'insurance')?.status === 'approved'
  return (
    <>
      {toReplace(cleaner).map((kind) => (
        <Card key={kind} tone="sun">
          <Heading large>{t.documents[kind]}</Heading>
          <Body>
            {isRefused(cleaner, kind)
              ? `${t.toFix}. ${t.reason(latest(cleaner, kind)?.note ?? '')}`
              : t.outOfDate}
          </Body>
          <Button kind="dark" label={t.addNewOne} onPress={() => open(kind)} />
        </Card>
      ))}
      {endsSoon && (
        <Card tone="sun">
          <Heading large>{t.documents.insurance}</Heading>
          <Body>{t.insuranceEnds(formatDate(insuranceEnd, lang))}</Body>
          <Button kind="dark" label={t.addNewOne} onPress={() => open('insurance')} />
        </Card>
      )}
    </>
  )
}
