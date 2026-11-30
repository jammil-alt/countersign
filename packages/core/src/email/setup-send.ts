// Setup items sent to a colleague (docs/agent-setup-plan.md §7, AS7): the branded email, from the
// client's lead, written by code from the items' own words (`setupSendWords`, the same words the
// sender saw in the sheet), with the sender's note and one button to the colleague's own items.
// Written to the notifications outbox as `intake_reminder` (no new kind, so no migration).
// Nothing from the client file beyond names and the items' words.

import type { Locale } from "../i18n/locale";
import { ONBOARDING_WORDS } from "../i18n/onboarding";
import { type SetupSendWordsInput, setupSendWords } from "../setup/send";
import { type BrandedBlock, type RenderedEmail, renderBrandedEmail } from "./layout";

export interface SetupSendEmailInput extends SetupSendWordsInput {
  locale: Locale;
  lead: string | null;
  /** The colleague's items, full URL. */
  link: string;
  origin: string;
}

/** The email the colleague gets. */
export function renderSetupSendEmail(input: SetupSendEmailInput): RenderedEmail {
  const w = ONBOARDING_WORDS[input.locale];
  const words = setupSendWords(input);
  const lead = input.lead ?? "Mezonas";
  const blocks: BrandedBlock[] = [
    { kind: "paragraph", text: words.greeting },
    { kind: "paragraph", text: words.intro },
    ...words.lines.map((l): BrandedBlock => ({ kind: "paragraph", text: `· ${l}` })),
    ...(words.note
      ? [{ kind: "note", text: words.note.text, from: words.note.from } as BrandedBlock]
      : []),
    { kind: "button", label: words.button, href: input.link },
    { kind: "small", text: words.footer },
    { kind: "small", text: w.neverPassword },
  ];
  return renderBrandedEmail({
    locale: input.locale,
    subject: words.subject,
    preheader: words.intro,
    from: { name: lead, photoUrl: null, role: w.leadRole },
    origin: input.origin,
    blocks,
  });
}
