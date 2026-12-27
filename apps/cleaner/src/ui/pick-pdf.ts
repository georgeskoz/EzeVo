import type { Photo } from '@marketplace/core'
import { randomUUID } from 'expo-crypto'
import * as DocumentPicker from 'expo-document-picker'

export async function pickPdf(): Promise<Photo | undefined> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' })
  const file = result.assets?.[0]
  return file && { id: randomUUID(), uri: file.uri, mimeType: 'application/pdf' }
}
