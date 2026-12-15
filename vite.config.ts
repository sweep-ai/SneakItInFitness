import type { ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleTrackEventRequest } from './api/track-event/metaCapi.js';
import { handleSubmitApplicationRequest } from './api/submit-application/handler.js';
import { handleSimpleCheckWebhookRequest } from './api/simplecheck-webhook/handler.js';

function submitApplicationApi(): Plugin {
  return {
    name: 'submit-application-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== '/api/submit-application' || req.method !== 'POST') {
          next();
          return;
        }

        void handleSubmitApplicationRequest(req, res as ServerResponse);
      });
    },
  };
}

function trackEventApi(): Plugin {
  return {
    name: 'track-event-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== '/api/track-event' || req.method !== 'POST') {
          next();
          return;
        }

        void handleTrackEventRequest(req, res as ServerResponse);
      });
    },
  };
}

function simpleCheckWebhookApi(): Plugin {
  return {
    name: 'simplecheck-webhook-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Match with or without the ?token= query string.
        if (!req.url?.startsWith('/api/simplecheck-webhook') || req.method !== 'POST') {
          next();
          return;
        }

        void handleSimpleCheckWebhookRequest(req, res as ServerResponse);
      });
    },
  };
}

/**
 * Meta pixel + CAPI run only on the production deployment. Vercel sets
 * VERCEL_ENV=production for production builds; local dev, `vite build` on a
 * laptop and preview deployments get false, so they never send events.
 */
function metaTrackingFlag(): Plugin {
  const enabled = process.env.VERCEL_ENV === 'production';
  return {
    name: 'meta-tracking-flag',
    transformIndexHtml(html) {
      if (!html.includes('__META_TRACKING_ENABLED__')) {
        throw new Error('index.html is missing the __META_TRACKING_ENABLED__ placeholder');
      }
      return html.replaceAll('__META_TRACKING_ENABLED__', enabled ? 'true' : 'false');
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Expose env vars used by the dev-server middleware (loadEnv doesn't set process.env).
  process.env.META_CAPI_ACCESS_TOKEN = env.META_CAPI_ACCESS_TOKEN;
  process.env.ZAPIER_WEBHOOK = env.ZAPIER_WEBHOOK;
  process.env.GOOGLE_SHEET_WEBHOOK = env.GOOGLE_SHEET_WEBHOOK;
  process.env.GHL_INTEGRATION_TOKEN = env.GHL_INTEGRATION_TOKEN;
  process.env.GHL_LOCATION_ID = env.GHL_LOCATION_ID;
  for (const key of [
    'SIMPLECHECK_SIGNING_SECRET',
    'SIMPLECHECK_WEBHOOK_SECRET',
    'SIMPLECHECK_WEBHOOK_LOG_BODY',
    'SMSLOOP_URL',
    'SMSLOOP_SECRET',
    'SMSLOOP_SCENARIO',
  ]) {
    if (env[key]) process.env[key] = env[key];
  }

  return {
    plugins: [metaTrackingFlag(), react(), submitApplicationApi(), trackEventApi(), simpleCheckWebhookApi()],
    server: {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  };
});
