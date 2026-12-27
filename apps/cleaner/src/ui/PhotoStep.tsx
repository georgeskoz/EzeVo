import type { DocumentKind, Photo } from '@marketplace/core'
import {
  Body,
  Button,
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
import { Image, Text, View } from 'react-native'
import { isInPlace, latest, refreshCleaner, useStrings } from '../data'
import type { StepId } from '../steps'
import type { StepProps } from './DetailSteps'
import { pickPdf } from './pick-pdf'
import { StepFrame } from './StepFrame'

const LINE = 'h-2 rounded-full bg-field'

/** What the photo should look like. */
function Example({ kind, done }: { kind: DocumentKind; done: boolean }) {
  const frame = `border-2 border-sun ${done ? '' : 'border-dashed'}`
  const person = (
    <>
      <View className="h-12 w-12 rounded-full bg-line" />
      <View className="mt-1.5 h-10 w-20 rounded-t-full bg-line" />
    </>
  )
  if (kind === 'id') {
    return (
      <View className={`h-[140px] w-[224px] flex-row items-center gap-4 rounded-2xl px-4 ${frame}`}>
        <View className="h-[76px] w-[60px] items-center justify-end overflow-hidden rounded-lg bg-muted">
          <View className="h-6 w-6 rounded-full bg-line" />
          <View className="mt-1 h-5 w-11 rounded-t-full bg-line" />
        </View>
        <View className="flex-1 gap-3">
          <View className={LINE} />
          <View className={`w-3/4 ${LINE}`} />
          <View className={`w-5/6 ${LINE}`} />
        </View>
      </View>
    )
  }
  if (kind === 'selfie' || kind === 'profile_photo') {
    return (
      <View className={`h-[164px] w-[136px] items-center justify-end overflow-hidden rounded-full pb-4 ${frame}`}>
        {person}
      </View>
    )
  }
  return (
    <View className={`h-[156px] w-[118px] justify-center gap-3.5 rounded-xl px-5 ${frame}`}>
      <View className={`w-2/3 ${LINE}`} />
      <View className={LINE} />
      <View className={LINE} />
      <View className={`w-1/2 ${LINE}`} />
    </View>
  )
}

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
      <Button kind="plain" label={t.chooseAgain} disabled={busy} onPress={() => setFile(undefined)} />
    </>
  ) : (
    <>
      {inPlace && <Button label={t.continue} onPress={() => props.onDone([])} />}
      <Button
        kind={inPlace ? 'plain' : 'primary'}
        label={inPlace ? t.replacePhoto : hasCamera ? t.takePhoto : t.choosePhoto}
        busy={pick.isPending}
        onPress={() => pick.mutate(capture)}
      />
      {isPaper && !inPlace && (
        <Button kind="plain" label={t.notYetHave} onPress={() => props.onDone([])} />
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
        className={`items-center justify-center gap-4 overflow-hidden rounded-[20px] bg-ink p-4 ${file && needsConsent ? '' : 'min-h-[250px]'}`}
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
          <Example kind={kind} done={!!file || inPlace} />
        )}
        <Text className="text-center font-body text-[15px] text-white">
          {file ? (isPdf ? t.pdfReady : t.lookAtPhoto) : inPlace ? `✓ ${t.received}` : t.photoTip[kind]}
        </Text>
      </View>
      {!file && (
        <View className="flex-row gap-3">
          {hasCamera && (
            <View className="flex-1">
              <Button kind="plain" label={t.fromPhotos} onPress={() => pick.mutate(fromPhotos)} />
            </View>
          )}
          {isPaper && (
            <View className="flex-1">
              <Button kind="plain" label={t.chooseFile} onPress={() => pick.mutate(pickPdf)} />
            </View>
          )}
        </View>
      )}
      {kind === 'selfie' && (!!file || !inPlace) && (
        <Check label={t.alsoProfile} checked={asProfile} onChange={setAsProfile} />
      )}
      {needsConsent && (
        <>
          {file && <Check label={t.consent} checked={agreed} onChange={setAgreed} />}
          <Body muted>{t.recordNote}</Body>
        </>
      )}
    </StepFrame>
  )
}
