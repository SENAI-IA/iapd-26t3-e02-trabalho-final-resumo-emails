import { useState } from "react";

export type SlackSendState = "sending" | "sent" | "error";

export type UseSlackSendReturn = {
  /** Estado de envio individual por emailId. */
  emailSlackState: Record<string, SlackSendState>;
  /** Envia um e-mail ao Slack. Chama onSentAt quando o servidor confirma o envio. */
  sendEmailToSlack: (emailId: string) => Promise<void>;
};

/**
 * Gerencia o estado de envio individual de e-mails ao Slack.
 * @param onSentAt - chamado com o timestamp retornado pela API quando o envio é confirmado.
 */
export function useSlackSend(onSentAt: (sentAt: string) => void): UseSlackSendReturn {
  const [emailSlackState, setEmailSlackState] = useState<Record<string, SlackSendState>>({});

  async function sendEmailToSlack(emailId: string) {
    setEmailSlackState((prev) => ({ ...prev, [emailId]: "sending" }));
    try {
      const res = await fetch("/api/slack/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "email", emailId }),
      });
      const body = (await res.json()) as { ok?: boolean; sentAt?: string };

      if (!res.ok) {
        setEmailSlackState((prev) => ({ ...prev, [emailId]: "error" }));
        return;
      }

      setEmailSlackState((prev) => ({ ...prev, [emailId]: "sent" }));
      if (body.sentAt) onSentAt(body.sentAt);
    } catch {
      setEmailSlackState((prev) => ({ ...prev, [emailId]: "error" }));
    }
  }

  return { emailSlackState, sendEmailToSlack };
}
