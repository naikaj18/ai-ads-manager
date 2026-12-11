"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type ToolUIPart } from "ai";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputBody, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { explain } from "@/core/errors";
import type { AgentMessage } from "./tools";

const LABELS: Record<string, string> = { reviseAd: "Start a new version", editCopy: "Update the copy", setBackground: "Switch the background", setFormat: "Change the format", matchStyle: "Match the style", applyLook: "Apply the look" };
const CHIPS = ["More premium", "Bolder colors", "Shorter copy"];

function ToolStep({ part }: { part: ToolUIPart }) {
  const label = LABELS[part.type.slice(5)] ?? part.type.slice(5);
  const failed = part.state === "output-error";
  return (
    <p className={`my-1 flex items-center gap-2 text-xs ${failed ? "text-red-800" : "text-subtle"}`}>
      <span className={`size-1.5 rounded-full ${failed ? "bg-red-700" : part.state === "output-available" ? "bg-ok" : "animate-pulse bg-signal"}`} />
      {failed ? `Couldn't ${label.toLowerCase()}: ${part.errorText}` : label}
    </p>
  );
}

interface Props {
  campaignId: string;
  initialMessages: AgentMessage[];
  intro: string;
  steps: { label: string; done: boolean }[];
}

/** The agent beside the work: what it did, then a chat that revises the ads. The ads keep most of the screen. */
export function CreativeDirector({ campaignId, initialMessages, intro, steps }: Props) {
  const router = useRouter();
  const [text, setText] = useState("");
  const { messages, sendMessage, status, stop, error } = useChat<AgentMessage>({
    id: campaignId,
    messages: initialMessages,
    transport: new DefaultChatTransport({ api: "/api/agent", prepareSendMessagesRequest: ({ id, messages }) => ({ body: { id, messages } }) }),
    onFinish: () => router.refresh(),
  });
  // A failed message leaves the chat in "error": the marketer can still send again.
  const idle = status === "ready" || status === "error";
  const send = (t: string) => {
    if (!t.trim() || !idle) return;
    sendMessage({ text: t });
    setText("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="space-y-4">
        <h2 className="badge">Creative director</h2>
        <ul className="space-y-1.5 text-sm">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              {s.done ? <Check className="size-3.5 text-ok" aria-label="done" /> : <span className="mx-0.5 size-2.5 animate-pulse rounded-full bg-signal" />}
              {s.label}
            </li>
          ))}
        </ul>
        <p className="leading-relaxed">{intro}</p>
      </div>
      <Conversation className="min-h-0 flex-1 border-t border-line">
        <ConversationContent className="px-0">
          {messages.map((m) => (
            <Message from={m.role} key={m.id}>
              <MessageContent>
                {m.parts.map((part, i) => {
                  if (part.type === "text") return <MessageResponse key={i}>{part.text}</MessageResponse>;
                  if (part.type.startsWith("tool-")) return <ToolStep key={i} part={part as ToolUIPart} />;
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <p className="animate-pulse text-sm text-subtle">Thinking…</p>}
          {error && <p className="text-sm text-red-800">That message failed: {explain(error)} Send it again.</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="space-y-3">
        <p className="text-sm font-medium">What should we improve?</p>
        <div className="flex flex-wrap gap-2">
          {CHIPS.map((c) => (
            <button key={c} disabled={!idle} onClick={() => send(`${c} for all three ads.`)} className="rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-ink disabled:opacity-50">
              {c}
            </button>
          ))}
        </div>
        <PromptInput onSubmit={({ text }) => send(text)}>
          <PromptInputBody>
            <PromptInputTextarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Edit the ads with AI, e.g. change the background to something Christmassy" />
          </PromptInputBody>
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={status} onStop={stop} disabled={!text.trim() && idle} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
