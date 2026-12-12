# org-webhook (Supabase Database Webhook Receiver)

Endpoint URL:
`https://fhcklsosfgboqrjetdch.supabase.co/functions/v1/org-webhook?org=org-a`
(Use `?org=org-a`, `?org=org-b`, or `?org=org-c` for Org 1, 2, or 3.)

Required Edge Function Secret on your Super Admin project (`fhcklsosfgboqrjetdch`):
- `ORG_WEBHOOK_SECRET` (set any strong random secret string in Project Settings -> Edge Functions -> Secrets)

In each external Org's Supabase Dashboard (**Database -> Webhooks -> Create a new hook**):
- **Table:** `orders` (and optionally `products` and `customers`)
- **Events:** `Insert`, `Update`
- **Method:** `POST`
- **URL:** `https://fhcklsosfgboqrjetdch.supabase.co/functions/v1/org-webhook?org=org-a`
- **HTTP Headers:**
  - `Content-Type: application/json`
  - `x-webhook-secret: <YOUR_ORG_WEBHOOK_SECRET>`
