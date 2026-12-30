import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './connect'
import { errorText } from './data'
import { useSharedStrings } from './language'
import { Body, Button, Card, ErrorText, Field, Note, Screen, Toggle } from './ui'

/** Tells our team about the other person in a booking, and blocks them if wanted. */
export function ReportPerson(props: { bookingId: string; name?: string; onBack: () => void }) {
  const t = useSharedStrings()
  const [details, setDetails] = useState('')
  const [block, setBlock] = useState(false)
  const [tried, setTried] = useState(false)
  const missing = details.trim().length < 3
  const send = useMutation({
    mutationFn: () => api.reportPerson(props.bookingId, details.trim(), block),
  })
  if (send.isSuccess) {
    return (
      <Screen title={t.report} onBack={props.onBack}>
        <Note icon="check" tone="mint">
          <Body strong>{t.reportThanks}</Body>
        </Note>
      </Screen>
    )
  }
  return (
    <Screen
      title={t.reportTitle(props.name ?? '')}
      onBack={props.onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
          <Button
            label={t.reportSend}
            busy={send.isPending}
            onPress={() => {
              setTried(true)
              if (!missing) send.mutate()
            }}
          />
        </>
      }
    >
      <Body strong>{t.danger}</Body>
      <Body>{t.reportText}</Body>
      <Field
        label={t.reportWhat}
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        error={tried && missing && t.required}
      />
      <Card>
        <Toggle
          label={t.reportBlock}
          help={t.reportBlockHelp}
          checked={block}
          onChange={setBlock}
        />
      </Card>
    </Screen>
  )
}
