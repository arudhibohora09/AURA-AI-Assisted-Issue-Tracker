import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { useFormatDate } from '@/hooks/useCalendarMode';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import Avatar from '@/components/Avatar';
import PhotoUpload from '@/components/PhotoUpload';

type Props = {
  currentUser: { id: string; name: string; role: string };
  company: {
    id: string;
    companyName: string;
    phone: string | null;
    notes: string | null;
    logoUrl: string | null;
    createdAt: string;
    projectSlug: string;
    projectName: string;
  };
  contact: { id: string; name: string; email: string; avatarUrl: string | null; isActive: boolean };
  concernCount: number;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (session.user.role !== 'ADMIN') {
    return { redirect: { destination: '/business/team/leads', permanent: false } };
  }

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };

  const profile = await prisma.clientProfile.findUnique({ where: { id }, include: { user: true, project: true } });
  if (!profile) return { notFound: true };

  const concernCount = await prisma.clientConcern.count({ where: { clientUserId: profile.userId } });

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      company: {
        id: profile.id,
        companyName: profile.companyName,
        phone: profile.phone,
        notes: profile.notes,
        logoUrl: profile.logoUrl,
        createdAt: profile.createdAt.toISOString(),
        projectSlug: profile.project.slug,
        projectName: profile.project.name,
      },
      contact: { id: profile.user.id, name: profile.user.name, email: profile.user.email, avatarUrl: profile.user.avatarUrl, isActive: profile.user.isActive },
      concernCount,
    },
  };
};

export default function CompanyProfile({ currentUser, company, contact, concernCount }: Props) {
  const fmt = useFormatDate();
  const [logoUrl, setLogoUrl] = useState(company.logoUrl);
  const [contactAvatarUrl, setContactAvatarUrl] = useState(contact.avatarUrl);

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <Link href="/business/team/directory" style={{ color: COLORS.primary, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
        ← Business Directory
      </Link>

      <div style={{ ...cardStyle, display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <Avatar name={company.companyName} src={logoUrl} size={120} square />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, color: COLORS.ink, fontSize: 32 }}>{company.companyName}</h1>
          <dl style={detailsStyle}>
            <dt>Project</dt>
            <dd>
              <Link href={`/projects/${company.projectSlug}`}>{company.projectName}</Link>
            </dd>
            {company.phone && (
              <>
                <dt>Phone</dt>
                <dd>{company.phone}</dd>
              </>
            )}
            <dt>In directory since</dt>
            <dd>{fmt(company.createdAt.slice(0, 10))}</dd>
            <dt>Concerns raised</dt>
            <dd>{concernCount}</dd>
          </dl>
          {company.notes && <p style={{ fontSize: 13, color: '#4a4768', margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{company.notes}</p>}
          <div style={{ marginTop: 12 }}>
            <PhotoUpload target="company" id={company.id} hasPhoto={Boolean(logoUrl)} label="company logo" onChange={setLogoUrl} />
          </div>
        </div>
      </div>

      <section style={{ ...cardStyle, marginTop: 16, display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar name={contact.name} src={contactAvatarUrl} size={80} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ fontSize: 16, color: COLORS.ink, margin: 0 }}>Contact person</h2>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLORS.ink, marginTop: 4 }}>{contact.name}</div>
          <div style={{ fontSize: 13, color: '#6c68a0' }}>
            {contact.email} · Portal access {contact.isActive ? 'on' : 'off'}
          </div>
          <div style={{ marginTop: 10 }}>
            <PhotoUpload target="user" id={contact.id} hasPhoto={Boolean(contactAvatarUrl)} label="contact photo" onChange={setContactAvatarUrl} />
          </div>
        </div>
      </section>
    </BusinessTeamShell>
  );
}

const cardStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 22 };
const detailsStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', margin: '14px 0 0', fontSize: 13, color: '#4a4768' };
