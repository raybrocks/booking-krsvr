import React from 'react';
import localFont from 'next/font/local';

const cormorant = localFont({
  src: [
    {
      path: '../../assets/fonts/CormorantGaramond-SemiBold.ttf',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../../assets/fonts/CormorantGaramond-Italic.ttf',
      weight: '600',
      style: 'italic',
    },
  ],
  variable: '--font-gift-serif',
  display: 'swap',
});

export default function GiftCardLayout({ children }: { children: React.ReactNode }) {
  return <div className={cormorant.variable}>{children}</div>;
}
