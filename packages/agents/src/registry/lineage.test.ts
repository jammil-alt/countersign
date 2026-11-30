// Template updates (three-way merge into a client draft) and promotion (into a template draft,
// client-specific values stripped), against a real database as cs_worker.

import { type AgentBundle, cloneJson, selectableBetween, uuidv7 } from "@countersign/core";
import { afterAll, describe, expect, it } from "vitest";
import type { AgentsError } from "../errors";
import {
  createHarness,
  type Harness,
  LOOKUP_STEP,
  makeBundle,
  UPDATE_STEP,
} from "../log/harness.test-helper";
import {
  copyClientAgent,
  createTemplate,
  createVersion,
  detach,
  fork,
  publish,
  relink,
  updateOperational,
} from "./agents";
import {
  createPromotionDraft,
  createUpdateDraft,
  holdsRecordId,
  previewPromotion,
  previewUpdate,
  updateInfo,
  versionsBehind,
} from "./lineage";

const harness = await createHarness();
afterAll(() => harness?.close());

function step(bundle: AgentBundle, id: string) {
  const s = bundle.workflows[0]?.workflow.steps.find((x) => x.id === id);
  if (!s) throw new Error(`no step ${id}`);
  return s;
}

function edit(bundle: AgentBundle, fn: (b: AgentBundle) => void): AgentBundle {
  const out = cloneJson(bundle);
  fn(out);
  return out;
}

describe.skipIf(!harness)("template updates and promotion", () => {
  const h = harness as Harness;

  /** A published template and a published fork of it in client A. */
  async function setup(slug: string, base: AgentBundle = makeBundle()) {
    return h.ops(async (tx) => {
      const { agent: tpl, version: t1 } = await createTemplate(tx, { slug, bundle: base });
      await publish(tx, { agentId: tpl.id, versionId: t1.id, ctx: h.ctx });
      const { agent: a, version: c1 } = await fork(tx, {
        tenantId: h.A.tenantId,
        slug,
        templateVersionId: t1.id,
      });
      await updateOperational(tx, {
        agentId: a.id,
        patch: { bindings: { testkit: h.A.connectionId } },
      });
      await publish(tx, { agentId: a.id, versionId: c1.id, ctx: h.ctx });
      return { tpl, t1, a, c1 };
    });
  }

  it("merges a template update with a client's customization into a merge draft", async () => {
    const { tpl, t1, a, c1 } = await setup("update-clean");
    const t2 = await h.ops(async (tx) => {
      const c2 = await createVersion(tx, {
        agentId: a.id,
        bundle: edit(c1.bundle, (b) => {
          step(b, LOOKUP_STEP).name = "Look it up for A";
        }),
      });
      await publish(tx, { agentId: a.id, versionId: c2.id, ctx: h.ctx });
      const v = await createVersion(tx, {
        agentId: tpl.id,
        bundle: edit(t1.bundle, (b) => {
          step(b, UPDATE_STEP).name = "Update the record";
        }),
        releaseNote: "Clearer step names",
      });
      return publish(tx, { agentId: tpl.id, versionId: v.id, ctx: h.ctx });
    });

    const info = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
    expect(info.available).toBe(true);
    expect(info.behind).toBe(1);
    expect(info.releaseNote).toBe("Clearer step names");

    const { version, preview } = await h.ops((tx) =>
      createUpdateDraft(tx, { agentId: a.id, actorId: h.operatorId, ctx: h.ctx }),
    );
    expect(preview.result.clean).toBe(true);
    expect(version.authorType).toBe("merge");
    expect(version.status).toBe("draft");
    expect(version.basedOnTemplateVersionId).toBe(t2.id);
    expect(version.mergedFromVersionIds).toEqual([t2.id]);
    expect(version.parentVersionId).toBe(preview.ours.id);
    expect(step(version.bundle, LOOKUP_STEP).name).toBe("Look it up for A");
    expect(step(version.bundle, UPDATE_STEP).name).toBe("Update the record");
    expect(preview.recopy).toBe(false);
    // Nothing published: the client's live version is unchanged until the operator publishes; the
    // draft it would publish is up to date (AS3: "behind" is read from the newest version).
    const after = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
    expect(after.current?.id).toBe(version.id);
    expect(after.available).toBe(false);
  });

  // AS3 (docs/agent-setup-plan.md §3.2 item 4): up to date before publishing.
  describe("from the newest version, a draft included", () => {
    /** A template's live version, with its instructions changed (`n` keeps them apart). */
    async function publishTemplate(tplId: string, from: AgentBundle, n: number) {
      return h.ops(async (tx) => {
        const v = await createVersion(tx, {
          agentId: tplId,
          bundle: edit(from, (b) => {
            b.definition.instructions = `Template change ${n}.`;
          }),
        });
        return publish(tx, { agentId: tplId, versionId: v.id, ctx: h.ctx });
      });
    }

    it("counts a draft-only copy as behind its template", async () => {
      const { tpl, t1, a, c1 } = await h.ops(async (tx) => {
        const { agent: tpl, version: t1 } = await createTemplate(tx, {
          slug: "behind-draft",
          bundle: makeBundle(),
        });
        await publish(tx, { agentId: tpl.id, versionId: t1.id, ctx: h.ctx });
        const { agent: a, version: c1 } = await fork(tx, {
          tenantId: h.A.tenantId,
          slug: "behind-draft",
          templateVersionId: t1.id,
        });
        return { tpl, t1, a, c1 };
      });
      expect(c1.status).toBe("draft");
      let last = t1;
      for (const n of [2, 3, 4]) last = await publishTemplate(tpl.id, last.bundle, n);

      const info = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
      expect(info.current?.id).toBe(c1.id);
      expect(info.base?.id).toBe(t1.id);
      expect(info.templateLive?.id).toBe(last.id);
      expect(info.behind).toBe(3);
      expect(info.available).toBe(true);
      expect(info.recopy).toBe(true);
      const counts = await h.ops((tx) => versionsBehind(tx, [a.id]));
      expect(counts.get(a.id)).toBe(3);
    });

    it("re-copies a copy with no changes of its own, with nothing to merge", async () => {
      const { tpl, t1, a, c1 } = await setup("recopy");
      const t2 = await publishTemplate(tpl.id, t1.bundle, 2);
      const preview = await h.ops((tx) => previewUpdate(tx, { agentId: a.id }));
      expect(preview.recopy).toBe(true);
      expect(preview.result.clean).toBe(true);
      expect(preview.result.bundle).toEqual(t2.bundle);

      const { version } = await h.ops((tx) =>
        createUpdateDraft(tx, { agentId: a.id, actorId: h.operatorId, ctx: h.ctx }),
      );
      expect(version.status).toBe("draft");
      expect(version.bundle).toEqual(t2.bundle);
      expect(version.bundleHash).toBe(t2.bundleHash);
      expect(version.parentVersionId).toBe(c1.id);
      expect(version.basedOnTemplateVersionId).toBe(t2.id);
      expect(version.mergedFromVersionIds).toEqual([t2.id]);
      expect(version.authorType).toBe("merge");
      expect(version.changeNote).toBe("Copied in template v2 (no changes of its own to merge)");
      // c1 itself is untouched (invariant 3): the copy is a new version.
      const after = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
      expect(after.available).toBe(false);
      expect(after.behind).toBe(0);
      expect((await h.ops((tx) => versionsBehind(tx, [a.id]))).has(a.id)).toBe(false);
    });

    it("merges onto the copy's own draft when it has changes of its own", async () => {
      const { tpl, t1, a, c1 } = await setup("merge-draft");
      // The client's own change, saved as a draft and not published.
      const c2 = await h.ops((tx) =>
        createVersion(tx, {
          agentId: a.id,
          bundle: edit(c1.bundle, (b) => {
            step(b, LOOKUP_STEP).name = "Look it up for A";
          }),
        }),
      );
      const t2 = await h.ops(async (tx) => {
        const v = await createVersion(tx, {
          agentId: tpl.id,
          bundle: edit(t1.bundle, (b) => {
            step(b, UPDATE_STEP).name = "Update the record";
          }),
        });
        return publish(tx, { agentId: tpl.id, versionId: v.id, ctx: h.ctx });
      });
      const info = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
      expect(info.current?.id).toBe(c2.id);
      expect(info.behind).toBe(1);
      expect(info.recopy).toBe(false);

      const { version, preview } = await h.ops((tx) =>
        createUpdateDraft(tx, { agentId: a.id, actorId: h.operatorId, ctx: h.ctx }),
      );
      expect(preview.recopy).toBe(false);
      expect(preview.ours.id).toBe(c2.id);
      expect(version.parentVersionId).toBe(c2.id);
      expect(version.basedOnTemplateVersionId).toBe(t2.id);
      expect(version.changeNote).toBe("Update from template v2");
      // Both sides kept: the draft's own change and the template's.
      expect(step(version.bundle, LOOKUP_STEP).name).toBe("Look it up for A");
      expect(step(version.bundle, UPDATE_STEP).name).toBe("Update the record");
    });
  });

  it("reports conflicts, refuses the draft until they are resolved", async () => {
    const { tpl, t1, a, c1 } = await setup("update-conflict");
    await h.ops(async (tx) => {
      const c2 = await createVersion(tx, {
        agentId: a.id,
        bundle: edit(c1.bundle, (b) => {
          b.definition.instructions = "Client A's way.";
        }),
      });
      await publish(tx, { agentId: a.id, versionId: c2.id, ctx: h.ctx });
      const t2 = await createVersion(tx, {
        agentId: tpl.id,
        bundle: edit(t1.bundle, (b) => {
          b.definition.instructions = "The template's new way.";
        }),
      });
      await publish(tx, { agentId: tpl.id, versionId: t2.id, ctx: h.ctx });
    });
    const preview = await h.ops((tx) => previewUpdate(tx, { agentId: a.id }));
    expect(preview.result.clean).toBe(false);
    expect(preview.result.conflicts).toHaveLength(1);
    const conflict = preview.result.conflicts[0];
    expect(conflict?.ours).toBe("Client A's way.");
    expect(conflict?.theirs).toBe("The template's new way.");

    const err = await h
      .ops((tx) => createUpdateDraft(tx, { agentId: a.id, ctx: h.ctx }))
      .catch((e: AgentsError) => e);
    expect((err as AgentsError).code).toBe("merge_conflicts");

    const { version } = await h.ops((tx) =>
      createUpdateDraft(tx, {
        agentId: a.id,
        resolutions: [{ path: conflict?.path ?? "", choice: "theirs" }],
        ctx: h.ctx,
      }),
    );
    expect(version.bundle.definition.instructions).toBe("The template's new way.");
    expect(version.authorType).toBe("merge");
  });

  it("promotes a client's changes into a template draft without client-specific values", async () => {
    const base = makeBundle({ skillSettings: { threshold: 5 } });
    const { tpl, a, c1 } = await setup("promote", base);
    const recordId = uuidv7();
    const c2 = await h.ops(async (tx) => {
      const v = await createVersion(tx, {
        agentId: a.id,
        bundle: edit(c1.bundle, (b) => {
          const lookup = b.definition.skills.find((s) => s.skill === "test.lookup");
          if (!lookup) throw new Error("fixture");
          lookup.settings = { threshold: 7, vendor_list: "Acme, Bolt" };
          step(b, LOOKUP_STEP).name = "Look it up (better)";
          const update = step(b, UPDATE_STEP);
          if (update.kind !== "do") throw new Error("fixture");
          update.input = { id: recordId, amount: "2.00" };
        }),
      });
      return publish(tx, { agentId: a.id, versionId: v.id, ctx: h.ctx });
    });

    const preview = await h.ops((tx) => previewPromotion(tx, { agentId: a.id, ctx: h.ctx }));
    expect(preview.result.clean).toBe(true);
    const promoted = preview.result.bundle;
    const lookup = promoted.definition.skills.find((s) => s.skill === "test.lookup");
    // The generic setting is promoted; the client-specific one is not.
    expect(lookup?.settings).toEqual({ threshold: 7 });
    expect(step(promoted, LOOKUP_STEP).name).toBe("Look it up (better)");
    // The client's record id is replaced by the template's reference; other edits come along.
    const update = step(promoted, UPDATE_STEP);
    expect(update.kind === "do" && update.input).toEqual({
      id: "{{trigger.id}}",
      amount: "2.00",
    });
    expect(JSON.stringify(promoted)).not.toContain(recordId);
    expect(JSON.stringify(promoted)).not.toContain(h.A.connectionId);

    const { version } = await h.ops((tx) =>
      createPromotionDraft(tx, { agentId: a.id, actorId: h.operatorId, ctx: h.ctx }),
    );
    expect(version.agentId).toBe(tpl.id);
    expect(version.tenantId).toBeNull();
    expect(version.authorType).toBe("promote");
    expect(version.status).toBe("draft");
    expect(version.mergedFromVersionIds).toEqual([c2.id]);
    expect(version.bundle).toEqual(promoted);
  });

  it("promotes only the selected changes", async () => {
    const { tpl, a, c1 } = await setup("promote-some");
    await h.ops(async (tx) => {
      const v = await createVersion(tx, {
        agentId: a.id,
        bundle: edit(c1.bundle, (b) => {
          b.definition.instructions = "Client A's private way.";
          step(b, LOOKUP_STEP).name = "Look it up (better)";
        }),
      });
      await publish(tx, { agentId: a.id, versionId: v.id, ctx: h.ctx });
    });
    const all = await h.ops((tx) => previewPromotion(tx, { agentId: a.id, ctx: h.ctx }));
    const offered = selectableBetween(all.base.bundle, all.stripped).map((g) => g.id);
    expect(offered).toEqual(
      expect.arrayContaining(["bundle#/definition/instructions", `step:${LOOKUP_STEP}`]),
    );
    const { version } = await h.ops((tx) =>
      createPromotionDraft(tx, { agentId: a.id, changes: [`step:${LOOKUP_STEP}`], ctx: h.ctx }),
    );
    expect(version.agentId).toBe(tpl.id);
    expect(step(version.bundle, LOOKUP_STEP).name).toBe("Look it up (better)");
    expect(version.bundle.definition.instructions).toBe(c1.bundle.definition.instructions);
  });

  it("detaches and re-links a client agent with a new base", async () => {
    const { tpl, t1, a } = await setup("relink");
    const t2 = await h.ops(async (tx) => {
      const v = await createVersion(tx, {
        agentId: tpl.id,
        bundle: edit(t1.bundle, (b) => {
          b.definition.instructions = "Template v2.";
        }),
      });
      return publish(tx, { agentId: tpl.id, versionId: v.id, ctx: h.ctx });
    });
    expect((await h.ops((tx) => updateInfo(tx, { agentId: a.id }))).available).toBe(true);
    const detached = await h.ops((tx) => detach(tx, { agentId: a.id }));
    expect(detached.linked).toBe(false);
    const info = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
    expect(info.available).toBe(false);
    const err = await h
      .ops((tx) => previewUpdate(tx, { agentId: a.id }))
      .catch((e: AgentsError) => e);
    expect((err as AgentsError).code).toBe("not_linked");

    const v = await h.ops((tx) => relink(tx, { agentId: a.id, templateVersionId: t2.id }));
    expect(v.basedOnTemplateVersionId).toBe(t2.id);
    await h.ops((tx) => publish(tx, { agentId: a.id, versionId: v.id, ctx: h.ctx }));
    const relinked = await h.ops((tx) => updateInfo(tx, { agentId: a.id }));
    expect(relinked.linked).toBe(true);
    expect(relinked.base?.id).toBe(t2.id);
    expect(relinked.available).toBe(false);
  });

  it("copies a client agent into another client without the source client's values", async () => {
    const base = makeBundle({ skillSettings: { threshold: 5 } });
    const { a, c1 } = await setup("copy", base);
    const recordId = uuidv7();
    await h.ops(async (tx) => {
      const v = await createVersion(tx, {
        agentId: a.id,
        bundle: edit(c1.bundle, (b) => {
          const lookup = b.definition.skills.find((s) => s.skill === "test.lookup");
          if (!lookup) throw new Error("fixture");
          lookup.settings = { threshold: 7, vendor_list: "Acme, Bolt" };
          const update = step(b, UPDATE_STEP);
          if (update.kind !== "do") throw new Error("fixture");
          update.input = { id: recordId, amount: "2.00" };
        }),
      });
      await publish(tx, { agentId: a.id, versionId: v.id, ctx: h.ctx });
    });

    const { agent: copy, version } = await h.ops((tx) =>
      copyClientAgent(tx, {
        tenantId: h.B.tenantId,
        slug: "copy",
        sourceAgentId: a.id,
        ctx: h.ctx,
      }),
    );
    expect(copy.tenantId).toBe(h.B.tenantId);
    expect(copy.bindings).toEqual({});
    const lookup = version.bundle.definition.skills.find((s) => s.skill === "test.lookup");
    expect(lookup?.settings).toEqual({ threshold: 7 });
    const update = step(version.bundle, UPDATE_STEP);
    expect(update.kind === "do" && update.input).toEqual({
      id: "{{trigger.id}}",
      amount: "2.00",
    });
    expect(JSON.stringify(version.bundle)).not.toContain(recordId);
    expect(JSON.stringify(version.bundle)).not.toContain(h.A.connectionId);
  });

  it("treats uuids outside {{refs}} as record ids", () => {
    const id = uuidv7();
    expect(holdsRecordId(`{{steps.${id}.output.x}}`)).toBe(false);
    expect(holdsRecordId(id)).toBe(true);
    expect(holdsRecordId({ a: [1, `vendor ${id}`] })).toBe(true);
    expect(holdsRecordId("plain")).toBe(false);
  });
});
