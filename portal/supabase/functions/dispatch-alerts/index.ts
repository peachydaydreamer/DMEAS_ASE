// DMEAS | Supabase Edge Function for External Email (Resend) & SMS (Notify.lk / Twilio) Delivery
// Triggered by Supabase Database Webhooks on INSERT into `dmeas.email_outbox` and `dmeas.sms`.
//
// Deploy with Supabase CLI:
//   supabase functions deploy dispatch-alerts --no-verify-jwt
//
// Configure secrets in Supabase Dashboard -> Edge Functions -> Secrets:
//   WEBHOOK_SECRET       = any strong random string (send via x-dmeas-webhook-secret header)
//   RESEND_API_KEY       = re_xxxxxxxxx (for email alerts via Resend)
//   ALERT_FROM_EMAIL     = DMEAS Alerts <alerts@yourdomain.com> (or onboarding@resend.dev for testing)
//   NOTIFYLK_USER_ID     = your Notify.lk user ID (Sri Lanka SMS gateway)
//   NOTIFYLK_API_KEY     = your Notify.lk API key
//   NOTIFYLK_SENDER_ID   = NotifyDEMO (or your approved sender ID)
//   -- OR for Twilio SMS instead of Notify.lk --
//   TWILIO_ACCOUNT_SID   = ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
//   TWILIO_AUTH_TOKEN    = your Twilio auth token
//   TWILIO_FROM_NUMBER   = +1xxxxxxxxxx

declare const Deno: {
  env: { get(key: string): string | undefined }
  serve(handler: (req: Request) => Response | Promise<Response>): void
}

interface WebhookPayload {
  type?: string
  schema?: string
  table?: string
  record?: Record<string, unknown>
}

function normalizeSriLankaPhone(raw: string): { e164: string; local94: string } {
  const digits = raw.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) {
    const clean = digits.slice(1)
    return { e164: '+' + clean, local94: clean }
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return { e164: '+94' + digits.slice(1), local94: '94' + digits.slice(1) }
  }
  if (digits.startsWith('94')) {
    return { e164: '+' + digits, local94: digits }
  }
  return { e164: '+' + digits, local94: digits }
}

async function markDelivery(
  table: 'sms' | 'email_outbox',
  id: number,
  status: 'sent' | 'failed' | 'queued_no_provider',
  providerRef: string | null = null,
  error: string | null = null,
) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) return

  await fetch(`${supabaseUrl}/rest/v1/rpc/dmeas_mark_delivery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({
      p_table: table,
      p_id: id,
      p_status: status,
      p_provider_ref: providerRef,
      p_error: error,
    }),
  })
}

async function sendEmail(to: string, subject: string, textBody: string) {
  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('ALERT_FROM_EMAIL') || 'DMEAS Alerts <onboarding@resend.dev>'
  if (!apiKey) return { ok: false as const, unconfigured: true, error: 'RESEND_API_KEY not set' }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text: textBody,
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false as const,
      unconfigured: false,
      error: String(json?.message || json?.error || `HTTP ${res.status}`),
    }
  }
  return { ok: true as const, ref: String(json?.id || 'resend-ok') }
}

async function sendSms(phone: string, body: string) {
  const { e164, local94 } = normalizeSriLankaPhone(phone)

  // Option 1: Notify.lk (Sri Lanka SMS Gateway)
  const notifyUser = Deno.env.get('NOTIFYLK_USER_ID')
  const notifyKey = Deno.env.get('NOTIFYLK_API_KEY')
  const notifySender = Deno.env.get('NOTIFYLK_SENDER_ID') || 'NotifyDEMO'
  if (notifyUser && notifyKey) {
    const params = new URLSearchParams({
      user_id: notifyUser,
      api_key: notifyKey,
      sender_id: notifySender,
      to: local94,
      message: body.slice(0, 320),
    })
    const res = await fetch(`https://app.notify.lk/api/v1/send?${params.toString()}`, {
      method: 'POST',
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json?.status === 'error') {
      return {
        ok: false as const,
        unconfigured: false,
        error: String(json?.message || `Notify.lk HTTP ${res.status}`),
      }
    }
    return { ok: true as const, ref: String(json?.data || 'notifylk-ok') }
  }

  // Option 2: Twilio SMS Gateway
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID')
  const token = Deno.env.get('TWILIO_AUTH_TOKEN')
  const from = Deno.env.get('TWILIO_FROM_NUMBER')
  if (sid && token && from) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + btoa(`${sid}:${token}`),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: e164, From: from, Body: body.slice(0, 320) }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        ok: false as const,
        unconfigured: false,
        error: String(json?.message || `Twilio HTTP ${res.status}`),
      }
    }
    return { ok: true as const, ref: String(json?.sid || 'twilio-ok') }
  }

  return {
    ok: false as const,
    unconfigured: true,
    error: 'No SMS provider configured (set Notify.lk or Twilio secrets)',
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 })
  }

  const expectedSecret = Deno.env.get('WEBHOOK_SECRET')
  if (expectedSecret && req.headers.get('x-dmeas-webhook-secret') !== expectedSecret) {
    return new Response('Unauthorized', { status: 401 })
  }

  const payload = (await req.json().catch(() => null)) as WebhookPayload | null
  const table = payload?.table
  const record = payload?.record
  const id = Number(record?.id || 0)

  if (payload?.schema !== 'dmeas' || !record || !id) {
    return Response.json({ ignored: true }, { status: 200 })
  }

  if (table === 'email_outbox') {
    const email = String(record.email || '').trim()
    const subject = String(record.subject || 'DMEAS Emergency Alert')
    const body = String(record.body || '')
    const result = await sendEmail(email, subject, body)
    if (result.ok) {
      await markDelivery('email_outbox', id, 'sent', result.ref, null)
      return Response.json({ delivered: true, channel: 'email', ref: result.ref })
    }
    await markDelivery(
      'email_outbox',
      id,
      result.unconfigured ? 'queued_no_provider' : 'failed',
      null,
      result.error,
    )
    return Response.json({ delivered: false, channel: 'email', error: result.error })
  }

  if (table === 'sms') {
    const phone = String(record.phone || '').trim()
    const body = String(record.body || '')
    const result = await sendSms(phone, body)
    if (result.ok) {
      await markDelivery('sms', id, 'sent', result.ref, null)
      return Response.json({ delivered: true, channel: 'sms', ref: result.ref })
    }
    await markDelivery(
      'sms',
      id,
      result.unconfigured ? 'queued_no_provider' : 'failed',
      null,
      result.error,
    )
    return Response.json({ delivered: false, channel: 'sms', error: result.error })
  }

  return Response.json({ ignored: true, table }, { status: 200 })
})