// Runs first in the Render build. Prints which settings are missing or look wrong, by NAME only (never values),
// so a failed deploy says exactly what to fix instead of a vague Prisma error.
const problems = [];
const warnings = [];

const url = process.env.DATABASE_URL;
if (!url || !url.trim()) {
  problems.push('DATABASE_URL is empty or missing. Add your Neon connection string under Environment, then redeploy.');
} else {
  if (/^\s|\s$/.test(url)) problems.push('DATABASE_URL has a space or line break at the start or end. Re-paste it without extra spaces.');
  if (/^["']|["']$/.test(url.trim())) problems.push('DATABASE_URL has quote marks around it. Remove the quotes.');
  if (!/^postgres(ql)?:\/\//.test(url.trim().replace(/^["']/, ''))) problems.push('DATABASE_URL must start with postgresql://');
  if (/@(localhost|127\.0\.0\.1|0\.0\.0\.0)[:/]/.test(url.trim())) problems.push('DATABASE_URL points at localhost, which is your own computer. Render cannot reach it. Use the Neon connection string (host ends in neon.tech).');
  if (/-pooler\./.test(url)) warnings.push('DATABASE_URL looks like the pooled Neon address (contains -pooler). Use the direct one: turn Connection pooling OFF in Neon, then copy again.');
  if (!/sslmode=require/.test(url)) warnings.push('DATABASE_URL does not end with ?sslmode=require (Neon needs it).');
}
if (!process.env.SESSION_SECRET) problems.push('SESSION_SECRET is missing.');
if (!process.env.INTERNAL_RELAY_SECRET) problems.push('INTERNAL_RELAY_SECRET is missing.');

for (const k of ['APP_URL', 'NEXT_PUBLIC_SOCKET_URL', 'SOCKET_INTERNAL_URL']) {
  const v = process.env[k];
  if (!v) warnings.push(`${k} is empty (set it to the service's real https:// URL).`);
  else if (/temp\.example\.com/.test(v)) warnings.push(`${k} still has the placeholder temp.example.com. Replace it with the real URL, then redeploy.`);
  else if (/\/$/.test(v)) warnings.push(`${k} ends with "/". Remove the trailing slash.`);
}
for (const k of ['BOOTSTRAP_ADMIN_PASSWORD', 'S3_BUCKET', 'S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
  if (!process.env[k]) warnings.push(`${k} is empty.`);
}

console.log('--- environment check (names only, no values) ---');
for (const w of warnings) console.log('WARNING:', w);
for (const p of problems) console.log('ERROR:  ', p);
if (problems.length) {
  console.log('Build stopped: fix the ERROR lines above under Environment, then use Manual Deploy.');
  process.exit(1);
}
console.log('Environment looks OK.');
