import { type DocumentKind, type Photo, formatDate } from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  Card,
  Check,
  ErrorText,
  Heading,
  Loading,
  Screen,
  Tile,
  api,
  errorText,
  hasCamera,
  pickPhotos,
  takePhoto,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { isInPlace, latest, refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { PAPER_ICONS } from '../ui/Papers'
import { pickPdf } from '../ui/pick-pdf'

function DocumentCard({ kind }: { kind: DocumentKind }) {
  const { lang, t } = useStrings()
  const cleaner = useCleaner()
  const [agreed, setAgreed] = useState(false)
  const [tried, setTried] = useState(false)
  const needsConsent = kind === 'record_check'
  const add = useMutation({
    mutationFn: async (pick: () => Promise<Photo | undefined>) => {
      const file = await pick()
      if (file) await api.addCleanerDocument(kind, file, agreed)
    },
    onSuccess: refreshCleaner,
  })
  if (!cleaner) return null
  const document = latest(cleaner, kind)

  function choose(pick: () => Promise<Photo | undefined>) {
    setTried(true)
    if (!needsConsent || agreed) add.mutate(pick)
  }

  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Tile name={PAPER_ICONS[kind]} />
        <View className="flex-1">
          <Heading>{t.documents[kind]}</Heading>
        </View>
      </View>
      <Body muted>{t.documentHelp[kind]}</Body>
      {document?.status === 'pending' && (
        <Badge tone="mint" icon="check">
          {t.received}
        </Badge>
      )}
      {document?.status === 'approved' && (
        <Badge
          tone={isInPlace(cleaner, kind) ? 'mint' : 'sunSoft'}
          icon={isInPlace(cleaner, kind) ? 'check' : 'clock'}
        >
          {isInPlace(cleaner, kind) ? t.approved : t.expired}
          {document.expires_on && `. ${t.validUntil(formatDate(document.expires_on, lang))}`}
        </Badge>
      )}
      {document?.status === 'rejected' && (
        <ErrorText>{`${t.toFix}. ${t.reason(document.note ?? '')}`}</ErrorText>
      )}
      {needsConsent && (
        <>
          <Body muted>{t.recordNote}</Body>
          <Check label={t.consent} checked={agreed} onChange={setAgreed} />
        </>
      )}
      <ErrorText>
        {(tried && needsConsent && !agreed && t.consentRequired) ||
          (add.error && errorText(add.error, t))}
      </ErrorText>
      {hasCamera && (
        <Button
          kind={document ? 'plain' : 'primary'}
          icon="camera"
          label={t.takePhoto}
          disabled={add.isPending}
          onPress={() =>
            choose(() =>
              takePhoto(t, kind === 'selfie' || kind === 'profile_photo' ? 'front' : 'back'),
            )
          }
        />
      )}
      <Button
        kind={document || hasCamera ? 'plain' : 'primary'}
        icon={hasCamera ? 'plus' : 'camera'}
        label={hasCamera ? t.fromPhotos : document ? t.replacePhoto : t.choosePhoto}
        busy={add.isPending}
        onPress={() => choose(async () => (await pickPhotos(1))[0])}
      />
      {(kind === 'record_check' || kind === 'insurance') && (
        <Button
          kind="plain"
          icon="file"
          label={document ? t.replaceFile : t.chooseFile}
          disabled={add.isPending}
          onPress={() => choose(pickPdf)}
        />
      )}
    </Card>
  )
}

export function DocumentsScreen({ navigation, route }: ScreenProps<'Documents'>) {
  const { t } = useStrings()
  const { kinds } = route.params
  if (!useCleaner()) return <Loading failed={false} onRetry={refreshCleaner} />
  return (
    <Screen
      title={kinds.includes('id') ? t.steps.identity : t.documents[kinds[0] ?? 'id']}
      onBack={navigation.goBack}
    >
      {kinds.map((kind) => (
        <DocumentCard key={kind} kind={kind} />
      ))}
    </Screen>
  )
}
