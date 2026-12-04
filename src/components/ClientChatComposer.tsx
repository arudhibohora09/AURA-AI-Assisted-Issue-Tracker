import ChatComposer from '@/components/ChatComposer';
import { CLIENT_COLORS } from '@/lib/theme';
import type { UploadKind } from '@/lib/chatFiles';

type Props = {
  mentionCandidates: { id: string; name: string }[];
  sending: boolean;
  compact?: boolean;
  onSendText: (body: string) => void;
  onSendAttachment: (kind: UploadKind, file: File | Blob, filename: string, caption?: string) => void;
};

/** The client conversation's message box: the shared composer, in the client portal colours. */
export default function ClientChatComposer({ mentionCandidates, sending, compact, onSendText, onSendAttachment }: Props) {
  return <ChatComposer members={mentionCandidates} sending={sending} compact={compact} accent={CLIENT_COLORS.primary} placeholder="Type a message…" onSendText={onSendText} onSendAttachment={onSendAttachment} />;
}
