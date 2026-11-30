export interface ReviewRequestCopy {
  heading: string;
  paragraphs: string[];
  listIntro: string;
  bullets: Array<{ bold: string; rest: string }>;
  tripadvisorButton: string;
  googleButton: string;
}

export function getReviewRequestCopy(
  firstName: string,
  language: 'no' | 'en' = 'no'
): ReviewRequestCopy {
  const isEn = language === 'en';
  const safeName = firstName?.trim();

  if (isEn) {
    return {
      heading: `Hi ${safeName || 'there'}, thank you for visiting us!`,
      paragraphs: [
        'We hope you had a great experience with us at Lund in Kristiansand.',
        'Every month we draw a winner of 4 free tickets among everyone who leaves a review.',
        'If you fill out both Tripadvisor and Google Maps, you double your chances of winning. If several people in your group fill it out, your chances increase even further.',
      ],
      listIntro: 'To make a review helpful for the next visitor, you should at a minimum mention:',
      bullets: [
        { bold: 'Who', rest: ' you travelled/visited with (friends, colleagues, family)' },
        { bold: 'Occasion', rest: ' (rainy day, bachelor/bachelorette party, team building, etc.)' },
        { bold: 'What', rest: ' you tried' },
      ],
      tripadvisorButton: 'Review us on Tripadvisor',
      googleButton: 'Write a review on Google',
    };
  }

  return {
    heading: `Hei ${safeName || 'deg'}, takk for besøket!`,
    paragraphs: [
      'Vi håper dere hadde en fin opplevelse hos oss på Lund i Kristiansand.',
      'Hver måned trekker vi en vinner av 4 gratisbilletter blant dem som legger igjen en omtale.',
      'Fyller du ut både Tripadvisor og Google Maps, har du dermed dobbel vinnersjanse. Er dere flere i gruppen som fyller ut, får dere også enda større sjanse.',
    ],
    listIntro: 'For at en anmeldelse skal være nyttig for nestemann bør man minimum nevne:',
    bullets: [
      { bold: 'Hvem', rest: ' du reiste sammen med (vennegjeng, kollegaer, familie)' },
      { bold: 'Anledning', rest: ' (regnværsdag, utdrikningslag, teambuilding etc.)' },
      { bold: 'Hva', rest: ' dere prøvde' },
    ],
    tripadvisorButton: 'Legg igjen vurdering på Tripadvisor',
    googleButton: 'Skriv en anmeldelse på Google',
  };
}
