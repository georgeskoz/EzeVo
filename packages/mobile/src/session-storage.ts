import * as SecureStore from 'expo-secure-store'

// Keeps the sign-in in the Keychain or Keystore. Some devices refuse values over 2 KB there,
// and a session can be longer, so it is stored in pieces.
const SIZE = 1800

async function removeItem(key: string) {
  const count = Number(await SecureStore.getItemAsync(key))
  await SecureStore.deleteItemAsync(key)
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`)
}

export const sessionStorage = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(key))
    if (!count) return null
    const pieces = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)),
    )
    return pieces.includes(null) ? null : pieces.join('')
  },
  async setItem(key: string, value: string) {
    await removeItem(key)
    const pieces = value.match(new RegExp(`.{1,${SIZE}}`, 'gs')) ?? []
    for (const [i, piece] of pieces.entries()) {
      await SecureStore.setItemAsync(`${key}.${i}`, piece)
    }
    await SecureStore.setItemAsync(key, String(pieces.length))
  },
  removeItem,
}
