import { clientIpv6, readClientIpv6 } from './clientIpv6';
import { facebookClickIdFromFbclid, fbcMatchesFbclid } from './facebookClickId';

/** The only Meta pixel on the site. Must match `fbq('init')` in index.html and META_DATASET_ID. */
export const META_PIXEL_ID = '2246317486268690';

const TRACK_EVENT_ENDPOINT = '/api/track-event';
const VISITOR_ID_KEY = 'sneakit-vid';

/** Contact fields used for Conversions API advanced matching (hashed server-side). */
export interface PixelUserData {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
}

/**
 * True only on the production deployment. index.html sets the flag from the
 * build (VERCEL_ENV=production) plus a hostname check, so local dev and preview
 * deployments never send browser or server events to Meta.
 */
export function metaTrackingEnabled(): boolean {
  return typeof window !== 'undefined' && window.__sneakitMetaTracking === true;
}

function fbqAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.fbq === 'function';
}

/** Generates a unique id shared by the browser and server event for deduplication. */
export function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

/** Same id the pixel was initialized with as external_id (set in index.html). */
function visitorId(): string | undefined {
  try {
    return localStorage.getItem(VISITOR_ID_KEY) || undefined;
  } catch {
    return undefined;
  }
}

const FBC_STORAGE_KEY = 'sneakit-fbc';

function readStoredClickId(): string | undefined {
  try {
    return sessionStorage.getItem(FBC_STORAGE_KEY) || undefined;
  } catch {
    return undefined;
  }
}

function storeClickId(fbc: string): void {
  try {
    sessionStorage.setItem(FBC_STORAGE_KEY, fbc);
  } catch {
    /* Storage can be blocked. The cookie still carries the click id. */
  }
  if (getCookie('_fbc') === fbc) return;
  document.cookie = `_fbc=${encodeURIComponent(fbc)}; path=/; max-age=7776000; SameSite=Lax`;
}

/**
 * Meta click id (`fbc`). Prefers the _fbc cookie, then the fbclid URL parameter,
 * so the first PageView carries the click id even before fbevents.js sets the cookie.
 */
function clickId(): string | undefined {
  if (typeof window === 'undefined') return undefined;

  const fbclid = new URLSearchParams(window.location.search).get('fbclid')?.trim();
  const cookieFbc = getCookie('_fbc');
  const storedFbc = readStoredClickId();
  const current = cookieFbc || storedFbc;

  if (fbclid && (!current || !fbcMatchesFbclid(current, fbclid))) {
    const fbc = facebookClickIdFromFbclid(fbclid);
    if (!fbc) return current;
    storeClickId(fbc);
    return fbc;
  }

  if (current) {
    storeClickId(current);
    return current;
  }

  return undefined;
}

/**
 * Meta standard events this site sends. Pixel `eventID` matches CAPI `event_id`.
 * CompleteRegistration = qualified application submitted (opt-in).
 * Schedule = Calendly call booked (confirmation page).
 */
export const META_STANDARD_EVENTS = ['PageView', 'CompleteRegistration', 'Schedule'] as const;

export type MetaStandardEvent = (typeof META_STANDARD_EVENTS)[number];

/**
 * Fires one event once: browser pixel and Conversions API, same event id.
 * Meta dedupes that pair. Callers must not track the same step from two pages.
 */
function trackEvent(eventName: MetaStandardEvent, userData?: PixelUserData, eventId?: string): void {
  if (!metaTrackingEnabled()) return;

  const resolvedEventId = eventId ?? generateEventId();
  const eventSourceUrl = window.location.href;

  if (fbqAvailable()) {
    window.fbq?.('trackSingle', META_PIXEL_ID, eventName, {}, { eventID: resolvedEventId });
  }

  sendServerEvent(eventName, resolvedEventId, eventSourceUrl, userData);
}

const CONVERSION_EVENTS = new Set<string>(['Schedule', 'CompleteRegistration']);
const CAPI_OUTBOX_KEY = 'sneakit-capi-outbox';

interface ServerEventPayload {
  eventName: string;
  eventId: string;
  eventSourceUrl?: string;
  userData?: PixelUserData & {
    fbp?: string;
    fbc?: string;
    clientIpAddress?: string;
    externalId?: string;
  };
}

function readOutbox(): ServerEventPayload[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(CAPI_OUTBOX_KEY) || '[]') as ServerEventPayload[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOutbox(items: ServerEventPayload[]): void {
  try {
    sessionStorage.setItem(CAPI_OUTBOX_KEY, JSON.stringify(items.slice(-20)));
  } catch {
    /* Storage can be blocked. The request below still sends. */
  }
}

function rememberServerEvent(payload: ServerEventPayload): void {
  if (!CONVERSION_EVENTS.has(payload.eventName)) return;
  const rest = readOutbox().filter(
    (item) => !(item.eventName === payload.eventName && item.eventId === payload.eventId)
  );
  writeOutbox([...rest, payload]);
}

function forgetServerEvent(eventName: string, eventId: string): void {
  writeOutbox(readOutbox().filter((item) => !(item.eventName === eventName && item.eventId === eventId)));
}

let retryArmed = false;

function armServerRetry(): void {
  if (retryArmed || typeof window === 'undefined') return;
  retryArmed = true;
  window.addEventListener('online', () => flushServerEvents());
}

/**
 * One POST per attempt. `keepalive` lets it finish after the page navigates,
 * so no separate beacon copy is needed. A failed post stays in the outbox and
 * is retried later with the same event id.
 */
function postServerEvent(payload: ServerEventPayload): void {
  const body = JSON.stringify(payload);

  const post = () =>
    fetch(TRACK_EVENT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    });

  const finish = (response: Response) => {
    if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429)) {
      forgetServerEvent(payload.eventName, payload.eventId);
      return;
    }
    throw new Error('capi');
  };

  void post()
    .then(finish)
    .catch(() => {
      void post().then(finish).catch(() => {
        /* Kept in the outbox. The next page or online event retries the same event id. */
      });
    });
}

function sendServerEvent(
  eventName: MetaStandardEvent,
  eventId: string,
  eventSourceUrl: string | undefined,
  userData?: PixelUserData
): void {
  if (typeof fetch === 'undefined') return;

  const payload: ServerEventPayload = {
    eventName,
    eventId,
    eventSourceUrl,
    userData: {
      ...userData,
      fbp: getCookie('_fbp'),
      fbc: clickId(),
      clientIpAddress: readClientIpv6(),
      externalId: visitorId(),
    },
  };

  // Same event_name + event_id on every attempt (beacon, fetch, retries).
  // Meta keeps one event per pair, and the pixel eventID matches it too.
  rememberServerEvent(payload);
  armServerRetry();
  postServerEvent(payload);
}

/** Retries conversion events whose server post never returned success. */
export function flushServerEvents(): void {
  if (!metaTrackingEnabled()) return;
  for (const payload of readOutbox()) {
    postServerEvent(payload);
  }
}

/** CAPI only. Used before navigation so a Schedule is not lost if the next page never paints. */
export function sendServerConversion(
  eventName: MetaStandardEvent,
  eventId: string,
  userData?: PixelUserData
): void {
  if (!metaTrackingEnabled()) return;
  sendServerEvent(eventName, eventId, window.location.href, userData);
}

/** Fires on every page/route view (browser + server). Waits briefly so CAPI can send IPv6. */
export function trackPageView(): void {
  if (!metaTrackingEnabled()) return;
  void clientIpv6().then(() => trackEvent('PageView'));
}

/**
 * Browser pixel only, for a step whose Conversions API event was already sent
 * (with this event id) on the page before. Sending CAPI again would be a repeat.
 */
function trackBrowserOnly(eventName: MetaStandardEvent, eventId: string): void {
  if (!metaTrackingEnabled() || !fbqAvailable()) return;
  window.fbq?.('trackSingle', META_PIXEL_ID, eventName, {}, { eventID: eventId });
}

/** Pixel half of the opt-in. The form already sent CAPI with this id. */
export function trackCompleteRegistrationPixel(eventId: string): void {
  trackBrowserOnly('CompleteRegistration', eventId);
}

/** Pixel half of the booking. CalendlyEmbed already sent CAPI with this id. */
export function trackSchedulePixel(eventId: string): void {
  trackBrowserOnly('Schedule', eventId);
}

/** Opt-in: a qualified visitor submitted the application form. */
export function trackCompleteRegistration(userData?: PixelUserData, eventId?: string): void {
  trackEvent('CompleteRegistration', userData, eventId);
}

/** Confirmation: the visitor booked a call in Calendly. */
export function trackSchedule(userData?: PixelUserData, eventId?: string): void {
  trackEvent('Schedule', userData, eventId);
}
