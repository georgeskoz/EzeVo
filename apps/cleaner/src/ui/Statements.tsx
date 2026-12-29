import { formatDate, formatMoney, sumStatement } from '@marketplace/core'
import { Body, Button, Card, Heading, capital } from '@marketplace/mobile'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useStatementLines, useStrings } from '../data'
import type { Routes } from '../navigation'

/** Every month in which money moved, the newest first. */
export function Statements() {
  const { lang, t } = useStrings()
  const navigation = useNavigation<NativeStackNavigationProp<Routes>>()
  const lines = useStatementLines().data ?? []
  const months = [...new Set(lines.map((l) => l.day.slice(0, 7)))].reverse()
  if (!months.length) return null
  return (
    <Card>
      <Heading>{t.statements}</Heading>
      <Body muted small>
        {t.statementsText}
      </Body>
      {months.map((month) => {
        const { total } = sumStatement(lines.filter((l) => l.day.startsWith(month)))
        const name = capital(formatDate(`${month}-01`, lang, { month: 'long', year: 'numeric' }))
        return (
          <Button
            key={month}
            small
            kind="plain"
            label={`${name}, ${formatMoney(total, lang, true)}`}
            onPress={() => navigation.navigate('Statement', { month })}
          />
        )
      })}
    </Card>
  )
}
