// The way in to an agent's setup list (docs/agent-setup-plan.md §5.1, AS5): a card on Home and an
// item at the top of the Inbox, "<agent> needs N things from you", for each agent being set up
// that needs something from this person, whether or not an intake is open; a first agent or a
// tenth. Both open "Get <agent> ready". Read from `GET /api/getting-started/agents`; loaded with
// the screen that shows it, only when it may show something.
import { setupRoutes } from "@countersign/core";
import { Link } from "react-router-dom";
import { useApi } from "../../../api/useApi";
import { useI18n } from "../../../i18n/i18n";
import { buttonClass, Card } from "../../../ui/primitives";
import { PORTAL_PATHS } from "../../paths";

export function AgentSetupCards({ place }: { place: "home" | "inbox" }) {
  const { t } = useI18n();
  const state = useApi(setupRoutes.portalAgentSetups);
  const lines = (state.data?.agents ?? []).filter((a) => a.needs > 0);
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-3" data-testid={`agent-setup-cards-${place}`}>
      {lines.map((a) => (
        <Card pad key={a.agentId} testId={`agent-setup-card-${a.agentId}`}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1">
              {place === "inbox" ? (
                <p className="eyebrow text-ink-muted">{t("agentSetup.card.eyebrow")}</p>
              ) : null}
              <h3 className="text-ink">
                {t("agentSetup.card.title", { count: a.needs, agent: a.name })}
              </h3>
              <p className="text-sm text-ink-muted">
                {[
                  a.about,
                  t("agentSetup.card.minutes", { count: Math.max(1, a.minutes) }),
                  a.lead ? t("agentSetup.card.lead", { name: a.lead.name }) : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            </div>
            <Link
              className={buttonClass("primary")}
              to={PORTAL_PATHS.agentSetup(a.agentId)}
              data-testid={`agent-setup-card-open-${a.agentId}`}
            >
              {t("agentSetup.card.open")}
            </Link>
          </div>
        </Card>
      ))}
    </div>
  );
}
