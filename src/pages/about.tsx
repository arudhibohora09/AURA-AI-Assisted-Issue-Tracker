import type { GetServerSideProps } from 'next';
import { requireUser } from '@/lib/auth';
import SiteLayout from '@/components/SiteLayout';
import s from '@/styles/landing.module.css';

type Props = { signedIn: boolean };

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  return { props: { signedIn: 'user' in session } };
};

const STATS: [string, string][] = [
  ['10', 'stages on the board, plus a Reverted lane'],
  ['9', 'work item types, from Story to Client Concern'],
  ['5', 'roles, from Admin to Client'],
  ['3', 'hand-off deadlines in every sprint'],
  ['2', 'calendars: AD and BS'],
];

const BELIEFS: [string, string][] = [
  ['Progress should be visible.', 'Progress bars and a board that shows every stage. If work is moving, you can see it.'],
  ['Hand-offs deserve deadlines.', 'Developer to QA, QA to department, then done. Each step gets its own date and reminder.'],
  ['Courtesy over locks.', 'We tell you when someone has a ticket open, so two people don’t do the same work. We never lock you out.'],
  ['Clients are part of the team.', 'Their own portal, a private line to your account manager, and concerns the business team turns into real tickets for the developers.'],
  ['Built for how Nepal keeps time.', 'Bikram Sambat isn’t an afterthought. Switch to BS and pick dates from Baisakh to Chaitra.'],
  ['AI that helps, never blocks.', 'AI drafts reports and spots duplicate bugs, but you always decide. Every suggestion can be dismissed.'],
];

export default function About({ signedIn }: Props) {
  return (
    <SiteLayout active="about" signedIn={signedIn} title="About us | aura" description="aura brings the board, the sprint, the bugs, the chat and the client into one place, so software teams can see their progress.">
      <section className={s.pageHero}>
        <div className={`${s.wrap} ${s.aboutHero}`}>
          <div>
            <div className={s.eyebrow}>About us</div>
            <h1 className={s.h1}>We’re building the project tool we wanted to use.</h1>
            <p className={s.sub}>aura brings the board, the sprint, the bugs, the chat and the client into one place, so software teams can see their progress instead of chasing it.</p>
          </div>
          <div className={s.halo} aria-hidden="true">
            <div className={s.haloCore}>progress you can feel.</div>
          </div>
        </div>
      </section>

      <section className={s.statBand}>
        <div className={`${s.wrap} ${s.stats}`}>
          {STATS.map(([n, label]) => (
            <div key={label} className={s.stat}>
              <b>{n}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={s.section}>
        <div className={`${s.wrap} ${s.story}`}>
          <div>
            <div className={s.eyebrow}>Our story</div>
            <h2 className={s.h2}>Why aura exists</h2>
          </div>
          <div>
            <p>Software teams juggle too many places: a board in one tool, deadlines in a spreadsheet, chat in another app and client requests buried in email. Work slips in the gaps between them, especially at hand-offs, when a developer passes work to QA or QA passes it back to the client.</p>
            <p>aura puts all of it in one app and makes progress something you can see: on the board, in the sprint’s progress bar and in the ring in our logo.</p>
            <div className={s.placeholder}>[Add your founding story here: when you started aura, who started it, and the moment that made you build it.]</div>
          </div>
        </div>
      </section>

      <section className={s.section} style={{ paddingTop: 0 }}>
        <div className={s.wrap}>
          <div className={s.eyebrow}>What we believe</div>
          <h2 className={s.h2}>Six ideas behind every screen.</h2>
          <div className={s.beliefs}>
            {BELIEFS.map(([title, text], i) => (
              <div key={title} className={s.belief}>
                <div className={s.num}>{String(i + 1).padStart(2, '0')}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}
