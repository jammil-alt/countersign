// The answers Sloan offers on a setup item, as buttons under its answer (docs/agent-setup-plan.md
// §6, AS6; owner, 2026-11-30). What each says and sends comes from the API, read against the
// reader's own list (never the model's words). A click calls the item's own portal route as the
// person, marked `fromSloan`, so the item records it as theirs, "chosen in a chat with Sloan";
// "Someone else" opens the item on the list. For a seat that signs only the client admin's click
// counts: anyone else sees no buttons and is told so.
import {
  gettingStartedRoutes,
  type SetupOfferChoice,
  type SetupOfferView,
  setupRoutes,
} from "@countersign/core";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApiClient } from "../api/useApi";
import { useI18n } from "../i18n/i18n";
import { Button, ErrorNotice } from "../ui/primitives";
import { PORTAL_PATHS } from "./paths";

/** Sent on the window once an item is answered from the chat, so an open list reads it again. */
export const SETUP_ANSWERED_EVENT = "mezonas:setup-answered";

export function SetupOfferButtons({
  offer,
  messageId,
  onAnswered,
}: {
  offer: SetupOfferView;
  messageId: string;
  onAnswered: () => void;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  const label = (c: SetupOfferChoice): string => {
    const names = c.names.join(", ");
    switch (c.kind) {
      case "seat":
        if (c.backups === null) return names;
        return c.backups.length > 0
          ? t("sloanOffer.backup", { names, backups: c.backups.join(", ") })
          : t("sloanOffer.noBackup", { names });
      case "senders":
        return names;
      case "value":
        return c.value ?? "";
      case "confirm":
        return t("sloanOffer.yes");
      case "account":
        return t("sloanOffer.account", { account: c.value ?? "" });
      case "open":
        return offer.itemKind === "seat" || offer.itemKind === "senders"
          ? t("sloanOffer.someoneElse")
          : t("sloanOffer.somethingElse");
    }
  };

  async function choose(c: SetupOfferChoice, n: number) {
    const call = c.call;
    if (call.route === "open") {
      navigate(
        `${PORTAL_PATHS.agentSetup(offer.agentId)}?item=${encodeURIComponent(offer.itemId)}`,
      );
      return;
    }
    const fromSloan = { agentId: offer.agentId, itemId: offer.itemId, messageId };
    setBusy(n);
    setError(null);
    try {
      if (call.route === "seat") {
        await api.call(gettingStartedRoutes.portalSetupSeat, {
          params: { role: call.role },
          body: { ...call.body, fromSloan },
        });
      } else if (call.route === "item") {
        await api.call(setupRoutes.portalSetupItem, {
          params: { id: offer.agentId, itemId: call.itemId },
          body: { ...call.body, fromSloan },
        });
      } else if (call.route === "account") {
        await api.call(gettingStartedRoutes.portalSetupToolConfirm, {
          params: { connector: call.connector },
          body: { what: "account", fromSloan },
        });
      } else {
        await api.call(setupRoutes.portalAgentSetupSenders, {
          params: { id: offer.agentId, itemId: call.itemId },
          body: { ...call.body, fromSloan },
        });
      }
      window.dispatchEvent(
        new CustomEvent(SETUP_ANSWERED_EVENT, { detail: { agentId: offer.agentId } }),
      );
      onAnswered();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  if (offer.settled) {
    return (
      <p className="text-sm text-ink-muted" data-testid={`portal-sloan-offer-settled-${messageId}`}>
        {t("sloanOffer.settled")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid={`portal-sloan-offer-${messageId}`}>
      {offer.canChoose && offer.choices.length > 0 ? (
        <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">{t("sloanOffer.label")}</legend>
          {offer.choices.map((c, n) => (
            <Button
              key={JSON.stringify(c.call)}
              size="sm"
              variant={c.kind === "open" ? "ghost" : "secondary"}
              working={busy === n}
              disabled={busy !== null && busy !== n}
              onClick={() => void choose(c, n)}
              data-testid={`portal-sloan-offer-choice-${n}`}
            >
              {label(c)}
            </Button>
          ))}
        </fieldset>
      ) : null}
      {offer.canChoose ? null : (
        <p className="text-sm text-ink-muted" data-testid={`portal-sloan-offer-cant-${messageId}`}>
          {offer.adminOnly ? t("sloanOffer.adminOnly") : t("sloanOffer.readOnly")}
        </p>
      )}
      {error ? <ErrorNotice error={error} /> : null}
    </div>
  );
}
