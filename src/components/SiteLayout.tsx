import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/theme';
import Logo from '@/components/Logo';
import s from '@/styles/landing.module.css';

export const DEMO_HREF = '/contact';

type Props = {
  active: 'home' | 'about' | 'contact';
  signedIn: boolean;
  title?: string;
  description: string;
  children: ReactNode;
};

/** Shared nav, footer and page frame for the public marketing pages. */
export default function SiteLayout({ active, signedIn, title, description, children }: Props) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  // Close the mobile menu after any navigation, including in-page #links.
  useEffect(() => {
    const close = () => setMenuOpen(false);
    router.events.on('routeChangeComplete', close);
    router.events.on('hashChangeComplete', close);
    return () => {
      router.events.off('routeChangeComplete', close);
      router.events.off('hashChangeComplete', close);
    };
  }, [router.events]);

  return (
    <div className={s.page} id="top">
      <Head>
        <title>{title ?? `${BRAND_NAME}: ${BRAND_TAGLINE}`}</title>
        <meta name="description" content={description} />
      </Head>

      <header className={s.nav}>
        <div className={`${s.wrap} ${s.navInner}`}>
          <Link href="/" aria-label="aura home">
            <Logo size={30} />
          </Link>
          <nav className={s.navLinks} aria-label="Primary">
            <Link href="/" className={active === 'home' ? s.active : undefined}>Home</Link>
            <Link href="/#features">Features</Link>
            <Link href="/about" className={active === 'about' ? s.active : undefined}>About us</Link>
            <Link href="/contact" className={active === 'contact' ? s.active : undefined}>Contact us</Link>
          </nav>
          <div className={s.navActions}>
            <button
              type="button"
              className={s.menuBtn}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span>
            </button>
            <Link href="/business/login" className={`${s.btn} ${s.btnOutline} ${s.hideSm}`}>
              Client portal
            </Link>
            {signedIn ? (
              <Link href="/projects" className={`${s.btn} ${s.btnPrimary}`}>
                Open app
              </Link>
            ) : (
              <>
                <Link href="/login" className={`${s.btn} ${s.btnOutline}`}>
                  Sign in
                </Link>
                <a href={DEMO_HREF} className={`${s.btn} ${s.btnPrimary} ${s.hideSm}`}>
                  Book a demo
                </a>
              </>
            )}
          </div>
        </div>
        {menuOpen && (
          <nav id="mobile-nav" className={s.mobileNav} aria-label="Mobile">
            <Link href="/" className={active === 'home' ? s.active : undefined}>Home</Link>
            <Link href="/#features">Features</Link>
            <Link href="/about" className={active === 'about' ? s.active : undefined}>About us</Link>
            <Link href="/contact" className={active === 'contact' ? s.active : undefined}>Contact us</Link>
            <Link href="/business/login">Client portal</Link>
          </nav>
        )}
      </header>

      <main>{children}</main>

      <footer className={s.footer}>
        <div className={s.wrap}>
          <div className={s.footGrid}>
            <div>
              <Logo size={28} tone="dark" />
              <p className={s.footNote}>Project management for software teams. {BRAND_TAGLINE.charAt(0).toUpperCase() + BRAND_TAGLINE.slice(1)}</p>
            </div>
            <div>
              <h4>Product</h4>
              <Link href="/#features">Features</Link>
              <Link href="/#sprints">Sprint planning</Link>
              <Link href="/#board">Bug tracking</Link>
              <Link href="/business/login">Client portal</Link>
            </div>
            <div>
              <h4>Company</h4>
              <Link href="/about">About us</Link>
              <Link href="/contact">Contact us</Link>
              <a href={DEMO_HREF}>Book a demo</a>
            </div>
            <div>
              <h4>Sign in</h4>
              <Link href="/login">Team sign in</Link>
              <Link href="/business/login">Client portal</Link>
            </div>
          </div>
          <div className={s.legal}>© {new Date().getFullYear()} aura. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}

/** Closing call-to-action band used at the bottom of marketing pages. */
export function CtaBand({ title, text }: { title: string; text: string }) {
  return (
    <section className={s.section} style={{ paddingTop: 0 }}>
      <div className={s.wrap}>
        <div className={s.ctaBox}>
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
          <div className={s.ctaActions}>
            <a href={DEMO_HREF} className={`${s.btn} ${s.btnMint} ${s.btnLg}`}>Book a demo</a>
            <Link href="/contact" className={`${s.btn} ${s.btnGhostLight} ${s.btnLg}`}>Contact us</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
