import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AppStoreNominationsService } from "@/core/services/app-store-nominations-service";
import type { AppStoreClient } from "@/packages/stores/app-store/client";

const createFakeClient = (drafts: Array<{ id: string; name: string }> = []) => {
  const requests: string[] = [];
  const bodies: unknown[] = [];
  const client = {
    getAppId: async () => "app-1",
    requestJson: async (method: string, path: string, body?: unknown) => {
      requests.push(`${method} ${path}`);
      if (body) bodies.push(body);
      if (method === "GET" && path.startsWith("/v1/nominations"))
        return {
          data: path.includes("filter[state]=DRAFT")
            ? drafts.map((entry) => ({
                id: entry.id,
                attributes: { name: entry.name, state: "DRAFT" },
              }))
            : [],
        };
      if (method === "POST" || method === "PATCH") {
        const data = (
          body as { data: { id?: string; attributes: { submitted?: boolean } } }
        ).data;
        return {
          data: {
            id: data.id ?? "nom-new",
            attributes: {
              state: data.attributes.submitted ? "SUBMITTED" : "DRAFT",
            },
          },
        };
      }
      return undefined;
    },
  };
  return { client: client as unknown as AppStoreClient, requests, bodies };
};

const nomination = {
  name: "Winter update",
  type: "APP_ENHANCEMENTS" as const,
  description: "Snow levels",
  publishStartDate: "2026-12-20T00:00:00Z",
};

describe("AppStoreNominationsService", () => {
  it("lists each state with its own request", async () => {
    const { client, requests } = createFakeClient();
    await new AppStoreNominationsService().listNominations({
      bundleId: "com.example",
      client,
    });
    assert.deepEqual(
      requests.map((request) => request.match(/filter\[state\]=(\w+)/)?.[1]),
      ["DRAFT", "SUBMITTED"]
    );
  });

  it("creates a draft, not a submission, by default", async () => {
    const { client, requests, bodies } = createFakeClient();
    const result = await new AppStoreNominationsService().pushNomination({
      bundleId: "com.example",
      client,
      nomination: { ...nomination, inAppEventIds: ["ev-1"] },
    });
    assert.equal(result.success, true);
    assert.ok(requests.includes("POST /v1/nominations"));
    const body = bodies[0] as {
      data: {
        attributes: { submitted: boolean; hasInAppEvents: boolean };
        relationships: { relatedApps: { data: Array<{ id: string }> } };
      };
    };
    assert.equal(body.data.attributes.submitted, false);
    assert.equal(body.data.attributes.hasInAppEvents, true);
    assert.deepEqual(
      body.data.relationships.relatedApps.data.map((app) => app.id),
      ["app-1"]
    );
    if (!result.success) return;
    assert.equal(result.data.submitted, false);
  });

  it("updates the draft with the same name and submits when asked", async () => {
    const { client, requests } = createFakeClient([
      { id: "nom-1", name: "Winter update" },
    ]);
    const result = await new AppStoreNominationsService().pushNomination({
      bundleId: "com.example",
      client,
      submit: true,
      nomination,
    });
    assert.equal(result.success, true);
    assert.ok(requests.includes("PATCH /v1/nominations/nom-1"));
    if (!result.success) return;
    assert.equal(result.data.action, "update");
    assert.equal(result.data.submitted, true);
  });

  it("writes nothing in a dry run", async () => {
    const { client, requests } = createFakeClient();
    await new AppStoreNominationsService().pushNomination({
      bundleId: "com.example",
      client,
      dryRun: true,
      nomination,
    });
    assert.ok(requests.every((request) => request.startsWith("GET")));
  });
});
