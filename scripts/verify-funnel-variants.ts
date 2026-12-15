import { readFileSync } from 'node:fs';
import {
  CAPI_EVENT_NAMES,
  META_DATASET_ID,
  capiSendingEnabled,
  isPublicEventSource,
  preferredClientIp,
  selectClientIp,
} from '../api/track-event/metaCapi';
import { facebookClickIdFromFbclid, facebookClickIdFromUrl } from '../src/lib/facebookClickId';
import { getCalendlyEmbedUrl } from '../src/lib/calendly';
import { FUNNEL_PATHS } from '../src/lib/funnelPaths';
import { META_PIXEL_ID, META_STANDARD_EVENTS } from '../src/lib/metaPixel';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const indexHtml = read('../index.html');
const metaCapiSource = read('../api/track-event/metaCapi.ts');
const appSource = read('../src/App.tsx');
const applicationFormSource = read('../src/components/ApplicationForm.tsx');
const bookingPageSource = read('../src/pages/BookingPage.tsx');
const postBookingSource = read('../src/pages/PostBookingPage.tsx');
const calendlySource = read('../src/components/CalendlyEmbed.tsx');
const vercelJson = JSON.parse(read('../vercel.json')) as {
  redirects?: Array<{ source: string; destination: string }>;
};

const NEW_PIXEL = '2246317486268690';
const OLD_PIXELS = ['1880087192677392', '3091081311239345'];

const embed = new URL(
  getCalendlyEmbedUrl({
    name: 'Jane Doe',
    email: 'jane@example.com',
    customAnswers: { a1: '+13105615995' },
  })
);

const srcFiles = [indexHtml, metaCapiSource, read('../src/lib/metaPixel.ts')];

const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const checks: Array<[string, boolean]> = [
  [
    'funnel paths',
    FUNNEL_PATHS.home === '/' &&
      FUNNEL_PATHS.male === '/male' &&
      FUNNEL_PATHS.female === '/female' &&
      FUNNEL_PATHS.booking === '/booking' &&
      FUNNEL_PATHS.postBooking === '/post-booking',
  ],
  ['one pixel id everywhere', META_PIXEL_ID === NEW_PIXEL && META_DATASET_ID === NEW_PIXEL],
  ['old pixels fully removed', OLD_PIXELS.every((id) => srcFiles.every((file) => !file.includes(id)))],
  [
    'index.html inits the new pixel once, behind the production flag',
    count(indexHtml, "fbq('init'") === 1 &&
      indexHtml.includes(`fbq('init', '${NEW_PIXEL}'`) &&
      indexHtml.includes('__META_TRACKING_ENABLED__') &&
      indexHtml.includes('if (window.__sneakitMetaTracking)'),
  ],
  [
    'no un-deduped events in index.html (PageView comes from the app with an event id)',
    !indexHtml.includes("fbq('track'") && !indexHtml.includes('facebook.com/tr?'),
  ],
  [
    'pixel and CAPI allow the same events, and only these',
    META_STANDARD_EVENTS.join() === CAPI_EVENT_NAMES.join() &&
      META_STANDARD_EVENTS.join() === 'PageView,CompleteRegistration,Schedule',
  ],
  [
    'CAPI sends only from production',
    capiSendingEnabled({ VERCEL_ENV: 'production' } as NodeJS.ProcessEnv) &&
      !capiSendingEnabled({ VERCEL_ENV: 'preview' } as NodeJS.ProcessEnv) &&
      !capiSendingEnabled({ VERCEL_ENV: 'development' } as NodeJS.ProcessEnv) &&
      !capiSendingEnabled({} as NodeJS.ProcessEnv),
  ],
  [
    'CAPI ignores local event sources',
    isPublicEventSource('https://sneak-it-in-fitness.vercel.app/booking') &&
      !isPublicEventSource('http://localhost:5173/booking') &&
      !isPublicEventSource('https://localhost/booking') &&
      !isPublicEventSource('https://127.0.0.1/') &&
      !isPublicEventSource('https://192.168.1.4/') &&
      !isPublicEventSource('https://mac.local/') &&
      !isPublicEventSource(undefined),
  ],
  ['CAPI never sends test_event_code', !metaCapiSource.includes('payload.test_event_code')],
  ['one server post per attempt (no beacon copy)', !read('../src/lib/metaPixel.ts').includes('sendBeacon')],
  [
    'CAPI sends full matching keys',
    [
      'userData.em',
      'userData.ph',
      'userData.fn',
      'userData.ln',
      'client_ip_address',
      'client_user_agent',
      'userData.fbp',
      'userData.fbc',
      'external_id',
    ].every((key) => metaCapiSource.includes(key)),
  ],
  [
    'opt-in: CompleteRegistration only for qualified applicants, one event id',
    applicationFormSource.includes('if (!isDisqualifiedLead(formData)) {') &&
      applicationFormSource.includes("sendServerConversion('CompleteRegistration', leadEventId, leadUser)") &&
      bookingPageSource.includes('trackCompleteRegistrationPixel(leadEventId)'),
  ],
  [
    'confirmation: Schedule once per booking, one event id',
    calendlySource.includes("beginBookingConversion('Schedule')") &&
      calendlySource.includes('if (bookedRef.current) return;') &&
      postBookingSource.includes('trackSchedulePixel(pending.eventId)') &&
      calendlySource.includes('sendServerConversion(pending.eventName, pending.eventId, userData)'),
  ],
  [
    '/schedule redirects to the main funnel',
    appSource.includes('path="schedule/*" element={<ScheduleRedirect />}') &&
      !appSource.includes('SimpleCheck') &&
      (vercelJson.redirects ?? []).some((r) => r.source === '/schedule' && r.destination === '/') &&
      (vercelJson.redirects ?? []).some((r) => r.source === '/schedule/:path*' && r.destination === '/:path*'),
  ],
  ['calendly url prefills name', embed.searchParams.get('name') === 'Jane Doe'],
  ['calendly url prefills email', embed.searchParams.get('email') === 'jane@example.com'],
  ['calendly url prefills phone as a1', embed.searchParams.get('a1') === '+13105615995'],
  [
    'click id uses the Meta fbc format',
    facebookClickIdFromFbclid('AbCdEf', 1554763741205) === 'fb.1.1554763741205.AbCdEf' &&
      facebookClickIdFromUrl('https://sneak-it-in-fitness.vercel.app/?fbclid=AbCdEf', 1554763741205) ===
        'fb.1.1554763741205.AbCdEf',
  ],
  [
    'client ip selection',
    selectClientIp(['203.0.113.5, 2606:4700:4700::1111']) === '2606:4700:4700::1111' &&
      selectClientIp(['[2606:4700:4700::1111]:443']) === '2606:4700:4700::1111' &&
      selectClientIp(['::ffff:203.0.113.9']) === '203.0.113.9' &&
      selectClientIp(['10.0.0.1', '203.0.113.8']) === '203.0.113.8' &&
      selectClientIp(['127.0.0.1', '::1']) === undefined &&
      preferredClientIp('2606:4700:4700::1111', '203.0.113.8') === '2606:4700:4700::1111' &&
      preferredClientIp('203.0.113.9', '203.0.113.8') === '203.0.113.8' &&
      preferredClientIp('::1', '203.0.113.8') === '203.0.113.8',
  ],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed += 1;
}

if (failed > 0) process.exit(1);
console.log('Funnel and Meta tracking verification passed.');
