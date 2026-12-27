import type { Cleaner, CleanerAvailability } from '@marketplace/core'
import { Loading, api } from '@marketplace/mobile'
import { useEffect, useState } from 'react'
import { refreshCleaner, useCleaner, useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { type StepId, nextStep } from '../steps'
import {
  ContactStep,
  NameStep,
  ReferencesStep,
  SavingStep,
  type StepProps,
  TaxStep,
} from '../ui/DetailSteps'
import { PhotoStep } from '../ui/PhotoStep'
import { AreaChoice, HoursChoice, KitChoice } from '../ui/WorkChoices'

const saveWork = (c: Cleaner, changes: Partial<CleanerAvailability>) =>
  api.saveCleanerAvailability({
    areas: c.areas,
    slots: c.slots,
    languages: c.languages,
    has_supplies: c.has_supplies,
    ...changes,
  })

function AreasStep(props: StepProps) {
  const { t } = useStrings()
  const [areas, setAreas] = useState(props.cleaner.areas)
  return (
    <SavingStep
      {...props}
      title={t.ask.areas}
      help={t.areasHelp}
      problem={areas.length === 0 && t.chooseArea}
      save={() => saveWork(props.cleaner, { areas })}
    >
      {() => <AreaChoice areas={areas} onChange={setAreas} />}
    </SavingStep>
  )
}

function HoursStep(props: StepProps) {
  const { t } = useStrings()
  const [slots, setSlots] = useState(props.cleaner.slots)
  return (
    <SavingStep
      {...props}
      title={t.ask.hours}
      help={t.hoursHelp}
      problem={slots.length === 0 && t.chooseTime}
      save={() => saveWork(props.cleaner, { slots })}
    >
      {() => <HoursChoice slots={slots} onChange={setSlots} />}
    </SavingStep>
  )
}

function KitStep(props: StepProps) {
  const { lang, t } = useStrings()
  const { languages, has_supplies } = props.cleaner
  const [kit, setKit] = useState({
    languages: languages.length > 0 ? languages : [lang],
    has_supplies,
  })
  return (
    <SavingStep
      {...props}
      title={t.ask.kit}
      problem={kit.languages.length === 0 && t.chooseLanguage}
      save={() => saveWork(props.cleaner, kit)}
    >
      {() => <KitChoice kit={kit} onChange={setKit} />}
    </SavingStep>
  )
}

export function StepScreen({ navigation, route }: ScreenProps<'Step'>) {
  const { step, fix } = route.params
  const cleaner = useCleaner()
  const open = cleaner?.status === 'draft'

  // Once the application is sent, its answers can no longer be changed here.
  useEffect(() => {
    if (cleaner && !open) navigation.popTo('Home')
  }, [cleaner, open, navigation])
  if (!cleaner || !open) return <Loading failed={false} onRetry={refreshCleaner} />

  const props = {
    cleaner,
    progress: fix ? undefined : step,
    onBack: navigation.goBack,
    onDone(also: StepId[] = []) {
      if (fix) return navigation.goBack()
      const next = nextStep(cleaner, step, also)
      if (next) navigation.push('Step', { step: next })
      else navigation.popTo('Home')
    },
  }
  const simple = { ...props, onDone: () => props.onDone() }
  switch (step) {
    case 'name':
      return <NameStep {...simple} />
    case 'contact':
      return <ContactStep {...simple} />
    case 'references':
      return <ReferencesStep {...simple} />
    case 'areas':
      return <AreasStep {...simple} />
    case 'hours':
      return <HoursStep {...simple} />
    case 'kit':
      return <KitStep {...simple} />
    case 'hst':
      return <TaxStep {...simple} />
    default:
      return <PhotoStep {...props} kind={step} />
  }
}
