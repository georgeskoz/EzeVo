import { Pressable, Text, View } from 'react-native'
import { Icon, type IconName, Tile } from './Icon'
import { K } from './look'
import { FOCUS } from './ui'

export interface ListItem {
  title: string
  icon?: IconName
  /** Under the title. */
  detail?: string
  /** At the end of the line. */
  note?: string
  /** `todo` needs attention, `done` is in order, `danger` cannot be undone. */
  look?: 'todo' | 'done' | 'danger'
  /** Does something at once, rather than opening a page. */
  action?: boolean
  busy?: boolean
  onPress: () => void
}

const TILES = {
  todo: { bg: K.sun, color: K.ink },
  done: {},
  danger: { bg: K.coral, color: K.danger },
}

/** A short list of things to open or do, on one card. */
export function List({ items }: { items: (ListItem | false | null | undefined)[] }) {
  return (
    <View className="rounded-[26px] bg-white px-[18px] py-1.5">
      {items
        .filter((item) => !!item)
        .map(({ title, icon, detail, note, look, action, busy, onPress }, i) => (
          <Pressable
            key={title}
            role="button"
            aria-busy={busy}
            disabled={busy}
            onPress={onPress}
            className={`min-h-[62px] flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-line' : ''} ${busy ? 'opacity-45' : ''} ${FOCUS}`}
          >
            {icon && <Tile name={icon} {...(look && TILES[look])} />}
            <View className="flex-1">
              <Text className="font-semibold text-base leading-[21px] text-ink">{title}</Text>
              {detail && <Text className="font-body text-sm text-muted">{detail}</Text>}
            </View>
            {!!note && (
              <Text
                className={`max-w-[45%] text-right font-semibold text-sm ${look === 'done' ? 'text-leaf' : look ? 'text-ink' : 'text-muted'}`}
              >
                {note}
              </Text>
            )}
            {!action && <Icon name="right" size={18} color={K.field} weight={2.4} />}
          </Pressable>
        ))}
    </View>
  )
}
