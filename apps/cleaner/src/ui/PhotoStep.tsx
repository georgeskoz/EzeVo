import type { DocumentKind, Photo } from '@marketplace/core'
import {
  Badge,
  Body,
  Button,
  Card,
  Check,
  ErrorText,
  api,
  errorText,
  hasCamera,
  pickPhotos,
  takePhoto,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { randomUUID } from 'expo-crypto'
import { useState } from 'react'
import { Image, View } from 'react-native'
import { isInPlace, latest, refreshCleaner, useStrings } from '../data'
import type { StepId } from '../steps'
import type { StepProps } from './DetailSteps'
import { Example } from './Examples'
import { pickPdf } from './pick-pdf'
import { StepFrame } from './StepFrame'

/** One document: take it, look at it, send it. The camera comes first on a phone. */
export function PhotoStep(
  props: Omit<StepProps, 'onDone'> & {
    kind: DocumentKind
    /** Takes the steps that this one also answered. */
    onDone: (also: StepId[]) => void
  },
) {
  const { t } = useStrings()
  const { cleaner, kind } = props
  const [file, setFile] = useState<Photo>()
  const [agreed, setAgreed] = useState(false)
  const [asProfile, setAsProfile] = useState(!latest(cleaner, 'profile_photo'))
  const [tried, setTried] = useState(false)
  const needsConsent = kind === 'record_check'
  const isPaper = needsConsent || kind === 'insurance'
  const stored = latest(cleaner, kind)
  const inPlace = isInPlace(cleaner, kind)
  const both = kind === 'selfie' && asProfile

  const pick = useMutation({
    mutationFn: (choose: () => Promise<Photo | undefined>) => choose(),
    onSuccess: (picked) => {
      if (!picked) return
      send.reset()
      setFile(picked)
    },
  })
  const send = useMutation({
    mutationFn: async (photo: Photo) => {
      // A new name each time, so that trying again never meets a half-sent file.
      const copy = () => ({ ...photo, id: randomUUID() })
      await api.addCleanerDocument(kind, copy(), agreed)
      if (both) await api.addCleanerDocument('profile_photo', copy(), false)
    },
    onSettled: refreshCleaner,
    onSuccess: () => props.onDone(both ? ['profile_photo'] : []),
  })
  const fromPhotos = async () => (await pickPhotos(1))[0]
  const capture = hasCamera
    ? () => takePhoto(t, kind === 'selfie' || kind === 'profile_photo' ? 'front' : 'back')
    : fromPhotos
  const isPdf = file?.mimeType === 'application/pdf'
  const missingConsent = needsConsent && !agreed
  const busy = send.isPending

  const main = file ? (
    <>
      <Button
        label={props.progress ? t.continue : t.save}
        busy={busy}
        onPress={() => {
          setTried(true)
          if (!missingConsent) send.mutate(file)
        }}
      />
      <Button kind="quiet" label={t.chooseAgain} disabled={busy} onPress={() => setFile(undefined)} />
    </>
  ) : (
    <>
      {inPlace && <Button label={t.continue} onPress={() => props.onDone([])} />}
      <Button
        kind={inPlace ? 'plain' : 'primary'}
        label={inPlace ? t.replacePhoto : hasCamera ? t.takePhoto : t.choosePhoto}
        icon="camera"
        busy={pick.isPending}
        onPress={() => pick.mutate(capture)}
      />
      {isPaper && !inPlace && (
        <Button kind="quiet" label={t.notYetHave} onPress={() => props.onDone([])} />
      )}
    </>
  )

  return (
    <StepFrame
      step={props.progress}
      title={t.ask[kind]}
      help={t.documentHelp[kind]}
      onBack={props.onBack}
      footer={
        <>
          <ErrorText>
            {(tried && missingConsent && t.consentRequired) ||
              (pick.error && errorText(pick.error, t)) ||
              (send.error && errorText(send.error, t))}
          </ErrorText>
          {main}
        </>
      }
    >
      {stored?.status === 'rejected' && !file && (
        <ErrorText>{`${t.toFix}. ${t.reason(stored.note ?? '')}`}</ErrorText>
      )}
      <View
        className={`items-center justify-center gap-[18px] overflow-hidden rounded-[30px] bg-sky-deep p-5 ${file && needsConsent ? '' : 'min-h-[290px]'}`}
      >
        {file && !isPdf ? (
          <Image
            source={{ uri: file.uri }}
            aria-label={t.yourPhoto}
            resizeMode="contain"
            // Smaller where a box to tick follows, so that both are in view.
            className={`w-full ${needsConsent ? 'h-[130px]' : 'h-[240px]'}`}
          />
        ) : (
          <Example kind={kind} />
        )}
        <View className="max-w-full">
          <Badge tone={!file && inPlace ? 'mint' : 'white'} icon={file || !inPlace ? 'sparkle' : 'check'}>
            {file ? (isPdf ? t.pdfReady : t.lookAtPhoto) : inPlace ? t.received : t.photoTip[kind]}
          </Badge>
        </View>
      </View>
      {!file && (hasCamera || isPaper) && (
        <View className="flex-row gap-2.5">
          {hasCamera && (
            <View className="flex-1">
              <Button
                small
                kind="white"
                icon="plus"
                label={t.fromPhotos}
                onPress={() => pick.mutate(fromPhotos)}
              />
            </View>
          )}
          {isPaper && (
            <View className="flex-1">
              <Button
                small
                kind="white"
                icon="file"
                label={t.chooseFile}
                onPress={() => pick.mutate(pickPdf)}
              />
            </View>
          )}
        </View>
      )}
      {kind === 'selfie' && (!!file || !inPlace) && (
        <Card>
          <Check label={t.alsoProfile} checked={asProfile} onChange={setAsProfile} />
        </Card>
      )}
      {needsConsent && (
        <>
          {file && (
            <Card>
              <Check label={t.consent} checked={agreed} onChange={setAgreed} />
            </Card>
          )}
          <Body muted>{t.recordNote}</Body>
        </>
      )}
    </StepFrame>
  )
}
