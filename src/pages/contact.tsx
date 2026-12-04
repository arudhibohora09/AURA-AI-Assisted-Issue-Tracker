import type { GetServerSideProps } from 'next';
import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { CONTACT_ADDRESS, CONTACT_EMAIL, CONTACT_HOURS, CONTACT_PHONE, CONTACT_RESPONSE_TIME } from '@/lib/theme';
import SiteLayout from '@/components/SiteLayout';
import s from '@/styles/landing.module.css';

type Props = { signedIn: boolean };

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  return { props: { signedIn: 'user' in session } };
};

const TOPICS = ['Book a demo', 'Pricing', 'Support', 'Partnership'];
const TEAM_SIZES = ['1–10 people', '11–50 people', '51–200 people', '200+ people'];

const FAQ: [string, string][] = [
  ['Does aura support Bikram Sambat (BS) dates?', 'Yes. Flip the AD | BS switch in the top bar and dates are shown and picked in BS, with Baisakh-to-Chaitra dropdowns. Everything is still stored in AD behind the scenes.'],
  ['Can our clients see our internal board?', 'No. Clients only see their own portal: their project, the concerns they raise and a private chat with your business development team. Developers never see client conversations.'],
  ['Do the AI features need OpenAI?', 'aura works with OpenAI or with a local Ollama server. If neither is configured, the AI features show a clear message and the rest of the app works as normal.'],
  ['Can we import our existing tickets from Excel?', 'Yes. Download the sprint template, fill it in and bulk-add the work to a sprint.'],
  ['Are deadline reminders sent by email?', 'Reminders appear in the notification bell inside aura, a set number of days before each deadline and again on the day itself.'],
  ['Who can create and run sprints?', 'Admins, project managers and project leads can create, start and complete sprints.'],
];

export default function Contact({ signedIn }: Props) {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The enquiry is saved as a lead for the business development team to follow up.
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: f.get('name'),
          email: f.get('email'),
          company: f.get('company'),
          teamSize: f.get('size'),
          topic,
          message: f.get('message'),
          website: f.get('website'),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please try again.');
        return;
      }
      form.reset();
      setSent(true);
    } catch {
      setError(`Network error. You can also email us at ${CONTACT_EMAIL}.`);
    } finally {
      setSending(false);
    }
  }

  return (
    <SiteLayout active="contact" signedIn={signedIn} title="Contact us | aura" description="Book a demo, ask about pricing or get help with your aura account.">
      <section className={s.pageHero} style={{ paddingBottom: 32 }}>
        <div className={s.wrap}>
          <div className={s.eyebrow}>Contact us</div>
          <h1 className={s.h1}>Let’s talk.</h1>
          <p className={s.sub}>Book a demo, ask about pricing or get help with your account. {CONTACT_RESPONSE_TIME ? ` We usually reply within ${CONTACT_RESPONSE_TIME}.` : ' We will get back to you as soon as we can.'}</p>
        </div>
      </section>

      <section style={{ paddingBottom: 72 }}>
        <div className={`${s.wrap} ${s.contactGrid}`}>
          <form className={s.formCard} onSubmit={submit}>
            <h2>Send us a message</h2>
            <div className={s.fields}>
              <label className={s.field}>Full name<input name="name" required placeholder="Your name" /></label>
              <label className={s.field}>Work email<input name="email" type="email" required placeholder="you@company.com" /></label>
              <label className={s.field}>Company<input name="company" placeholder="Company name" /></label>
            </div>
            <label className={s.field} style={{ maxWidth: 220 }}>
              Team size
              <select name="size" defaultValue={TEAM_SIZES[1]}>
                {TEAM_SIZES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>What can we help with?</div>
            <div className={s.topics}>
              {TOPICS.map((t) => (
                <button key={t} type="button" aria-pressed={topic === t} className={`${s.topic} ${topic === t ? s.topicOn : ''}`} onClick={() => setTopic(t)}>
                  {t}
                </button>
              ))}
            </div>
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }} />
            <label className={s.field}>
              Message
              <textarea name="message" required placeholder="Tell us about your team and what you’re hoping aura can do." />
            </label>
            <div className={s.formFoot}>
              <p>We’ll only use your details to reply.</p>
              <button type="submit" disabled={sending} className={`${s.btn} ${s.btnPrimary} ${s.btnLg}`}>{sending ? 'Sending…' : 'Send message →'}</button>
            </div>
            {sent && <div className={s.sent}>Thanks — your message has reached our team and we’ll be in touch soon.</div>}
            {error && <div className={s.sent} role="alert">{error}</div>}
          </form>

          <aside>
            <div className={s.reach}>
              <h3>Reach us directly</h3>
              <div className={s.reachRow}>Email<a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></div>
              {CONTACT_PHONE && <div className={s.reachRow}>Phone<b>{CONTACT_PHONE}</b></div>}
              {CONTACT_ADDRESS && <div className={s.reachRow}>Office<b>{CONTACT_ADDRESS}</b></div>}
              {CONTACT_HOURS && <div className={s.reachRow}>Hours<b>{CONTACT_HOURS}</b></div>}
            </div>
            <div className={s.sideCard}>
              <h3>Already a client?</h3>
              <p>Raise a concern or message your account manager from your portal.</p>
              <Link href="/business/login" className={`${s.btn} ${s.btnPrimary}`}>Client portal sign in</Link>
            </div>
            <div className={s.sideCard}>
              <h3>On the team?</h3>
              <p>Forgot your password? Ask your admin to reset it from the Users page.</p>
              <Link href="/login" className={`${s.btn} ${s.btnOutline}`}>Team sign in</Link>
            </div>
          </aside>
        </div>
      </section>

      <section className={`${s.section} ${s.whiteBand}`}>
        <div className={s.wrap}>
          <div className={s.faq}>
            <div className={s.eyebrow}>FAQ</div>
            <h2 className={s.h2}>Questions we hear a lot</h2>
            {FAQ.map(([q, a], i) => (
              <details key={q} className={s.faqItem} open={i === 0}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}
