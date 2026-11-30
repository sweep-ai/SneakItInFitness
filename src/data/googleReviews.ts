/**
 * Real Google reviews from the Swolekol LLC Google Business Profile.
 * Quotes are copied word for word; "…" marks where a long review was trimmed.
 * To add a review, append an entry. The banner duplicates the list for a seamless loop.
 */
export interface GoogleReview {
  name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  quote: string;
}

export const googleReviews: GoogleReview[] = [
  {
    name: 'Vanessa R.',
    rating: 5,
    quote:
      'Lost 29 pounds with Ari. He is honestly the only trainer i’ve ever had progress with. … He is more than a trainer.',
  },
  {
    name: 'Rachel R.',
    rating: 5,
    quote:
      'Ari is the best! He is knowledgeable, friendly, and supportive. … I lost around 35 pounds over my time with Ari, and I’ve continued to lose weight on my own using the same methods and new lifestyle habits!',
  },
  {
    name: 'Noah T.',
    rating: 5,
    quote:
      'His program helped change my mindset and create a more structured lifestyle. … I can confidently say that Ari helped build the foundation of who I am today.',
  },
  {
    name: 'Monique V.',
    rating: 5,
    quote:
      'Working with Ari and Jake for 6 months now. They have been amazing. … I would recommend this to anyone trying to change their body and fitness health',
  },
  {
    name: 'Josh S.',
    rating: 5,
    quote:
      'Ari will definitely get you to your health goals. … Between the weekly check ins and being available for any questions or concerns they will push you to your best.',
  },
];
