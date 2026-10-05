import type { GetServerSideProps } from 'next';
import { requireUser } from '@/lib/auth';
import SiteLayout, { DEMO_HREF } from '@/components/SiteLayout';
import s from '@/styles/landing.module.css';

type Props = { signedIn: boolean };

// Public home page. Signed-in staff see "Open app" instead of "Sign in".
export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  return { props: { signedIn: 'user' in session } };
};

const TAG: Record<string, { bg: string; fg: string }> = {
  Story: { bg: '#E3F9EF', fg: '#12805A' },
  Feature: { bg: '#E8E6FF', fg: '#4A3BE0' },
  'Bug Fix': { bg: '#FFEDD5', fg: '#B45309' },
  'Client Concern': { bg: '#FCE7F3', fg: '#BE185D' },
  'Change Request': { bg: '#FCE7F3', fg: '#BE185D' },
  Improvement: { bg: '#CCFBF1', fg: '#0F766E' },
};

function Tag({ name }: { name: string }) {
  const t = TAG[name];
  return (
    <span className={s.tag} style={{ background: t.bg, color: t.fg }}>
      {name}
    </span>
  );
}

function MockCard({ type, title, meta, extra }: { type: string; title: string; meta: string; extra?: string }) {
  return (
    <div className={s.card}>
      <Tag name={type} />
      <p>{title}</p>
      {extra && <span className={s.presence}>{extra}</span>}
      <div className={s.cardMeta}>{meta}</div>
    </div>
  );
}

function BoardMock() {
  return (
    <div className={s.mock} aria-hidden="true">
      <div className={s.mockBar}>
        <span className={s.mockTitle}>Website Redesign</span>
        <span className={s.mockSearch}>Search in this project</span>
        <span className={s.toggle}>
          <b className={s.toggleOn}>AD</b>
          <b>BS</b>
        </span>
      </div>
      <div className={s.sprintRow}>
        <span className={s.sprintTag}>Sprint 14 · Active</span>
        <span style={{ color: '#4a4768' }}>18 of 26 items · 42 of 60 points</span>
        <span className={s.milestone}>
          <b>Dev submission</b> · 9 Oct · 6 days
        </span>
        <span className={s.milestone}>
          <b>QA handover</b> · 12 Oct · 9 days
        </span>
        <span className={s.milestone}>
          <b>Sprint deadline</b> · 15 Oct · 12 days
        </span>
      </div>
      <div className={s.board}>
        <div className={s.col}>
          <div className={s.colHead}>
            <span>Backlog</span>
            <span>2</span>
          </div>
          <MockCard type="Story" title="Onboarding checklist for new clients" meta="5 pts" />
          <MockCard type="Change Request" title="Add Nepali to invoice templates" meta="3 pts" />
        </div>
        <div className={s.col}>
          <div className={s.colHead}>
            <span>Todo</span>
            <span>2</span>
          </div>
          <MockCard type="Feature" title="Export sprint report to Excel" meta="3 pts · 12 Oct" />
          <MockCard type="Improvement" title="BS date picker on ticket deadlines" meta="2 pts · 9 Oct" />
        </div>
        <div className={s.col}>
          <div className={s.colHead}>
            <span>In Progress</span>
            <span>2</span>
          </div>
          <MockCard type="Bug Fix" title="Login fails on Safari 17" meta="Severity: High · 6 Oct" extra="Sita has this open" />
          <MockCard type="Story" title="Checkout page redesign" meta="8 pts · 9 Oct" />
        </div>
        <div className={s.col}>
          <div className={s.colHead}>
            <span>QA Testing</span>
            <span>1</span>
          </div>
          <MockCard type="Client Concern" title="Invoice PDF is missing the logo" meta="Severity: Medium · 6 Oct" />
        </div>
        <div className={s.col}>
          <div className={s.colHead}>
            <span>Completed</span>
            <span style={{ color: '#12805a' }}>✓</span>
          </div>
          <MockCard type="Feature" title="Notify people on @mentions" meta="5 pts" />
          <MockCard type="Bug Fix" title="Duplicate emails on sign-up" meta="Severity: Low" />
        </div>
        <div className={s.col}>
          <div className={s.moreStages}>
            <b>+6 more stages</b>
            <span>Task Breakdown</span>
            <span>Testing in Development</span>
            <span>Ready for Staging</span>
            <span>Ready for Testing</span>
            <span>Verification</span>
            <span>Reverted lane</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function BurndownMock() {
  // Remaining points per day against a straight ideal line; purely illustrative.
  const actual = [60, 60, 56, 56, 50, 47, 47, 42, 40, 36, 34, 31];
  const x = (i: number, n: number) => 30 + (i / (n - 1)) * 330;
  const y = (v: number) => 20 + (1 - v / 60) * 110;
  const pts = actual.map((v, i) => `${x(i, 14)},${y(v)}`).join(' ');
  const ideal = `${x(0, 14)},${y(60)} ${x(13, 14)},${y(0)}`;
  return (
    <svg viewBox="0 0 380 160" style={{ width: '100%', height: 'auto' }} role="img" aria-label="Example burndown chart">
      <line x1="30" y1="130" x2="360" y2="130" stroke="#2e2a52" />
      <line x1="30" y1="20" x2="30" y2="130" stroke="#2e2a52" />
      <text x="24" y="24" fontSize="9" fill="#9d93ff" textAnchor="end">60</text>
      <text x="24" y="76" fontSize="9" fill="#9d93ff" textAnchor="end">30</text>
      <text x="24" y="132" fontSize="9" fill="#9d93ff" textAnchor="end">0</text>
      <text x="30" y="150" fontSize="9" fill="#9d93ff">Day 1</text>
      <text x="360" y="150" fontSize="9" fill="#9d93ff" textAnchor="end">Day 14</text>
      <polyline points={ideal} fill="none" stroke="#6c68a0" strokeWidth="1.5" strokeDasharray="4 4" />
      <polyline points={pts} fill="none" stroke="#3ddc97" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

export default function Landing({ signedIn }: Props) {
  return (
    <SiteLayout
      active="home"
      signedIn={signedIn}
      description="Project management for software teams: a board, sprints with real hand-off deadlines, bug tracking that spots duplicates, team chat and a client portal. With Bikram Sambat dates built in."
    >
        <section className={s.hero}>
          <div className={s.ring} aria-hidden="true" />
          <div className={s.wrap}>
            <span className={s.pill}>
              <i>✦</i> Project management for software teams
            </span>
            <h1 className={s.h1}>
              Progress you can <span className={s.accent}>feel.</span>
            </h1>
            <p className={s.sub}>One home for your board, sprints with real hand-off deadlines, bug tracking that spots duplicates, team chat and a client portal. With Bikram Sambat dates built in.</p>
            <div className={s.heroActions}>
              <a href={DEMO_HREF} className={`${s.btn} ${s.btnPrimary} ${s.btnLg}`}>
                Book a demo →
              </a>
              <a href="#features" className={`${s.btn} ${s.btnOutline} ${s.btnLg}`}>
                See all features
              </a>
            </div>
            <div className={s.checks}>
              <span>AD | BS calendar</span>
              <span>AI bug reports</span>
              <span>Excel import &amp; export</span>
            </div>
            <div style={{ marginTop: 48 }}>
              <BoardMock />
            </div>
          </div>
        </section>

        <section className={s.section} id="features">
          <div className={s.wrap}>
            <div className={s.eyebrow}>Why teams switch</div>
            <h2 className={s.h2}>Everything your team juggles, in one place.</h2>
            <p className={s.lead}>The work, the people and the dates stay together, from the first backlog idea to the client signing off.</p>

            <div className={s.grid3}>
              <article className={s.fcard}>
                <div className={s.visual}>
                  <div>
                    {['Backlog', 'Task Breakdown', 'Todo'].map((n) => <span key={n} className={s.stage}>{n}</span>)}
                    <span className={`${s.stage} ${s.stageOn}`}>In Progress</span>
                    {['Testing in Development', 'Ready for Staging', 'Ready for Testing', 'QA Testing', 'Verification'].map((n) => <span key={n} className={s.stage}>{n}</span>)}
                    <span className={`${s.stage} ${s.stageDone}`}>Completed</span>
                    <span className={s.stage}>Reverted</span>
                  </div>
                </div>
                <h3>A board that matches how you ship</h3>
                <p>Ten stages from Backlog to Completed, a Reverted lane for work that bounces back, and a nudge when someone already has a ticket open.</p>
                <a href="#features">Explore the board →</a>
              </article>

              <article className={s.fcard}>
                <div className={s.visual}>
                  <div className={s.rowline}><span>Dev submission</span><span>9 Oct · 6 days</span></div>
                  <div className={s.rowline}><span>QA handover</span><span>12 Oct · 9 days</span></div>
                  <div className={`${s.rowline} ${s.rowlineDark}`}><span>Sprint deadline</span><span>15 Oct · 12 days</span></div>
                </div>
                <h3>Sprints with real hand-offs</h3>
                <p>Every sprint has three dates in order. Developers, QA and leads each get a reminder before the ones that concern them.</p>
              </article>

              <article className={s.fcard}>
                <div className={s.visual}>
                  <div className={s.bubble} style={{ color: '#8a87a6' }}>Login button does nothing on Safari…</div>
                  <div className={s.warn}>
                    <b>This looks like ticket #123</b>
                    <br />“Login fails on Safari 17” · In Progress · High confidence
                  </div>
                </div>
                <h3>Bugs that find their twins</h3>
                <p>While someone types a bug, aura checks the project’s recent bug tickets and points out likely duplicates. It never blocks submitting.</p>
              </article>

              <article className={s.fcard}>
                <div className={s.visual}>
                  <div className={s.toggle} style={{ alignSelf: 'flex-start' }}>
                    <b className={s.toggleOn}>AD</b>
                    <b>BS</b>
                  </div>
                  <div className={s.bigDate}>15 Aswin 2083</div>
                  <div style={{ color: '#8a87a6' }}>Try the switch: every date follows it.</div>
                </div>
                <h3>AD | BS, your call</h3>
                <p>Show and pick dates in Bikram Sambat with Baisakh-to-Chaitra dropdowns. Everything is still stored safely in AD.</p>
              </article>

              <article className={s.fcard}>
                <div className={s.visual}>
                  <div className={s.bubble}><b>Priya</b> · Staging build is up, can QA start?</div>
                  <div className={`${s.bubble} ${s.bubbleMe}`}>@Rojina it’s all yours</div>
                  <div className={s.bubble} style={{ alignSelf: 'flex-start' }}>🎙 Voice note · 0:14</div>
                </div>
                <h3>Chat inside every project</h3>
                <p>A real-time group chat for each project’s team, with voice notes, attachments and @mentions that ping the right person.</p>
              </article>

              <article className={s.fcard}>
                <div className={s.visual}>
                  <div style={{ fontSize: 9, letterSpacing: '0.1em', color: '#8a87a6' }}>CLIENT PORTAL · RAISE A CONCERN</div>
                  <div className={s.bubble}>
                    <Tag name="Client Concern" />
                    <p style={{ margin: '6px 0 2px', fontWeight: 600 }}>Invoice PDF is missing the logo</p>
                    <span style={{ color: '#8a87a6' }}>Sent to your board · 1 Oct 2026</span>
                  </div>
                </div>
                <h3>A portal for your clients</h3>
                <p>Clients get their own login. Their concerns land on your board as tickets, and they can chat privately with your team.</p>
              </article>
            </div>
          </div>
        </section>

        <section className={`${s.section} ${s.dark}`} id="sprints">
          <div className={`${s.wrap} ${s.split}`}>
            <div>
              <div className={s.eyebrow}>Sprint planning</div>
              <h2 className={s.h2}>Sprints that actually hand off.</h2>
              <p className={s.lead} style={{ color: '#c9c5ee' }}>Work moves along a chain: developers submit to QA, QA hands over to the department, then the sprint ends. aura keeps every link of that chain on time.</p>
              <ul className={s.ticks}>
                <li>Three deadlines, checked to be in order and inside the sprint</li>
                <li>Reminders 1, 2, 3, 5 or 7 days before, each person’s choice</li>
                <li>A burndown chart against a dashed ideal line</li>
                <li>Bulk-add work from an Excel template</li>
              </ul>
            </div>
            <div className={s.panel}>
              <div className={s.panelHead}>
                <strong>Sprint 14<span className={s.badgeMint}>Active</span></strong>
                <span style={{ fontSize: 11, color: '#9d93ff' }}>Goal: ship the new checkout</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '14px 0 0' }}>
                <span className={s.darkChip}>Dev submission · 9 Oct · <b>6 days</b></span>
                <span className={s.darkChip}>QA handover · 12 Oct · <b>9 days</b></span>
                <span className={s.darkChip}>Sprint deadline · 15 Oct · <b>12 days</b></span>
              </div>
              <div className={s.bar}><i /></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#9d93ff', marginBottom: 14 }}>
                <span>18 of 26 items done</span>
                <span>42 of 60 points</span>
              </div>
              <div style={{ background: '#15132b', borderRadius: 12, padding: 12, border: '1px solid #2e2a52' }}>
                <div style={{ fontSize: 11, color: '#c9c5ee', marginBottom: 6 }}>Burndown · points remaining</div>
                <BurndownMock />
              </div>
            </div>
          </div>
        </section>

        <section className={s.section} id="ai">
          <div className={s.wrap}>
            <div className={s.aiTop}>
              <div>
                <div className={s.eyebrow}>AI helpers</div>
                <h2 className={s.h2}>AI for the boring parts.</h2>
              </div>
            </div>
            <div className={s.grid4}>
              {[
                ['✎', 'Bug reports from steps', 'Turn rough “steps to reproduce” into a structured bug report.'],
                ['≡', 'Ticket summaries', 'Catch up on a long ticket and its comments in a few lines.'],
                ['△', 'Triage & risk level', 'Get a suggested risk level for each new ticket.'],
                ['▦', 'Monthly & QA insight', 'A written summary of the month, in AD or BS, plus QA performance notes.'],
              ].map(([icon, title, text]) => (
                <div key={title} className={s.fcard}>
                  <div className={s.icon}>{icon}</div>
                  <h3 style={{ fontSize: 14 }}>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={s.section} style={{ paddingTop: 0 }}>
          <div className={s.wrap}>
            <div className={s.eyebrow}>Roles</div>
            <h2 className={s.h2}>The right access for everyone.</h2>
            <div className={s.roles}>
              <div className={s.role}><h3>Admin</h3><p>Everything, including users, the business directory and the client portal.</p></div>
              <div className={s.role}><h3>Project manager</h3><p>Runs sprints and project teams.</p></div>
              <div className={s.role}><h3>Developer &amp; QA</h3><p>The board, tickets, sprints and project chat.</p></div>
              <div className={`${s.role} ${s.roleMint}`}><h3>Sales / BD</h3><p>The same staff app, to follow client work.</p></div>
              <div className={`${s.role} ${s.roleInk}`}><h3>Client</h3><p>Only their own portal: their project, concerns and a private chat.</p></div>
            </div>
          </div>
        </section>
    </SiteLayout>
  );
}
