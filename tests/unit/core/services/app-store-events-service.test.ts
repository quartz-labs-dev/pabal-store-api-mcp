import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AppStoreEventsService,
  validateAppEventInput,
  type AppEventInput,
} from "@/core/services/app-store-events-service";
import type { AppStoreClient } from "@/packages/stores/app-store/client";

const createImage = () => {
  const path = join(mkdtempSync(join(tmpdir(), "events-")), "card.png");
  writeFileSync(path, Buffer.from([1, 2, 3, 4]));
  return path;
};

// existing: an event "Winter" (DRAFT) whose en-US localization has a card image.
const createFakeClient = (options: { existing?: boolean } = {}) => {
  const writes: string[] = [];
  const bodies = new Map<string, unknown>();
  const client = {
    getAppId: async () => "app-1",
    requestJson: async (method: string, path: string, body?: unknown) => {
      const key = `${method} ${path.split("?")[0]}`;
      if (method !== "GET") {
        writes.push(key);
        bodies.set(key, body);
      }
      if (path.startsWith("/v1/apps/app-1/appEvents"))
        return {
          data: options.existing
            ? [
                {
                  id: "old",
                  attributes: { referenceName: "Winter", eventState: "PAST" },
                },
                {
                  id: "ev-1",
                  attributes: { referenceName: "Winter", eventState: "DRAFT" },
                },
              ]
            : [],
        };
      if (path.startsWith("/v1/territories"))
        return { data: [{ id: "USA" }, { id: "KOR" }] };
      if (method === "POST" && path === "/v1/appEvents")
        return { data: { id: "ev-new", attributes: { eventState: "DRAFT" } } };
      if (method === "PATCH" && path.startsWith("/v1/appEvents/"))
        return { data: { id: "ev-1", attributes: { eventState: "DRAFT" } } };
      if (path.startsWith("/v1/appEvents/") && path.includes("/localizations"))
        return {
          data: [
            {
              id: "loc-en",
              attributes: { locale: "en-US" },
              relationships: {
                appEventScreenshots: {
                  data: options.existing
                    ? [{ type: "appEventScreenshots", id: "shot-old" }]
                    : [],
                },
              },
            },
          ],
          included: options.existing
            ? [
                {
                  id: "shot-old",
                  attributes: { appEventAssetType: "EVENT_CARD" },
                },
              ]
            : [],
        };
      if (method === "POST" && path === "/v1/appEventLocalizations")
        return { data: { id: "loc-ko" } };
      if (method === "POST" && path === "/v1/appEventScreenshots")
        return {
          data: {
            id: `shot-${writes.length}`,
            attributes: {
              uploadOperations: [
                {
                  method: "PUT",
                  url: "https://upload/1",
                  offset: 0,
                  length: 4,
                },
              ],
            },
          },
        };
      if (method === "GET" && path.startsWith("/v1/appEventScreenshots/"))
        return {
          data: { attributes: { assetDeliveryState: { state: "COMPLETE" } } },
        };
      if (method === "POST" && path === "/v1/reviewSubmissions")
        return { data: { id: "sub-1" } };
      return undefined;
    },
  };
  return { client: client as unknown as AppStoreClient, writes, bodies };
};

const baseEvent = (overrides: Partial<AppEventInput> = {}): AppEventInput => ({
  referenceName: "Winter",
  badge: "SPECIAL_EVENT",
  schedules: [
    {
      publishStart: "2026-12-10T00:00:00Z",
      eventStart: "2026-12-15T00:00:00Z",
      eventEnd: "2026-12-25T00:00:00Z",
    },
  ],
  localizations: [
    {
      locale: "en-US",
      name: "Winter",
      shortDescription: "Short",
      cardMedia: createImage(),
    },
    { locale: "ko", name: "겨울" },
  ],
  ...overrides,
});

describe("validateAppEventInput", () => {
  it("rejects text over Apple's limits and an inverted schedule", () => {
    const problems = validateAppEventInput(
      baseEvent({
        localizations: [{ locale: "ko", name: "가".repeat(31) }],
        schedules: [
          {
            publishStart: "2026-12-20T00:00:00Z",
            eventStart: "2026-12-15T00:00:00Z",
            eventEnd: "2026-12-14T00:00:00Z",
          },
        ],
      })
    );
    assert.equal(problems.length, 3);
    assert.match(problems[0], /name is 31 characters; the limit is 30/);
  });
});

describe("AppStoreEventsService.pushEvent", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("plans an update of the live event with the same name without writing", async () => {
    const { client, writes } = createFakeClient({ existing: true });
    const result = await new AppStoreEventsService().pushEvent({
      bundleId: "com.example",
      client,
      dryRun: true,
      event: baseEvent(),
    });
    assert.equal(result.success, true);
    assert.deepEqual(writes, []);
    if (!result.success) return;
    assert.equal(result.data.action, "update");
    assert.equal(result.data.eventId, "ev-1");
    assert.deepEqual(
      result.data.localizations.map((entry) => [entry.locale, entry.action]),
      [
        ["en-US", "update"],
        ["ko", "create"],
      ]
    );
    assert.deepEqual(result.data.localizations[0].media[0].replacedIds, [
      "shot-old",
    ]);
  });

  it("creates a draft, fills every territory, reuses the primary localization, and does not submit", async () => {
    globalThis.fetch = (async () =>
      new Response(null, { status: 200 })) as unknown as typeof fetch;
    const { client, writes, bodies } = createFakeClient();
    const result = await new AppStoreEventsService().pushEvent({
      bundleId: "com.example",
      client,
      pollIntervalMs: 1,
      event: baseEvent(),
    });
    assert.equal(result.success, true);
    assert.deepEqual(writes, [
      "POST /v1/appEvents",
      "PATCH /v1/appEventLocalizations/loc-en",
      "POST /v1/appEventScreenshots",
      "PATCH /v1/appEventScreenshots/shot-3",
      "POST /v1/appEventLocalizations",
    ]);
    const created = bodies.get("POST /v1/appEvents") as {
      data: {
        attributes: { territorySchedules: Array<{ territories: string[] }> };
      };
    };
    assert.deepEqual(
      created.data.attributes.territorySchedules[0].territories,
      ["USA", "KOR"]
    );
    if (!result.success) return;
    assert.equal(result.data.reviewSubmissionId, undefined);
    assert.equal(result.data.localizations[0].media[0].state, "COMPLETE");
  });

  it("replaces the slot's old media and submits only when asked", async () => {
    globalThis.fetch = (async () =>
      new Response(null, { status: 200 })) as unknown as typeof fetch;
    const { client, writes } = createFakeClient({ existing: true });
    const result = await new AppStoreEventsService().pushEvent({
      bundleId: "com.example",
      client,
      pollIntervalMs: 1,
      submit: true,
      event: baseEvent({
        localizations: [{ locale: "en-US", cardMedia: createImage() }],
      }),
    });
    assert.equal(result.success, true);
    assert.deepEqual(writes, [
      "PATCH /v1/appEvents/ev-1",
      "DELETE /v1/appEventScreenshots/shot-old",
      "POST /v1/appEventScreenshots",
      "PATCH /v1/appEventScreenshots/shot-3",
      "POST /v1/reviewSubmissions",
      "POST /v1/reviewSubmissionItems",
      "PATCH /v1/reviewSubmissions/sub-1",
    ]);
    if (!result.success) return;
    assert.equal(result.data.reviewSubmissionId, "sub-1");
  });

  it("does not submit when an upload failed", async () => {
    globalThis.fetch = (async () =>
      new Response(null, { status: 500 })) as unknown as typeof fetch;
    const { client, writes } = createFakeClient({ existing: true });
    const result = await new AppStoreEventsService().pushEvent({
      bundleId: "com.example",
      client,
      submit: true,
      event: baseEvent({
        localizations: [{ locale: "en-US", cardMedia: createImage() }],
      }),
    });
    assert.equal(result.success, true);
    assert.ok(!writes.includes("POST /v1/reviewSubmissions"));
    if (!result.success) return;
    assert.match(result.data.submitError ?? "", /Not submitted/);
  });
});
