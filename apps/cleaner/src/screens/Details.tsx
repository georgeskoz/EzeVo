import { type CleanerDetails, addDays, normalizePhone, today, typeDate } from '@marketplace/core'
import {
  Body,
  Button,
  ErrorText,
  Field,
  Heading,
  Loading,
  PleaseCheck,
  Screen,
  api,
  errorText,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

const isDate = (text: string) =>
  /^(19|20)\d\d-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text))
const showPhone = (phone?: string | null) => phone?.replace(/^\+1(\d{3})(\d{3})/, '$1 $2 ') ?? ''

type Form = Omit<CleanerDetails, 'hst_number'> & { hst_number: string }

function DetailsForm(props: { start: Form; onDone: () => void }) {
  const { t } = useStrings()
  const [form, setForm] = useState(props.start)
  const [tried, setTried] = useState(false)
  const set = (values: Partial<Form>) => setForm({ ...form, ...values })
  const setReference = (i: number, values: Partial<Form['reference_contacts'][number]>) =>
    set({ reference_contacts: form.reference_contacts.map((r, n) => (n === i ? { ...r, ...values } : r)) })

  const hst = form.hst_number.replace(/\s/g, '')
  const errors = {
    display_name: !form.display_name.trim() && t.required,
    legal_name: form.legal_name.trim().length < 3 && t.required,
    phone: !normalizePhone(form.phone) && t.phoneInvalid,
    birth_date: !isDate(form.birth_date)
      ? t.birthDateInvalid
      : form.birth_date > addDays(today(), -6574) && t.errors.too_young,
    home_address: form.home_address.trim().length < 5 && t.required,
    hst_number: hst !== '' && !/^\d{9}(RT\d{4})?$/i.test(hst) && t.hstInvalid,
    references: form.reference_contacts.some((r) => !r.name.trim() || !normalizePhone(r.phone)),
  }
  const show = (error: string | false | undefined) => tried && error

  const save = useMutation({
    mutationFn: () =>
      api.saveCleanerDetails({
        ...form,
        phone: normalizePhone(form.phone) ?? '',
        hst_number: hst.toUpperCase(),
        reference_contacts: form.reference_contacts.map((r) => ({
          name: r.name.trim(),
          phone: normalizePhone(r.phone) ?? '',
        })),
      }),
    onSuccess: async () => {
      await refreshCleaner()
      props.onDone()
    },
  })

  return (
    <Screen
      title={t.details}
      onBack={props.onDone}
      footer={
        <>
          {tried && (
            <PleaseCheck
              fields={[
                !!errors.display_name && t.displayName,
                !!errors.legal_name && t.legalName,
                !!errors.phone && t.phone,
                !!errors.birth_date && t.birthDate,
                !!errors.home_address && t.homeAddress,
                !!errors.hst_number && t.hstShort,
                errors.references && t.references,
              ]}
            />
          )}
          <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
          <Button
            label={t.save}
            busy={save.isPending}
            onPress={() => {
              setTried(true)
              if (!Object.values(errors).some(Boolean)) save.mutate()
            }}
          />
        </>
      }
    >
      <Field
        label={t.displayName}
        help={t.displayNameHelp}
        value={form.display_name}
        onChangeText={(display_name) => set({ display_name })}
        maxLength={40}
        autoComplete="given-name"
        error={show(errors.display_name)}
      />
      <Field
        label={t.legalName}
        help={t.legalNameHelp}
        value={form.legal_name}
        onChangeText={(legal_name) => set({ legal_name })}
        maxLength={120}
        autoComplete="name"
        error={show(errors.legal_name)}
      />
      <Field
        label={t.phone}
        help={t.phoneHelp}
        value={form.phone}
        onChangeText={(phone) => set({ phone })}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={show(errors.phone)}
      />
      <Field
        label={t.birthDate}
        help={t.birthDateHelp}
        value={form.birth_date}
        onChangeText={(text) => set({ birth_date: typeDate(text) })}
        maxLength={10}
        keyboardType="number-pad"
        error={show(errors.birth_date)}
      />
      <Field
        label={t.homeAddress}
        value={form.home_address}
        onChangeText={(home_address) => set({ home_address })}
        maxLength={250}
        autoComplete="street-address"
        error={show(errors.home_address)}
      />
      <Field
        label={t.hst}
        help={t.hstHelp}
        value={form.hst_number}
        onChangeText={(hst_number) => set({ hst_number })}
        maxLength={20}
        autoComplete="off"
        error={show(errors.hst_number)}
      />
      <View className="gap-4">
        <View>
          <Heading>{t.references}</Heading>
          <Body muted>{t.referencesHelp}</Body>
        </View>
        {form.reference_contacts.map((r, i) => (
          <View key={i} className="gap-4">
            <Field
              label={t.referenceName(i + 1)}
              value={r.name}
              onChangeText={(name) => setReference(i, { name })}
              maxLength={120}
              error={show(!r.name.trim() && t.required)}
            />
            <Field
              label={t.referencePhone(i + 1)}
              value={r.phone}
              onChangeText={(phone) => setReference(i, { phone })}
              keyboardType="phone-pad"
              error={show(!normalizePhone(r.phone) && t.phoneInvalid)}
            />
          </View>
        ))}
      </View>
    </Screen>
  )
}

export function DetailsScreen({ navigation }: ScreenProps<'Details'>) {
  const cleaner = useCleaner()
  if (!cleaner) return <Loading failed={false} onRetry={refreshCleaner} />
  return (
    <DetailsForm
      onDone={navigation.goBack}
      start={{
        display_name: cleaner.display_name ?? '',
        legal_name: cleaner.legal_name ?? '',
        phone: showPhone(cleaner.phone),
        birth_date: cleaner.birth_date ?? '',
        home_address: cleaner.home_address ?? '',
        hst_number: cleaner.hst_number ?? '',
        reference_contacts: [0, 1].map((i) => ({
          name: cleaner.reference_contacts[i]?.name ?? '',
          phone: showPhone(cleaner.reference_contacts[i]?.phone),
        })),
      }}
    />
  )
}
