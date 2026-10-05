import { useClientChat } from '@/hooks/useClientChat';
import ClientChatMessageList from '@/components/ClientChatMessageList';
import ClientChatComposer from '@/components/ClientChatComposer';
import type { ClientChatMessage } from '@/lib/clientChat';

type Props = {
  initialMessages: ClientChatMessage[];
  mentionCandidates: { id: string; name: string }[];
  compact?: boolean;
  onIncoming?: (message: ClientChatMessage) => void;
};

export default function ClientChatPanel({ initialMessages, mentionCandidates, compact, onIncoming }: Props) {
  const { messages, sending, error, sendText, sendAttachment } = useClientChat(initialMessages, onIncoming);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {error && <p style={{ color: '#B91C1C', fontSize: 12, padding: '6px 12px', margin: 0 }}>{error}</p>}
      <ClientChatMessageList messages={messages} mentionCandidates={mentionCandidates} compact={compact} />
      <ClientChatComposer
        mentionCandidates={mentionCandidates}
        sending={sending}
        compact={compact}
        onSendText={sendText}
        onSendAttachment={sendAttachment}
      />
    </div>
  );
}
