/// <reference types="astro/client" />
interface ImportMetaEnv {
  readonly PUBLIC_BOOKING_API_URL?: string
  readonly PUBLIC_PROMPTPAY_ID?: string
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string
}
interface Window {
  turnstile?: { reset: (selector?: string) => void }
}
