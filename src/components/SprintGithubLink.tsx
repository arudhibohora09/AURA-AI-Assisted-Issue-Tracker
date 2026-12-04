import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { COLORS } from '@/lib/theme';
import { suggestPrefix, taskKey } from '@/lib/devKeys';

export type SprintGithubProject = {
  slug: string;
  name: string;
  keyPrefix: string | null;
  githubRepo: string | null;
  /** May this person set the ticket key and connect the repository (lead, project manager, admin)? */
  canManage: boolean;
};

async function post(slug: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/projects/${slug}/development`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

/**
 * Shown while planning a sprint: every ticket in the sprint gets a unique key (AURA-42) and GitHub moves a
 * ticket when that key appears in a branch, commit or pull request. Lets the person set the key and link the
 * repository right here when the project has not done so yet.
 */
export default function SprintGithubLink({ project }: { project: SprintGithubProject }) {
  const [prefix, setPrefix] = useState(project.keyPrefix);
  const [repo, setRepo] = useState(project.githubRepo);
  const [prefixInput, setPrefixInput] = useState(project.keyPrefix ?? suggestPrefix(project.name, new Set()));
  const [repoInput, setRepoInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A different project was chosen in the form.
  useEffect(() => {
    setPrefix(project.keyPrefix);
    setRepo(project.githubRepo);
    setPrefixInput(project.keyPrefix ?? suggestPrefix(project.name, new Set()));
    setRepoInput('');
    setError(null);
  }, [project.slug, project.keyPrefix, project.githubRepo, project.name]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  const connected = Boolean(prefix && repo);
  const devHref = `/projects/${project.slug}/development`;

  return (
    <fieldset style={boxStyle}>
      <legend style={{ fontSize: 13, color: '#444', padding: '0 6px' }}>GitHub for this sprint</legend>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: '#666' }}>
        Each ticket in the sprint gets its own unique key{prefix ? ` (${taskKey(prefix, 42)})` : ''}. Put it in a branch name, commit or pull request and GitHub moves the ticket through the sprint&apos;s stages by itself.
      </p>

      {error && <p style={{ margin: '0 0 8px', fontSize: 12, color: COLORS.danger }}>{error}</p>}

      <div style={rowStyle}>
        <span style={{ ...dotStyle, background: prefix ? COLORS.mint : '#f59e0b' }} />
        {prefix ? (
          <span style={{ fontSize: 13 }}>
            Ticket key: <b>{prefix}</b> <span style={{ color: '#888' }}>(tickets read {taskKey(prefix, 1)}, {taskKey(prefix, 2)}, …)</span>
          </span>
        ) : project.canManage ? (
          <>
            <span style={{ fontSize: 13 }}>Ticket key</span>
            <input style={smallInput} value={prefixInput} maxLength={10} onChange={(e) => setPrefixInput(e.target.value.toUpperCase())} placeholder="AURA" />
            <button
              type="button"
              style={smallButton}
              disabled={busy || !prefixInput}
              onClick={() => run(async () => setPrefix((await post(project.slug, { action: 'prefix', prefix: prefixInput })).keyPrefix))}
            >
              Save key
            </button>
          </>
        ) : (
          <span style={{ fontSize: 13, color: '#888' }}>No ticket key yet. Ask the project lead to set one.</span>
        )}
      </div>

      <div style={{ ...rowStyle, marginTop: 8 }}>
        <span style={{ ...dotStyle, background: repo ? COLORS.mint : '#f59e0b' }} />
        {repo ? (
          <span style={{ fontSize: 13 }}>
            Repository: <b>{repo}</b>
          </span>
        ) : project.canManage ? (
          <>
            <span style={{ fontSize: 13 }}>Repository</span>
            <input style={{ ...smallInput, width: 240 }} value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/name" />
            <button
              type="button"
              style={smallButton}
              disabled={busy || !repoInput.trim()}
              onClick={() => run(async () => setRepo((await post(project.slug, { action: 'connect', repo: repoInput })).githubRepo))}
            >
              Link repository
            </button>
          </>
        ) : (
          <span style={{ fontSize: 13, color: '#888' }}>Not linked to GitHub yet. Ask the project lead to connect it.</span>
        )}
      </div>

      <p style={{ margin: '8px 0 0', fontSize: 12, color: '#666' }}>
        {connected ? (
          <>
            Linked. If GitHub is not sending events yet, finish the webhook on the{' '}
            <Link href={devHref} style={{ color: COLORS.primaryDark }} target="_blank">
              Development page
            </Link>
            .
          </>
        ) : repo && !prefix ? (
          'Set the ticket key so GitHub can match branches and commits to tickets.'
        ) : (
          <>
            After linking, add the webhook on the{' '}
            <Link href={devHref} style={{ color: COLORS.primaryDark }} target="_blank">
              Development page
            </Link>{' '}
            so GitHub can report to aura.
          </>
        )}
      </p>
    </fieldset>
  );
}

const boxStyle: CSSProperties = { border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 12, margin: 0 };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const dotStyle: CSSProperties = { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 };
const smallInput: CSSProperties = { padding: '6px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, width: 110 };
const smallButton: CSSProperties = { padding: '6px 12px', borderRadius: 8, border: 'none', background: COLORS.primary, color: '#fff', cursor: 'pointer', font: 'inherit', fontSize: 12 };
