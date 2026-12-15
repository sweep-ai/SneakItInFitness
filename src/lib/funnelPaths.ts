export type BookingConversionEvent = 'Schedule';

export interface FunnelPaths {
  home: string;
  male: string;
  female: string;
  booking: string;
  postBooking: string;
}

/** The one funnel. The old /schedule pages redirect here (vercel.json + App.tsx). */
export const FUNNEL_PATHS: FunnelPaths = {
  home: '/',
  male: '/male',
  female: '/female',
  booking: '/booking',
  postBooking: '/post-booking',
};

export function useFunnelPaths(): FunnelPaths {
  return FUNNEL_PATHS;
}
