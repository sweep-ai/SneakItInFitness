import type { GoogleReview } from '../data/googleReviews';
import './ScrollingBanner.css';
import './ReviewsBanner.css';

interface ReviewsBannerProps {
  reviews: GoogleReview[];
  direction?: 'left' | 'right';
}

const STAR_PATH =
  'M10 1.4l2.2 4.7 5.2.7-3.8 3.6.9 5.2L10 13.2 5.5 15.6l.9-5.2L2.6 6.8l5.2-.7L10 1.4z';

export function ReviewsBanner({ reviews, direction = 'left' }: ReviewsBannerProps) {
  if (reviews.length === 0) return null;
  const track = [...reviews, ...reviews];

  return (
    <div className="scrolling-banner reviews-banner" data-direction={direction} aria-label="Google reviews">
      <div className="scrolling-banner-track reviews-banner-track">
        {track.map((review, i) => (
          <article
            key={`${review.name}-${i}`}
            className="reviews-banner-card"
            aria-hidden={i >= reviews.length ? true : undefined}
          >
            <div className="reviews-banner-stars" aria-label={`${review.rating} out of 5 stars`}>
              {Array.from({ length: 5 }, (_, s) => (
                <svg
                  key={s}
                  className={`reviews-banner-star${s < review.rating ? '' : ' reviews-banner-star--empty'}`}
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                >
                  <path fill="currentColor" d={STAR_PATH} />
                </svg>
              ))}
            </div>
            <p className="reviews-banner-quote">“{review.quote}”</p>
            <p className="reviews-banner-meta">
              <span className="reviews-banner-name">{review.name}</span>
              <span className="reviews-banner-source">Google review</span>
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
