import { useEffect } from 'react';
import { CalendlyEmbed } from '../components/CalendlyEmbed';
import { ScrollingBanner } from '../components/ScrollingBanner';
import { ReviewsBanner } from '../components/ReviewsBanner';
import { googleReviews } from '../data/googleReviews';
import { bookingCopy } from '../data/copy';
import { menTestimonials, womenTestimonials } from '../data/assets';
import { trackCompleteRegistrationPixel } from '../lib/metaPixel';
import {
  consumePendingLeadEventId,
  storedApplicantIsFinancialDq,
} from '../lib/conversionTracking';
import '../components/FunnelShell.css';
import './BookingPage.css';

export function BookingPage() {
  useEffect(() => {
    // One CompleteRegistration for a qualified submit. Direct visit / refresh has no pending id.
    const leadEventId = consumePendingLeadEventId();
    if (leadEventId && !storedApplicantIsFinancialDq()) {
      // The form already sent the CAPI event with this id. Pixel only here.
      trackCompleteRegistrationPixel(leadEventId);
    }
  }, []);

  const { education } = bookingCopy;

  return (
    <main className="page-main">
      <div className="container">
        <header className="booking-page-header">
          <h1 className="booking-page-headline">
            <span className="booking-page-congrats">{bookingCopy.congratsLabel}</span>
            <span className="booking-page-title">{bookingCopy.headline}</span>
          </h1>
        </header>

        <section className="booking-education" aria-labelledby="booking-education-title">
          <h2 id="booking-education-title" className="booking-education-headline">
            {education.headline}
          </h2>
          <p className="booking-education-subhead">{education.subhead}</p>
          <ul className="booking-education-points">
            {education.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p className="booking-education-note">{education.note}</p>
          <a href="#booking-calendar" className="booking-education-cta">
            {education.cta}
          </a>
        </section>

        <div id="booking-calendar">
          <CalendlyEmbed />
        </div>
      </div>
      <section className="booking-banners" aria-label="Client transformations">
        <ReviewsBanner reviews={googleReviews} direction="right" />
        <ScrollingBanner testimonials={menTestimonials} direction="left" />
        <ScrollingBanner testimonials={womenTestimonials} direction="right" />
      </section>
    </main>
  );
}
