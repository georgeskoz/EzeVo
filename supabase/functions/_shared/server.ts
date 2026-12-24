export const env = (name: string) => Deno.env.get(name) ?? ''

export async function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${new URL(url).host} ${response.status}: ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}

const asServer = () => ({
  apikey: env('SUPABASE_SERVICE_ROLE_KEY'),
  Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`,
})

export const rpc = (name: string, values: Record<string, unknown> = {}) =>
  post(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, values, asServer())

/** The first row of a table that matches, for example `row('cleaners', 'user_id', id)`. */
export async function row(table: string, column: string, value: string) {
  const url = `${env('SUPABASE_URL')}/rest/v1/${table}?${column}=eq.${encodeURIComponent(value)}`
  const response = await fetch(url, { headers: asServer() })
  if (!response.ok) throw new Error(`${table} ${response.status}`)
  return (await response.json())[0] ?? null
}

/** Adds a row, or changes the given columns of the one with the same key. */
export const save = (table: string, values: Record<string, unknown>) =>
  post(`${env('SUPABASE_URL')}/rest/v1/${table}`, values, {
    ...asServer(),
    Prefer: 'resolution=merge-duplicates,return=minimal',
  })

/** Deletes files from a storage folder. Files already gone are fine. */
export async function deleteFiles(bucket: string, names: string[]) {
  const response = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/${bucket}`, {
    method: 'DELETE',
    headers: { ...asServer(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: names }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`${bucket} ${response.status}: ${await response.text()}`)
}

export async function signedInUser(
  request: Request,
): Promise<{ id: string; email: string } | null> {
  const response = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: {
      apikey: env('SUPABASE_ANON_KEY'),
      Authorization: request.headers.get('Authorization') ?? '',
    },
  })
  return response.ok ? response.json() : null
}

/** Is this the database calling, with the key only it knows? */
export const isDatabase = (request: Request) =>
  !!env('SEND_MESSAGES_KEY') && request.headers.get('x-send-key') === env('SEND_MESSAGES_KEY')
