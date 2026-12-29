// Stands in for Stripe in the browser tests. It remembers what it is told, and answers like Stripe
// for the few requests we make. When STRIPE_MOCK_URL is set, it also passes every request to
// Stripe's own stripe-mock, which refuses anything the real API would not understand.
// It also stands in for Twilio, under /twilio, and keeps the text messages in /log.
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'

const PORT = 4110
const HERE = `http://localhost:${PORT}`
const MOCK = process.env.STRIPE_MOCK_URL
const WEBHOOK = 'http://127.0.0.1:54321/functions/v1/stripe-webhook'
const SECRET = 'whsec_local'

const things = new Map()
const answers = new Map()
const log = []
let count = 0
const make = (prefix, values) => {
  const thing = { id: `${prefix}_${++count}${Date.now()}`, ...values }
  things.set(thing.id, thing)
  return thing
}
const refuse = (code, message, type = 'card_error') => ({ status: 402, body: { error: { type, code, message } } })

async function tell(type, object) {
  const body = JSON.stringify({ type, data: { object } })
  const time = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', SECRET).update(`${time}.${body}`).digest('hex')
  await fetch(WEBHOOK, {
    method: 'POST',
    headers: { 'stripe-signature': `t=${time},v1=${signature}` },
    body,
  })
}

function answer(method, path, form, account) {
  const [name, id, action] = path.split('/')
  const amount = Number(form.get('amount') ?? form.get('amount_to_capture'))
  const thing = things.get(id)
  if (path === 'customers') return make('cus', {})
  if (name === 'customers' && method === 'DELETE') return { id, deleted: things.delete(id) }
  if (path === 'checkout/sessions') {
    const session = make('cs', { customer: form.get('customer'), status: 'open', back: form.get('success_url') })
    return { ...session, url: `${HERE}/card/${session.id}` }
  }
  if (name === 'checkout') return things.get(action.split('?')[0])
  if (path === 'account_links') {
    return { url: `${HERE}/bank/${form.get('account')}?back=${encodeURIComponent(form.get('return_url'))}` }
  }
  if (name === 'accounts') return action ? { url: `${HERE}/payouts` } : thing
  if (path === 'transfers') {
    const paid = [...things.values()].find((t) => t.latest_charge === form.get('source_transaction'))
    if (amount > paid.amount) return refuse('transfer_too_large', 'Too much', 'invalid_request_error')
    return make('tr', { amount, transfer_group: paid.transfer_group, metadata: { item_id: form.get('metadata[item_id]') } })
  }
  if (path.startsWith('transfers?')) {
    const group = new URLSearchParams(path.split('?')[1]).get('transfer_group')
    return { data: [...things.values()].filter((t) => t.id.startsWith('tr_') && t.transfer_group === group) }
  }
  if (name === 'payment_intents' && method === 'GET') return thing
  if (path === 'payment_methods') return make('pm', { card: things.get(form.get('payment_method')).card, account })
  if (path === 'payment_intents') {
    const card = things.get(form.get('payment_method'))
    if (card.account !== account) return refuse('resource_missing', 'No such payment method', 'invalid_request_error')
    if (card.card.last4 === '0002') return refuse('card_declined', 'Your card was declined.')
    const held = form.get('capture_method') === 'manual'
    return make('pi', {
      amount,
      account,
      status: held ? 'requires_capture' : 'succeeded',
      transfer_group: form.get('transfer_group'),
      latest_charge: `ch_${count}${Date.now()}`,
    })
  }
  if (name === 'payment_intents' && thing?.status === 'requires_capture' && thing.account === account) {
    if (action === 'capture' && amount > thing.amount) return refuse('amount_too_large', 'Too much')
    thing.status = action === 'capture' ? 'succeeded' : 'canceled'
    return thing
  }
  if (path === 'refunds') return make('re', { status: 'succeeded' })
  return { status: 404, body: { error: { type: 'invalid_request_error', message: `No ${method} ${path}` } } }
}

const page = (body) =>
  `<!DOCTYPE html><meta charset="utf-8"><title>Stand-in for Stripe</title><body style="font:18px sans-serif;padding:32px">${body}`

createServer(async (request, response) => {
  const url = new URL(request.url, HERE)
  let body = ''
  for await (const chunk of request) body += chunk
  const html = (text) => response.setHeader('Content-Type', 'text/html').end(page(text))
  const go = (to) => response.writeHead(302, { Location: to }).end()
  const json = (status, value) =>
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))

  if (url.pathname === '/log') return json(200, log)
  const [, kind, id] = url.pathname.split('/')
  if (kind === 'card') {
    const last4 = url.searchParams.get('last4')
    if (!last4) return html(`<p><a href="?last4=4242">Use card 4242</a><p><a href="?last4=0002">Use card 0002, which is refused</a>`)
    const session = things.get(id)
    session.status = 'complete'
    session.setup_intent = { payment_method: make('pm', { card: { brand: 'visa', last4 }, account: '' }) }
    await tell('checkout.session.completed', { id })
    return go(session.back)
  }
  if (kind === 'bank') {
    const capabilities = { transfers: 'active' }
    Object.assign(things.get(id), { charges_enabled: true, payouts_enabled: true, capabilities })
    await tell('account.updated', { id })
    return go(url.searchParams.get('back'))
  }
  if (kind === 'twilio') {
    log.push({ text: Object.fromEntries(new URLSearchParams(body)) })
    return json(201, { sid: 'SM1' })
  }
  if (url.pathname === '/v2/core/accounts') {
    const { id: account } = make('acct', { charges_enabled: false, payouts_enabled: false })
    return json(200, { id: account })
  }
  if (url.pathname.startsWith('/v2/core/accounts/')) return json(200, {})
  if (kind !== 'v1') return html('Payouts')

  const path = request.method === 'GET' ? request.url.slice('/v1/'.length) : url.pathname.slice('/v1/'.length)
  const account = request.headers['stripe-account'] ?? ''
  if (MOCK) {
    const checked = await fetch(`${MOCK}${request.url}`, {
      method: request.method,
      headers: {
        Authorization: request.headers.authorization,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(account && { 'Stripe-Account': account }),
      },
      body: request.method === 'POST' ? body : undefined,
    })
    if (!checked.ok) {
      const problem = await checked.json()
      log.push({ invalid: path, problem })
      return json(checked.status, problem)
    }
  }
  const once = request.headers['idempotency-key']
  const known = once && answers.get(once)
  if (known) return json(...known)
  const found = answer(request.method, path, new URLSearchParams(body), account)
  const result = found?.body && found.status >= 400 ? [found.status, found.body] : [200, found]
  if (once) answers.set(once, result)
  log.push({ method: request.method, path, form: Object.fromEntries(new URLSearchParams(body)), account, status: result[0] })
  json(...result)
}).listen(PORT)
