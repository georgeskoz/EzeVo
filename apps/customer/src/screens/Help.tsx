import { formatMoney, settingValue } from '@marketplace/core'
import { HelpPage, useCatalogue } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'
import { usePreferences, useStrings } from '../store'
import { useAfterHoursRule } from '../ui/Express'

export function HelpScreen({ navigation }: ScreenProps<'Help'>) {
  const { lang, t } = useStrings()
  const cityId = usePreferences((s) => s.cityId)
  const { settings, paymentMode } = useCatalogue()
  const { faq } = t
  const setting = (key: string) => settingValue(settings, key, cityId)
  const money = (key: string) => formatMoney(setting(key), lang)
  const afterHours = useAfterHoursRule()
  const hours = setting('free_cancel_hours')
  return (
    <HelpPage
      text={t.helpText}
      onBack={navigation.goBack}
      questions={[
        { title: t.included, answer: `${t.includes.standard} ${t.notIncluded}` },
        { title: faq.whoTitle, answer: faq.who },
        { title: faq.sameTitle, answer: faq.same },
        { title: faq.moveTitle, answer: `${faq.move} ${t.moveUntil(hours)} ${t.movePrice}` },
        {
          title: faq.expressTitle,
          answer: `${faq.express(money('express_fee'))} ${t.expressHow.join(' ')}`,
        },
        { title: faq.eveningTitle, answer: `${afterHours} ${t.afterHoursPart} ${faq.evening}` },
        {
          title: t.plansChange,
          answer: t.cancelRule(hours, money('late_cancel_fee'), money('late_cancel_cleaner_share')),
        },
        { title: t.nobodyAccepts, answer: t.nobodyRule },
        ...(paymentMode === 'off' ? [] : [{ title: faq.payTitle, answer: t.cardHelp(hours) }]),
        { title: faq.repeatTitle, answer: faq.repeat },
        { title: faq.problemTitle, answer: faq.problem },
      ]}
    />
  )
}
