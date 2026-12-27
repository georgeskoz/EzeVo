import { type Cleaner, type DetailsSoFar, addDays, normalizePhone, today, typeDate } from '@marketplace/core'
import { Button, ErrorText, Field, Heading, PleaseCheck, api, errorText } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { View } from 'react-native'
import { refreshCleaner, useStrings } from '../data'
import { StepFrame } from './StepFrame'

export interface StepProps {
  cleaner: Cleaner
  /** The step to show progress for. None while one answer is being changed. */
  progress?: string
  onBack: () => void
  onDone: () => void
}

const isDate = (text: string) =>
  /^(19|20)\d\d-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text))
const showPhone = (phone?: string | null) => phone?.replace(/^\+1(\d{3})(\d{3})/, '$1 $2 ') ?? ''

/** Keeps what was already answered, and adds this. */
const saveDetails = (c: Cleaner, changes: Partial<DetailsSoFar>) =>
  api.saveCleanerDetails({
    display_name: c.display_name,
    legal_name: c.legal_name,
    phone: c.phone,
    birth_date: c.birth_date,
    home_address: c.home_address,
    hst_number: c.hst_number,
    reference_contacts: c.reference_contacts,
    ...changes,
  })

/** Checks the answers, saves them, and goes on. */
export function SavingStep(
  props: StepProps & {
    title: string
    help?: string
    /** What is wrong, by the name of the field. */
    errors?: Record<string, string | false | undefined>
    /** Something wrong with the whole answer. */
    problem?: string | false
    save: () => Promise<void>
    children: (show: (label: string) => string | false | undefined) => ReactNode
  },
) {
  const { t } = useStrings()
  const [tried, setTried] = useState(false)
  const { errors = {}, problem } = props
  const wrong = Object.keys(errors).filter((label) => errors[label])
  const save = useMutation({
    mutationFn: props.save,
    onSuccess: async () => {
      await refreshCleaner()
      props.onDone()
    },
  })
  return (
    <StepFrame
      step={props.progress}
      title={props.title}
      help={props.help}
      onBack={props.onBack}
      footer={
        <>
          {tried && <PleaseCheck fields={wrong} />}
          <ErrorText>{(tried && problem) || (save.error && errorText(save.error, t))}</ErrorText>
          <Button
            label={props.progress ? t.continue : t.save}
            busy={save.isPending}
            onPress={() => {
              setTried(true)
              if (wrong.length === 0 && !problem) save.mutate()
            }}
          />
        </>
      }
    >
      {props.children((label) => tried && errors[label])}
    </StepFrame>
  )
}

export function NameStep(props: StepProps) {
  const { t } = useStrings()
  const { cleaner } = props
  const [shown, setShown] = useState(cleaner.display_name ?? '')
  const [legal, setLegal] = useState(cleaner.legal_name ?? '')
  return (
    <SavingStep
      {...props}
      title={t.ask.name}
      errors={{
        [t.displayName]: !shown.trim() && t.required,
        [t.legalName]: legal.trim().length < 3 && t.required,
      }}
      save={() => saveDetails(cleaner, { display_name: shown, legal_name: legal })}
    >
      {(error) => (
        <>
          <Field
            label={t.displayName}
            help={t.displayNameHelp}
            value={shown}
            onChangeText={setShown}
            maxLength={40}
            autoComplete="given-name"
            error={error(t.displayName)}
          />
          <Field
            label={t.legalName}
            help={t.legalNameHelp}
            value={legal}
            onChangeText={setLegal}
            maxLength={120}
            autoComplete="name"
            error={error(t.legalName)}
          />
        </>
      )}
    </SavingStep>
  )
}

export function ContactStep(props: StepProps) {
  const { t } = useStrings()
  const { cleaner } = props
  const [phone, setPhone] = useState(showPhone(cleaner.phone))
  const [address, setAddress] = useState(cleaner.home_address ?? '')
  const [birth, setBirth] = useState(cleaner.birth_date ?? '')
  return (
    <SavingStep
      {...props}
      title={t.ask.contact}
      errors={{
        [t.phone]: !normalizePhone(phone) && t.phoneInvalid,
        [t.homeAddress]: address.trim().length < 5 && t.required,
        [t.birthDate]: !isDate(birth)
          ? t.birthDateInvalid
          : birth > addDays(today(), -6574) && t.errors.too_young,
      }}
      save={() =>
        saveDetails(cleaner, {
          phone: normalizePhone(phone),
          home_address: address,
          birth_date: birth,
        })
      }
    >
      {(error) => (
        <>
          <Field
            label={t.phone}
            help={t.phoneHelp}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            error={error(t.phone)}
          />
          <Field
            label={t.homeAddress}
            value={address}
            onChangeText={setAddress}
            maxLength={250}
            autoComplete="street-address"
            error={error(t.homeAddress)}
          />
          <Field
            label={t.birthDate}
            help={t.birthDateHelp}
            value={birth}
            onChangeText={(text) => setBirth(typeDate(text))}
            maxLength={10}
            keyboardType="number-pad"
            error={error(t.birthDate)}
          />
        </>
      )}
    </SavingStep>
  )
}

export function ReferencesStep(props: StepProps) {
  const { t } = useStrings()
  const { cleaner } = props
  const [people, setPeople] = useState(() =>
    [0, 1].map((i) => ({
      name: cleaner.reference_contacts[i]?.name ?? '',
      phone: showPhone(cleaner.reference_contacts[i]?.phone),
    })),
  )
  const set = (i: number, values: Partial<(typeof people)[number]>) =>
    setPeople(people.map((p, n) => (n === i ? { ...p, ...values } : p)))
  return (
    <SavingStep
      {...props}
      title={t.ask.references}
      help={t.referencesHelp}
      errors={Object.fromEntries(
        people.flatMap((p, i) => [
          [t.referenceName(i + 1), !p.name.trim() && t.required],
          [t.referencePhone(i + 1), !normalizePhone(p.phone) && t.phoneInvalid],
        ]),
      )}
      save={() =>
        saveDetails(cleaner, {
          reference_contacts: people.map((p) => ({
            name: p.name.trim(),
            phone: normalizePhone(p.phone) ?? '',
          })),
        })
      }
    >
      {(error) =>
        people.map((p, i) => (
          <View key={i} className="gap-3">
            <Heading>{t.person(i + 1)}</Heading>
            <Field
              label={t.referenceName(i + 1)}
              value={p.name}
              onChangeText={(name) => set(i, { name })}
              maxLength={120}
              error={error(t.referenceName(i + 1))}
            />
            <Field
              label={t.referencePhone(i + 1)}
              value={p.phone}
              onChangeText={(phone) => set(i, { phone })}
              keyboardType="phone-pad"
              error={error(t.referencePhone(i + 1))}
            />
          </View>
        ))
      }
    </SavingStep>
  )
}

export function TaxStep(props: StepProps) {
  const { t } = useStrings()
  const [number, setNumber] = useState(props.cleaner.hst_number ?? '')
  const hst = number.replace(/\s/g, '').toUpperCase()
  return (
    <SavingStep
      {...props}
      title={t.ask.hst}
      errors={{ [t.hstShort]: hst !== '' && !/^\d{9}(RT\d{4})?$/.test(hst) && t.hstInvalid }}
      save={() => saveDetails(props.cleaner, { hst_number: hst })}
    >
      {(error) => (
        <Field
          label={t.hstShort}
          help={t.hstHelp}
          value={number}
          onChangeText={setNumber}
          maxLength={20}
          autoComplete="off"
          error={error(t.hstShort)}
        />
      )}
    </SavingStep>
  )
}
