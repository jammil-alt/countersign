// The client page's Settings, Business hours and Channels (R8, docs/plan.md §1.86; ARCHITECTURE
// §10.14 "The Library and the client's settings"): what the portal shows the client, from the back
// office. Business hours and each person's hours are the client's own, so they are read-only here
// (`GET /api/ops/clients/:id/hours`); the client admin sets them in the portal. The account's
// channels are ours to set (`PUT /api/ops/clients/:id/channels`); an agent's own stay on the
// agent's page. Back-office words are English.
import { type ChannelLine, formatPhone } from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { isApiError } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
import { ChannelLines } from "../../channels/ChannelLines";
import { BusinessHoursCard, PersonHoursLine, PersonHoursSummary } from "../../hours/HoursParts";
import { ChannelsEditor } from "../../people/PeoplePanel";
import { AgentBadge, PersonBadge } from "../../ui/badges";
import { Field, TextInput } from "../../ui/forms";
import { Loaded, Section } from "../../ui/page";
import { Button, Card, Tag } from "../../ui/primitives";

/** Business hours and people's hours, read-only: the client admin changes them in the portal. */
export function ClientHoursSection({ clientId }: { clientId: string }) {
  const state = useApi(apiRoutes.opsClientHours, { params: { id: clientId } });
  return (
    <Section title="Business hours" testId="ops-client-settings-hours">
      <p className="text-sm text-ink-muted">
        Their admin sets these in the portal. Deadlines in business hours run on them.
      </p>
      <Loaded state={state}>
        {(data) => {
          // DECISION: only people with hours or away dates of their own are listed: everyone
          // else works the business's hours, and a client's contacts can run to thousands.
          const own = data.people.filter((p) => p.hours !== null);
          return (
            <div className="flex flex-col gap-6">
              <BusinessHoursCard
                data={data.business}
                title="Their week"
                zoneNote="The zone is the client's timezone, set under General."
                testId="ops-client-business-hours"
              />
              <Card
                flush
                title="People's own hours"
                meta={`${own.length} of ${data.people.length}`}
                testId="ops-client-people-hours"
              >
                {own.length === 0 ? (
                  <p className="ui-card__body text-sm text-ink-muted">
                    Everyone works the business's hours, and nobody is away.
                  </p>
                ) : (
                  <ul>
                    {own.map((p) => (
                      <li
                        key={`${p.kind}:${p.id}`}
                        data-testid={`ops-client-person-hours-${p.id}`}
                        className="flex flex-col gap-3 border-b border-line px-6 py-4 last:border-b-0"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <PersonBadge name={p.name} plain size="sm" />
                          <span className="font-medium text-ink">{p.name}</span>
                          <Tag>{p.kind === "user" ? "Team" : "Contact"}</Tag>
                          <PersonHoursLine hours={p.hours} />
                        </div>
                        <PersonHoursSummary hours={p.hours} />
                      </li>
                    ))}
                  </ul>
                )}
                {own.length > 0 && own.length < data.people.length ? (
                  <p className="border-t border-line px-6 py-3 text-sm text-ink-muted">
                    Everyone else works the business's hours.
                  </p>
                ) : null}
              </Card>
            </div>
          );
        }}
      </Loaded>
    </Section>
  );
}

const SOURCE: Record<ChannelLine["source"], string> = {
  agent: "Its own",
  account: "The account's",
  default: "The default",
};

/**
 * The client's email handle (owner, 2026-12-06): the last part of Sloan's and each area owner's
 * address. Only we change it; the portal shows it. The database keeps every handle a client has
 * had, so old addresses keep routing and no other client can take one.
 */
function HandleCard({ clientId }: { clientId: string }) {
  const api = useApiClient();
  const state = useApi(apiRoutes.opsSloanReach, { params: { id: clientId } });
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reach = state.data;
  const value = draft ?? reach?.handle ?? "";
  return (
    <Card flush title="Email handle" testId="ops-client-handle">
      <div className="ui-card__body flex flex-col gap-3 text-sm">
        {!reach ? null : (
          <>
            <p data-testid="ops-client-handle-current">
              Current handle: <strong>{reach.handle}</strong>
            </p>
            {reach.email ? <p data-testid="ops-client-handle-sloan">Sloan: {reach.email}</p> : null}
            {reach.owners.map((o) => (
              <p key={o.email} data-testid="ops-client-handle-owner">
                {o.name}: {o.email}
              </p>
            ))}
            <Field label="Email handle" error={error ?? undefined}>
              <TextInput
                value={value}
                maxLength={24}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError(null);
                }}
                data-testid="ops-client-handle-input"
              />
            </Field>
            <div>
              <Button
                variant="primary"
                disabled={busy || value.trim().toLowerCase() === reach.handle}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    await api.call(apiRoutes.opsSetClientHandle, {
                      params: { id: clientId },
                      body: { handle: value },
                    });
                    setDraft(null);
                    state.reload();
                  } catch (e) {
                    setError(isApiError(e) ? e.message : "That didn't save. Try again.");
                  } finally {
                    setBusy(false);
                  }
                }}
                data-testid="ops-client-handle-save"
              >
                Save handle
              </Button>
            </div>
            <p className="text-ink-muted">Old handles keep working.</p>
          </>
        )}
      </div>
    </Card>
  );
}

/**
 * §1.150: where the client's people email and text Sloan, to pass on. Only their own people are
 * answered; anyone else gets the polite fixed reply.
 */
function SloanReachCard({ clientId }: { clientId: string }) {
  const state = useApi(apiRoutes.opsSloanReach, { params: { id: clientId } });
  const reach = state.data;
  return (
    <Card flush title="Sloan by email and text" testId="ops-client-sloan-reach">
      <div className="ui-card__body flex flex-col gap-1 text-sm">
        {!reach ? null : !reach.email && !reach.phone ? (
          <p className="text-ink-muted">
            Sloan is off for this client, or email isn't set up here.
          </p>
        ) : (
          <>
            <p data-testid="ops-client-sloan-reach-email">
              Email: {reach.email ?? <span className="text-ink-muted">not set up here</span>}
            </p>
            <p data-testid="ops-client-sloan-reach-phone">
              Text:{" "}
              {reach.phone ? (
                formatPhone(reach.phone)
              ) : (
                <span className="text-ink-muted">no number that can text yet</span>
              )}
            </p>
            {reach.owners.map((o) => (
              <p key={o.email} data-testid="ops-client-owner-reach-email">
                {o.name}: {o.email}
              </p>
            ))}
            <p className="text-ink-muted">
              Their people only: email from their sign-in address, texts from the number they signed
              up for texts with. Answers go back the same way.
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

/** The account's number and email (ours to bind), and what each agent sends on. */
export function ClientChannelsSection({ clientId }: { clientId: string }) {
  const api = useApiClient();
  const state = useApi(apiRoutes.opsClientChannels, { params: { id: clientId } });
  return (
    <Section title="Channels" testId="ops-client-settings-channels">
      <Loaded state={state}>
        {(data) => (
          <div className="flex flex-col gap-6">
            <ChannelsEditor
              bindings={data.bindings}
              options={data.options}
              title="The account's channels"
              help="Every agent of theirs sends on these unless it has its own. A channel left on the default uses our number or sending for the client (Twilio, Resend), never a person's own mailbox."
              unbound="The default"
              testIdPrefix="ops-client"
              save={async (channels) => {
                const next = await api.call(apiRoutes.opsSetClientChannels, {
                  params: { id: clientId },
                  body: { channels },
                });
                state.reload();
                return next.bindings;
              }}
            />
            <HandleCard clientId={clientId} />
            <SloanReachCard clientId={clientId} />
            <Card flush title="In use" testId="ops-client-channels-account">
              {data.account.length === 0 ? (
                <p className="ui-card__body text-sm text-ink-muted">
                  No connection of theirs can carry a channel yet.
                </p>
              ) : (
                <ChannelLines
                  lines={data.account}
                  sourceText={(line) => SOURCE[line.source]}
                  testId="ops-client-channels-account-lines"
                />
              )}
            </Card>
            <Card flush title="Each agent" testId="ops-client-channels-agents">
              {data.agents.length === 0 ? (
                <p className="ui-card__body text-sm text-ink-muted">No agents yet.</p>
              ) : (
                <ul>
                  {data.agents.map((a) => (
                    <li
                      key={a.agentId}
                      data-testid={`ops-client-channels-agent-${a.agentId}`}
                      className="border-b border-line py-3 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center gap-3 px-6">
                        <AgentBadge name={a.name} size="sm" />
                        <span className="font-medium text-ink">{a.name}</span>
                        <Link
                          to={`/ops/agents/${a.agentId}`}
                          className="ui-link text-sm text-link hover:underline"
                        >
                          Its own channels are on its page
                        </Link>
                      </div>
                      <ChannelLines
                        lines={a.channels}
                        sourceText={(line) => SOURCE[line.source]}
                        testId={`ops-client-channels-agent-${a.agentId}-lines`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </Loaded>
    </Section>
  );
}
