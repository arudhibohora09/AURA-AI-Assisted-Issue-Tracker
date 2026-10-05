import type { AppProps } from 'next/app';
import Head from 'next/head';
import '@/styles/globals.css';
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/theme';

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <title>{BRAND_NAME}</title>
        <meta name="description" content={`${BRAND_NAME}: ${BRAND_TAGLINE}`} />
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/site.webmanifest" />
        <meta property="og:title" content={BRAND_NAME} />
        <meta property="og:description" content={BRAND_TAGLINE} />
        <meta property="og:image" content="/aura-og-image-1200x630.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="theme-color" content="#5B4BFF" />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
