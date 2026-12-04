import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#BA0C2F" />
        {/* Error alerts: Sentry's loader script (set NEXT_PUBLIC_SENTRY_LOADER in Vercel). */}
        {process.env.NEXT_PUBLIC_SENTRY_LOADER && <script src={process.env.NEXT_PUBLIC_SENTRY_LOADER} crossOrigin="anonymous" />}
        {/* Visitor counts: Vercel Web Analytics (turn on in the Vercel project's Analytics tab). */}
        <script defer src="/_vercel/insights/script.js" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Oswald:wght@300;500&family=Merriweather+Sans:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
