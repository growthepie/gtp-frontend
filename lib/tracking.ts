// lib/tracking.ts

import { track as vaTrack } from '@vercel/analytics'

/**
 * Check if user has granted cookie consent
 */
function hasGrantedConsent(): boolean {
  if (typeof document === 'undefined') return false
  const cookie = document.cookie.split('; ').find(row => row.startsWith('gtpCookieConsent='))
  return cookie ? cookie.split('=')[1] === 'true' : false
}

/**
 * Track an event to both VA & GA (via GTM dataLayer)
 */
export function track(
  event: string,
  params: Record<string, string | number | boolean | null>
): void {
  // Send to Vercel Analytics
  vaTrack(event, params)

  // Send to GTM dataLayer only if user has granted consent
  if (typeof window !== 'undefined' && window.dataLayer && hasGrantedConsent()) {
    window.dataLayer.push({
      event,
      ...params
    })
  }
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
  }
}

/**
 * Track an event to Vercel Analytics only. Vercel Analytics is cookieless and has no
 * persistent per-user identifier, so events can't be tied back to an individual visitor.
 * Use this for events whose params describe a user's personal choices (e.g. bookmarks),
 * which must not reach GA/GTM where they would be linked to a client id.
 */
export function trackAnonymous(
  event: string,
  params: Record<string, string | number | boolean | null>
): void {
  vaTrack(event, params)
}
