import { APP_NAME } from '@marketplace/core'
import { Body, Toggle } from '@marketplace/mobile'
import { useStrings } from '../store'

export interface Checks {
  email: boolean
  sms: boolean
}

/** Asks for each kind of offer apart, says who asks, and starts empty, as the law wants. */
export function OfferChecks(props: {
  address: string
  value: Checks
  onChange: (value: Checks) => void
}) {
  const { t } = useStrings()
  const { value, onChange } = props
  return (
    <>
      <Body>{t.offersText(APP_NAME)}</Body>
      <Toggle
        label={t.offersByEmail}
        checked={value.email}
        onChange={(email) => onChange({ ...value, email })}
      />
      <Toggle
        label={t.offersByText}
        checked={value.sms}
        onChange={(sms) => onChange({ ...value, sms })}
      />
      <Body muted small>
        {APP_NAME}, {props.address}. ezevo.ca
      </Body>
    </>
  )
}
