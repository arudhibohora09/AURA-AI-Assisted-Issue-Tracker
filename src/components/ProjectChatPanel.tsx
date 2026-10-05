import { useProjectChat } from '@/hooks/useProjectChat';
import type { ChatMember, ChatMessage } from '@/hooks/useProjectChat';
import ChatMessageList from '@/components/ChatMessageList';
import ChatComposer from '@/components/ChatComposer';
import { COLORS } from '@/lib/theme';

type Props = {
  projectSlug: string;
  initialMessages: ChatMessage[];
  members: ChatMember[];
  compact?: boolean;
  onIncoming?: (message: ChatMessage) => void;
};

export default function ProjectChatPanel({ projectSlug, initialMessages, members, compact, onIncoming }: Props) {
  const { messages, sending, error, sendText, sendAttachment } = useProjectChat({
    projectSlug,
    initialMessages,
    onIncoming,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {error && (
        <p style={{ color: COLORS.danger, fontSize: 12, padding: '6px 12px', margin: 0 }}>{error}</p>
      )}
      <ChatMessageList messages={messages} members={members} compact={compact} />
      <ChatComposer members={members} sending={sending} compact={compact} onSendText={sendText} onSendAttachment={sendAttachment} />
    </div>
  );
}
