import { useEffect, type ReactNode } from 'react';
import { VSLPlayer } from '../components/VSLPlayer';
import { PrepChecklist } from '../components/PrepChecklist';
import { FAQ } from '../components/FAQ';
import { ConfirmAppointment } from '../components/ConfirmAppointment';
import { RealClientStories } from '../components/RealClientStories';
import { postBookingCopy } from '../data/copy';
import { allClientStories } from '../data/assets';
import { trackSchedulePixel } from '../lib/metaPixel';
import { consumePendingBookingConversion } from '../lib/conversionTracking';
import './PostBookingPage.css';

interface PostBookingStepProps {
  label?: string;
  prompt: string;
  className?: string;
  children: ReactNode;
}

function PostBookingStep({ label, prompt, className, children }: PostBookingStepProps) {
  return (
    <section className={`post-booking-step-section${className ? ` ${className}` : ''}`}>
      {label ? <p className="post-booking-step">{label}</p> : null}
      <p className="post-booking-step-prompt">{prompt}</p>
      {children}
    </section>
  );
}

export function PostBookingPage() {
  const { steps } = postBookingCopy;

  useEffect(() => {
    // Confirmation page: one Schedule per Calendly booking. A direct visit or a
    // refresh has no pending id and sends nothing. The pixel uses the event id
    // CalendlyEmbed sent to CAPI, so Meta keeps one Schedule.
    const pending = consumePendingBookingConversion();
    if (!pending) return;
    // CalendlyEmbed already sent the CAPI event with this id. Pixel only here.
    trackSchedulePixel(pending.eventId);
  }, []);

  return (
    <main className="page-main">
      <div className="container">
        <header className="post-booking-intro">
          <h1 className="post-booking-headline">{postBookingCopy.headline}</h1>
          <p className="post-booking-subheader">
            <span className="post-booking-mandatory">{postBookingCopy.subheader.highlight}</span>
            {postBookingCopy.subheader.rest}
          </p>
          <p className="post-booking-step">{steps.intro.label}</p>
        </header>

        <section className="post-booking-preface" aria-label="Welcome video">
          <VSLPlayer placement="postBookingPreface" />
        </section>

        <PostBookingStep
          className="post-booking-step-section--above-fold"
          prompt={steps.intro.prompt}
        >
          <a
            className="post-booking-sms-btn"
            href={`sms:+${postBookingCopy.phoneNumber.replace(/\D/g, '')}&body=${encodeURIComponent(postBookingCopy.smsConfirm.body)}`}
          >
            {postBookingCopy.smsConfirm.button}
          </a>
        </PostBookingStep>

        <PostBookingStep label={steps.video.label} prompt={steps.video.prompt}>
          <VSLPlayer placement="postBooking" />
        </PostBookingStep>

        <PostBookingStep label={steps.confirm.label} prompt={steps.confirm.prompt}>
          <ConfirmAppointment />
        </PostBookingStep>

        <PostBookingStep label={steps.faq.label} prompt={steps.faq.prompt}>
          <FAQ hideTitle />
        </PostBookingStep>

        <PostBookingStep label={steps.prep.label} prompt={steps.prep.prompt}>
          <PrepChecklist hideTitle />
          <RealClientStories stories={allClientStories} />
        </PostBookingStep>
      </div>
    </main>
  );
}
