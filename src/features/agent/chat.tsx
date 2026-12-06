"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls, type ToolUIPart } from "ai";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import type { Kit } from "@/core/kit";
import { ConceptPicker, type PickableConcept } from "./concept-picker";
import { KitCard } from "./kit-card";
import type { AgentMessage } from "./tools";

const LABELS: Record<string, string> = {
  updateBrandKit: "Update the brand kit",
  setBrief: "Save the campaign focus",
  findProducts: "Search the catalog",
  proposeConcepts: "Add concepts to the canvas",
  discardConcepts: "Remove concepts",
  generateAds: "Start generating ads",
  regenerateAd: "Start a new version",
  editCopy: "Update the copy",
};

function ToolStep({ part }: { part: ToolUIPart }) {
  const label = LABELS[part.type.slice(5)] ?? part.type.slice(5);
  const done = part.state === "output-available";
  const failed = part.state === "output-error";
  return (
    <p className={`my-1 flex items-center gap-2 text-xs ${failed ? "text-red-800" : "text-subtle"}`}>
      <span className={`size-1.5 rounded-full ${failed ? "bg-red-700" : done ? "bg-emerald-600" : "animate-pulse bg-signal"}`} />
      {failed ? `Couldn't ${label.toLowerCase()}: ${part.errorText}` : label}
    </p>
  );
}

interface Props {
  campaignId: string;
  initialMessages: AgentMessage[];
  kit: Partial<Kit>;
  concepts: PickableConcept[];
}

export function CampaignChat({ campaignId, initialMessages, kit, concepts }: Props) {
  const router = useRouter();
  const [text, setText] = useState("");
  const { messages, sendMessage, addToolOutput, status, stop, error } = useChat<AgentMessage>({
    id: campaignId,
    messages: initialMessages,
    transport: new DefaultChatTransport({ api: "/api/agent", prepareSendMessagesRequest: ({ id, messages }) => ({ body: { id, messages } }) }),
    // A card answer completes the pending askUser call, which resumes the agent.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onFinish: () => router.refresh(),
  });
  const last = messages.at(-1);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent>
          {messages.map((m) => (
            <Message from={m.role} key={m.id}>
              <MessageContent>
                {m.parts.map((part, i) => {
                  if (part.type === "text") return <MessageResponse key={i}>{part.text}</MessageResponse>;
                  if (part.type === "tool-askUser") {
                    if (part.state === "input-streaming") return null;
                    const open = part.state === "input-available" && m === last && status === "ready";
                    const onDone = (output: string) => addToolOutput({ tool: "askUser", toolCallId: part.toolCallId, output });
                    return part.input?.kind === "confirmKit" ? (
                      <KitCard key={i} campaignId={campaignId} kit={kit} open={open} onDone={onDone} />
                    ) : (
                      <ConceptPicker key={i} campaignId={campaignId} concepts={concepts} open={open} onDone={onDone} />
                    );
                  }
                  if (part.type.startsWith("tool-")) return <ToolStep key={i} part={part as ToolUIPart} />;
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <p className="animate-pulse text-sm text-subtle">Thinking…</p>}
          {error && <p className="text-sm text-red-800">Something went wrong. Send your message again.</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <PromptInput
        className="mt-3"
        onSubmit={({ text }) => {
          if (!text.trim()) return;
          sendMessage({ text });
          setText("");
        }}
      >
        <PromptInputBody>
          <PromptInputTextarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask for changes, more ideas, a new angle…" />
        </PromptInputBody>
        <PromptInputFooter className="justify-end">
          <PromptInputSubmit status={status} onStop={stop} disabled={!text.trim() && status === "ready"} />
        </PromptInputFooter>
      </PromptInput>
    </div>
  );
}
