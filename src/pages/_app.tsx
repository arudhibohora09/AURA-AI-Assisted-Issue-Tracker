import type { AppProps } from 'next/app';
import Head from 'next/head';
import '@/styles/globals.css';
import { BRAND_NAME } from '@/lib/theme';

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <title>{BRAND_NAME}</title>
      </Head>
      <Component {...pageProps} />
    </>
  );
}
