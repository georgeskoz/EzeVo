import { HelpPage } from '@marketplace/mobile'
import { useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { useAfterHours } from '../ui/ExtraWork'

export function HelpScreen({ navigation }: ScreenProps<'Help'>) {
  const { t } = useStrings()
  const { faq } = t
  const afterHours = useAfterHours()
  return (
    <HelpPage
      text={t.helpText}
      onBack={navigation.goBack}
      questions={[
        { title: t.whatYouNeed, answer: `${Object.values(t.steps).join(', ')}. ${t.recordNote}` },
        { title: faq.offersTitle, answer: faq.offers },
        {
          title: faq.expressTitle,
          answer: `${faq.express} ${t.takeExpressHelp} ${afterHours}`,
        },
        { title: faq.refuseTitle, answer: faq.refuse },
        { title: faq.againTitle, answer: faq.again },
        { title: faq.movedTitle, answer: faq.moved },
        { title: t.cancelJob, answer: t.cancelText },
        { title: faq.differentTitle, answer: faq.different },
        { title: faq.doorTitle, answer: t.cannotEnterText },
        { title: faq.unsafeTitle, answer: faq.unsafe },
        { title: faq.paidTitle, answer: t.getPaidReady },
      ]}
    />
  )
}
