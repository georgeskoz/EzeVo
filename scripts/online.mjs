// Sets up the hosted Supabase project, through Supabase's Management API. Run by the Deploy action.
//   node scripts/online.mjs check   refuses a project that belongs to another app, and says what is installed
//   node scripts/online.mjs setup   links the database and its functions, and the sign-in emails
import { randomBytes } from 'node:crypto'
import { appendFileSync, readFileSync, readdirSync } from 'node:fs'

const env = (name) => (process.env[name] ?? '').trim()
// Where people may be sent back to after a page at Stripe, Google or Apple.
const read = (file) =>
  JSON.parse(readFileSync(new URL(`../packages/core/src/${file}`, import.meta.url), 'utf8'))
const { domain, reviewers } = read('brand.json')
const WEBSITES = ['', 'www.', ...read('sites.json').map((site) => `${site.name}.`)].map(
  (name) => `https://${name}${domain}/`,
)
const API = env('SUPABASE_API_URL') || 'https://api.supabase.com'
const ref = env('SUPABASE_PROJECT_REF')
const token = env('SUPABASE_ACCESS_TOKEN')
if (!/^[a-z]{20}$/.test(ref)) throw new Error('SUPABASE_PROJECT_REF is the 20 letters before .supabase.co')
if (!token) throw new Error('SUPABASE_ACCESS_TOKEN is missing')

async function call(method, path, body) {
  const response = await fetch(`${API}/v1/projects/${ref}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  // Never the request: it holds keys, and the log of a public repository is public.
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}
const query = (sql) => call('POST', 'database/query', { query: sql })
const quoted = (text) => `'${text.replaceAll("'", "''")}'`

async function check() {
  const [found] = await query(`
    select to_regclass('public.category_cities') is not null
        and to_regclass('public.service_areas') is not null as ours,
      (select count(*)::int from information_schema.tables where table_schema = 'public') as tables`)
  if (!found.ours && found.tables > 0) {
    throw new Error('This project already holds another app. Nothing was changed.')
  }
  console.log(found.ours ? 'This is the EzeVo database.' : 'This project is empty and ready.')
  if (!found.ours) return
  const [{ version }] = await query('select max(version) as version from supabase_migrations.schema_migrations')
  const newest = readdirSync(new URL('../supabase/migrations/', import.meta.url)).sort().at(-1)
  console.log(
    newest.startsWith(version)
      ? `It has every migration, up to ${newest}.`
      : `Not installed yet: it stops at ${version}, and the newest here is ${newest}.`,
  )
}

// What the stripe-webhook function wants to hear about. Stripe signs the two kinds with different secrets.
const PAYMENTS = ['payment_intent.canceled', 'charge.dispute.created', 'charge.dispute.closed']
const NEWS = [
  {
    name: 'STRIPE_WEBHOOK_SECRET',
    connect: false,
    events: ['checkout.session.completed', ...PAYMENTS],
  },
  {
    name: 'STRIPE_CONNECT_WEBHOOK_SECRET',
    connect: true,
    events: ['account.updated', ...PAYMENTS],
  },
]

/** Has Stripe send its news to our function, and returns the secrets it signs with, if they are new. */
async function stripeNews(key, url) {
  const stripe = async (method, path, values) => {
    const response = await fetch(`${env('STRIPE_API_URL') || 'https://api.stripe.com'}/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}` },
      body: values && new URLSearchParams(values),
    })
    const body = await response.json()
    // Stripe's code and not its message, which can hold part of the key.
    if (!response.ok) {
      throw new Error(`Stripe ${method} ${path.split('?')[0]}: ${response.status} ${body.error?.code ?? body.error?.type ?? ''}`)
    }
    return body
  }
  // Enough to see that it is the right account.
  console.log(`Stripe account ...${(await stripe('GET', 'account')).id.slice(-6)}`)
  const { data } = await stripe('GET', 'webhook_endpoints?limit=100')
  const ours = data.filter((endpoint) => endpoint.url === url)
  const saved = (await call('GET', 'secrets')).map((secret) => secret.name)
  const inPlace = NEWS.every(
    ({ name, events }) =>
      saved.includes(name) &&
      ours.some(
        (endpoint) =>
          endpoint.metadata.secret === name &&
          endpoint.status === 'enabled' &&
          String(endpoint.enabled_events.toSorted()) === String(events.toSorted()),
      ),
  )
  if (inPlace) return {}
  // Stripe tells a secret only once, so what is there is replaced.
  const secrets = {}
  for (const { name, connect, events } of NEWS) {
    const { secret } = await stripe('POST', 'webhook_endpoints', [
      ['url', url],
      ['connect', connect],
      ['metadata[secret]', name],
      ...events.map((event) => ['enabled_events[]', event]),
    ])
    secrets[name] = secret
  }
  for (const { id } of ours) await stripe('DELETE', `webhook_endpoints/${id}`)
  return secrets
}

async function setup() {
  await check()
  if (!(await query(`select to_regprocedure('private.make_owner(text)') is not null as ready`))[0].ready) {
    throw new Error('The database is not installed yet. Turn on the GitHub link in Supabase first.')
  }
  const stripe = env('STRIPE_SECRET_KEY')
  if (stripe && !/^(sk|rk)_test_/.test(stripe)) throw new Error('Only a Stripe test key is allowed')
  const functions = `https://${ref}.supabase.co/functions/v1`

  // The key only the database and its functions know. A new one each time, in both places.
  const key = randomBytes(32).toString('hex')
  const values = {
    SEND_MESSAGES_KEY: key,
    PUBLIC_FUNCTIONS_URL: functions,
    APP_ADDRESSES: [env('APP_ADDRESSES') || 'ezevo://,ezevopro://', ...WEBSITES].join(','),
    EMAIL_FROM: env('EMAIL_FROM') || 'EzeVo <hello@ezevo.ca>',
    EMAIL_REPLY_TO: env('EMAIL_REPLY_TO'),
    RESEND_API_KEY: env('RESEND_API_KEY'),
    STRIPE_SECRET_KEY: stripe,
    TWILIO_ACCOUNT_SID: env('TWILIO_ACCOUNT_SID'),
    TWILIO_AUTH_TOKEN: env('TWILIO_AUTH_TOKEN'),
    TWILIO_FROM: env('TWILIO_FROM'),
    ...(stripe && (await stripeNews(stripe, `${functions}/stripe-webhook`))),
  }
  await call(
    'POST',
    'secrets',
    Object.entries(values)
      .filter(([, value]) => value)
      .map(([name, value]) => ({ name, value })),
  )
  const vault = {
    send_messages_key: key,
    send_messages_url: `${functions}/send-messages`,
    run_payments_url: `${functions}/run-payments`,
    clean_up_url: `${functions}/clean-up`,
  }
  await query(
    Object.entries(vault)
      .map(
        ([name, value]) => `
          select vault.update_secret(id, ${quoted(value)}) from vault.secrets where name = ${quoted(name)};
          select vault.create_secret(${quoted(value)}, ${quoted(name)})
          where not exists (select 1 from vault.secrets where name = ${quoted(name)});`,
      )
      .join('\n'),
  )
  console.log('The database can reach its functions.')
  console.log(stripe ? 'Stripe is connected, in test mode.' : 'No STRIPE_SECRET_KEY yet: no payments.')

  const texts = values.TWILIO_ACCOUNT_SID && values.TWILIO_AUTH_TOKEN && values.TWILIO_FROM
  if (texts) await query('update private.offer_settings set sms_ready = true')
  console.log(texts ? 'Offers can go out by text message.' : 'No Twilio account: offers go out by email only.')

  const signIn = {
    site_url: env('SITE_URL') || 'https://ezevo.ca',
    uri_allow_list: ['ezevo://**', 'ezevopro://**', ...WEBSITES.map((site) => `${site}**`)].join(','),
    // Nobody signs in with an address before proving that it is theirs.
    mailer_autoconfirm: false,
    mailer_otp_length: 6,
    mailer_otp_exp: 600,
  }
  const resend = env('RESEND_API_KEY')
  if (resend) {
    const [, name, address] = values.EMAIL_FROM.match(/^(.*?)\s*<(.+)>$/) ?? [, 'EzeVo', values.EMAIL_FROM]
    const subject = '{{ .Token }} is your EzeVo code / est votre code EzeVo'
    const content = readFileSync(new URL('../supabase/templates/code.html', import.meta.url), 'utf8')
    Object.assign(signIn, {
      smtp_host: 'smtp.resend.com',
      smtp_port: '465',
      smtp_user: 'resend',
      smtp_pass: resend,
      smtp_admin_email: address,
      smtp_sender_name: name,
      rate_limit_email_sent: 100,
      mailer_subjects_confirmation: subject,
      mailer_subjects_magic_link: subject,
      mailer_templates_confirmation_content: content,
      mailer_templates_magic_link_content: content,
    })
  }
  await call('PATCH', 'config/auth', signIn)
  console.log(resend ? 'Sign-in emails go through Resend.' : 'No RESEND_API_KEY yet: people cannot sign in.')

  const password = env('REVIEW_PASSWORD')
  if (password) {
    // Never the password itself, in the log or in an error.
    if (password.length < 12) throw new Error('REVIEW_PASSWORD needs 12 characters or more')
    const values = [reviewers.customer, reviewers.cleaner, password].map(quoted).join(', ')
    await query(`select private.set_review_accounts(${values})`)
  }
  console.log(password ? "The app stores' reviewers can sign in." : 'No REVIEW_PASSWORD yet: reviewers cannot sign in.')

  const owner = env('OWNER_EMAIL')
  if (owner) {
    const [{ signed_in }] = await query(
      `select exists (select 1 from auth.users where lower(email) = lower(${quoted(owner)})) as signed_in`,
    )
    if (signed_in) await query(`select private.make_owner(${quoted(owner)})`)
    console.log(signed_in ? 'The owner can use the admin site.' : 'The owner has not signed in yet: run this again after.')
  }
}

const steps = { check, setup }
const step = steps[process.argv[2]]
if (!step) throw new Error('Say check or setup')
try {
  await step()
} catch (error) {
  if (env('GITHUB_STEP_SUMMARY')) appendFileSync(env('GITHUB_STEP_SUMMARY'), `${error.message}\n`)
  console.error(error.message)
  process.exitCode = 1
}
