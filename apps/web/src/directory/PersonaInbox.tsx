// A Sandbox persona's inbox (owner, 2026-11-30), on their card in the back office's directory:
// what the Sandbox's agents sent them, kept (never sent) or sent to the real persona, and what
// reached the real persona, newest first, each with its files and its run. Back office only, so in
// plain English as the other operator screens are; answering is Claude's (`opsPersonaReply`).

import { isMadeUpEmail, isMadeUpPhone } from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { isApiError } from "../api/client";
import { apiRoutes } from "../api/routes";
import { useApi } from "../api/useApi";
import { Loaded } from "../ui/page";
import { Badge, Button } from "../ui/primitives";
import { SkeletonRows } from "../ui/skeleton";

const VIA_WORDS = { kept: "Kept, not sent", sent: "Sent", real: "Received" } as const;
const CHANNEL_WORDS = { email: "Email", sms: "Text", whatsapp: "WhatsApp" } as const;

/** Whether a person is one of the Sandbox's made-up people. */
export function isPersona(p: {
  email?: string | null | undefined;
  phone?: string | null | undefined;
  whatsapp?: string | null | undefined;
}): boolean {
  return (
    (!!p.email && isMadeUpEmail(p.email)) ||
    (!!p.phone && isMadeUpPhone(p.phone)) ||
    (!!p.whatsapp && isMadeUpPhone(p.whatsapp))
  );
}

export function PersonaInbox({
  clientId,
  contactId,
  testId,
}: {
  clientId: string;
  contactId: string;
  testId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <Button
        size="sm"
        variant="link"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid={`${testId}-toggle`}
      >
        {open ? "Hide inbox" : "Inbox"}
      </Button>
      {open ? <Messages clientId={clientId} contactId={contactId} testId={testId} /> : null}
    </div>
  );
}

function Messages({
  clientId,
  contactId,
  testId,
}: {
  clientId: string;
  contactId: string;
  testId: string;
}) {
  const state = useApi(apiRoutes.opsPersonaInbox, {
    params: { id: clientId },
    query: { contact: contactId, limit: 30 },
  });
  // Made-up people outside the Sandbox have no inbox: their messages are never kept.
  if (isApiError(state.error) && state.error.code === "not_sandbox") {
    return <p className="mt-2 text-sm text-ink-muted">Only the Sandbox keeps an inbox.</p>;
  }
  return (
    <Loaded state={state} skeleton={<SkeletonRows rows={3} />}>
      {({ messages }) =>
        messages.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted" data-testid={`${testId}-empty`}>
            Nothing sent to them yet.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2" data-testid={testId}>
            {messages.map((m) => (
              <li
                key={m.id}
                className="rounded border border-line p-3"
                data-testid={`${testId}-${m.id}`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span>{new Date(m.at).toLocaleString()}</span>
                  <Badge>{CHANNEL_WORDS[m.channel]}</Badge>
                  <Badge>{VIA_WORDS[m.via]}</Badge>
                  {m.from ? <span>from {m.from}</span> : null}
                  {m.runId ? (
                    <Link className="underline" to={`/ops/runs/${m.runId}`}>
                      Its run
                    </Link>
                  ) : null}
                </div>
                {m.subject ? <p className="mt-1 font-medium text-ink">{m.subject}</p> : null}
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{m.text}</p>
                {m.attachments.length > 0 ? (
                  <p className="mt-1 text-xs text-ink-muted">
                    Attached: {m.attachments.map((a) => a.filename).join(", ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}
