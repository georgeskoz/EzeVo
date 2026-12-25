import { formatMoney } from '@marketplace/core'
import { Body, Button, Card, ErrorText, Field, errorText } from '@marketplace/mobile'
import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { tidyCode, useDraft, useStrings } from '../store'

export function PromoCode({ promotion }: { promotion: UseQueryResult<number> }) {
  const { lang, t } = useStrings()
  const { draft, update } = useDraft()
  const [text, setText] = useState(draft.promoCode)
  const [open, setOpen] = useState(!!draft.promoCode)
  const code = tidyCode(text)
  const works = !!draft.promoCode && promotion.data !== undefined
  if (!open) return <Button kind="plain" label={t.haveCode} onPress={() => setOpen(true)} />
  return (
    <Card>
      {works ? (
        <>
          <Body>{t.codeApplied(draft.promoCode, formatMoney(promotion.data, lang))}</Body>
          {draft.frequency !== 'once' && <Body muted>{t.codeFirstVisit}</Body>}
        </>
      ) : (
        <Field
          label={t.promoCode}
          value={text}
          onChangeText={setText}
          autoCapitalize="characters"
          autoCorrect={false}
          onSubmitEditing={() => update({ promoCode: code })}
        />
      )}
      <ErrorText>
        {!!draft.promoCode && promotion.error && errorText(promotion.error, t)}
      </ErrorText>
      {!works && (
        <Button
          kind="plain"
          label={t.applyCode}
          busy={promotion.isFetching}
          disabled={!code}
          onPress={() => (code === draft.promoCode ? promotion.refetch() : update({ promoCode: code }))}
        />
      )}
      {!!draft.promoCode && (
        <Button
          kind="plain"
          label={t.removeCode}
          onPress={() => {
            setText('')
            update({ promoCode: '' })
          }}
        />
      )}
    </Card>
  )
}
