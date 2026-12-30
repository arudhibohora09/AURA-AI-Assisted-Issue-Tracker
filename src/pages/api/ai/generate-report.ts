import type { NextApiRequest, NextApiResponse } from 'next';
import { AI_MODEL, AI_VISION_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import { getCurrentUser } from '@/lib/auth';
import { BUG_REPORT_SYSTEM_PROMPT, SCREENSHOT_ADDENDUM, buildBugReportUserPrompt, bugReportResponseFormat, parseBugReport } from '@/lib/ai/bugReportPrompt';

// Screenshots arrive as small JPEG data URLs (the form shrinks them first), at most three.
export const config = { api: { bodyParser: { sizeLimit: '12mb' } } };

const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 4 * 1024 * 1024;
const IMAGE_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  if (!isOpenAiConfigured) {
    return res.status(500).json({ error: 'OPENAI_API_KEY is not configured' });
  }

  const { title, stepsToReproduce, taskType, images } = req.body ?? {};
  const steps = typeof stepsToReproduce === 'string' ? stepsToReproduce : '';
  let imageUrls: string[] = [];
  if (images !== undefined) {
    if (!Array.isArray(images) || images.length > MAX_IMAGES || !images.every((i) => typeof i === 'string' && i.length <= MAX_IMAGE_CHARS && IMAGE_URL.test(i))) {
      return res.status(400).json({ error: `Attach up to ${MAX_IMAGES} PNG, JPEG or WebP screenshots` });
    }
    imageUrls = images;
  }
  if (!steps.trim() && imageUrls.length === 0) {
    return res.status(400).json({ error: 'Enter the steps to reproduce, or attach a screenshot' });
  }

  try {
    const client = getOpenAiClient();
    const withImages = imageUrls.length > 0;
    const userPrompt =
      `Type: ${taskType || 'BUG_FIXES'}\n` +
      buildBugReportUserPrompt({ steps, title, imageCount: imageUrls.length });

    const completion = await client.chat.completions.create({
      // Screenshots need a model that can see; text-only notes keep using the normal model.
      model: withImages ? AI_VISION_MODEL : AI_MODEL,
      temperature: withImages ? 0.2 : 0.3,
      max_tokens: withImages ? 1500 : 1100,
      response_format: bugReportResponseFormat(withImages),
      messages: [
        { role: 'system', content: withImages ? BUG_REPORT_SYSTEM_PROMPT + SCREENSHOT_ADDENDUM : BUG_REPORT_SYSTEM_PROMPT },
        {
          role: 'user',
          content: withImages
            ? [{ type: 'text' as const, text: userPrompt }, ...imageUrls.map((url) => ({ type: 'image_url' as const, image_url: { url } }))]
            : userPrompt,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content?.trim();
    if (!raw) {
      return res.status(500).json({ error: 'Model returned an empty response' });
    }

    const parsed = parseBugReport(raw);

    return res.status(200).json({
      title: parsed.title || title || 'Untitled ticket',
      report: parsed.report,
      severity: parsed.severity,
      priority: parsed.priority,
      reason: parsed.reason,
      // Only meaningful when screenshots were read.
      ...(withImages ? { issueKind: parsed.issueKind, whatIsShown: parsed.whatIsShown, findings: parsed.findings } : {}),
    });
  } catch (err) {
    console.error(err);
    if (imageUrls.length > 0 && err && typeof err === 'object' && 'status' in err && err.status === 404) {
      return res.status(500).json({ error: `The screenshot model "${AI_VISION_MODEL}" is not installed. Run: ollama pull ${AI_VISION_MODEL}. Or remove the screenshot and generate from the steps.` });
    }
    if (err && typeof err === 'object' && 'status' in err && err.status === 429) {
      return res.status(500).json({
        error: 'The OpenAI account behind this app has no credits remaining. Add credits at platform.openai.com/settings/organization/billing, then try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to generate report' });
  }
}
