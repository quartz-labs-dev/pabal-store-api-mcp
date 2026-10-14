import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppStoreCreativesService } from "@/core/services/app-store-creatives-service";
import type { AppStoreClient } from "@/packages/stores/app-store/client";

const refData = {
  data: [
    {
      attributes: {
        features: [
          {
            featureId: "APP_STORE_VERSIONS",
            placementPolicies: [
              {
                placementType: "PRODUCT_PAGE_HEADER_ASSET",
                groupLimits: [{ groupIds: ["DEFAULT_PROFILE"], maxCount: 1 }],
              },
            ],
          },
        ],
        placementTypes: [
          {
            placementTypeId: "PRODUCT_PAGE_HEADER_ASSET",
            acceptsAssetCategories: ["CREATIVE_ASSETS"],
            specMappings: [
              { placementGroupId: "DEFAULT_PROFILE", specs: ["v1"] },
            ],
          },
        ],
        imageSpecs: [],
        videoSpecs: [
          {
            specId: "v1",
            dimensions: {
              minWidth: 3840,
              maxWidth: 3840,
              minHeight: 1646,
              maxHeight: 1646,
            },
            frameRates: [{ minFps: 30, maxFps: 30 }],
            duration: { min: "PT5S", max: "PT30S" },
            fileExtensions: [".mp4"],
            maxFileSize: 1000,
          },
        ],
      },
    },
  ],
};

const createFakeClient = (versionState = "PREPARE_FOR_SUBMISSION") => {
  const writes: string[] = [];
  let assetPolls = 0;
  const client = {
    getAllVersions: async () => [
      {
        id: "ver-1",
        attributes: {
          appStoreState: versionState,
          versionString: "2.0",
        },
      },
    ],
    listVersionLocalizations: async () => [
      { id: "loc-en", locale: "en-US" },
      { id: "loc-ko", locale: "ko" },
    ],
    getAppId: async () => "app-1",
    requestJson: async (method: string, path: string) => {
      if (method !== "GET") writes.push(`${method} ${path.split("?")[0]}`);
      if (path === "/v1/apps/app-1/assetLibrary")
        return { data: { id: "lib-1" } };
      if (path.startsWith("/v1/appAssetLibraryRefData")) return refData;
      if (path.startsWith("/v1/appStoreVersionLocalizations/loc-en/placements"))
        return { data: [{ id: "old-en" }] };
      if (path.startsWith("/v1/appStoreVersionLocalizations/"))
        return { data: [] };
      if (method === "POST" && path === "/v1/appAssetLibraryVideos")
        return {
          data: {
            id: "vid-1",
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
      if (method === "GET" && path === "/v1/appAssetLibraryVideos/vid-1")
        return {
          data: {
            id: "vid-1",
            attributes: {
              state: assetPolls++
                ? "PREPARE_FOR_SUBMISSION"
                : "UPLOAD_COMPLETE",
            },
          },
        };
      if (method === "GET" && path === "/v1/appAssetLibraryVideos/vid-approved")
        return {
          data: { id: "vid-approved", attributes: { state: "APPROVED" } },
        };
      if (method === "GET" && path === "/v1/appAssetLibraryVideos/vid-pending")
        return {
          data: {
            id: "vid-pending",
            attributes: { state: "WAITING_FOR_REVIEW" },
          },
        };
      if (method === "POST" && path === "/v1/reviewSubmissions")
        return { data: { id: "sub-1" } };
      if (method === "POST" && path === "/v1/appAssetLibraryPlacements")
        return {
          data: {
            id: `new-${writes.length}`,
            attributes: { state: "ASSET_PROCESSING" },
          },
        };
      return undefined;
    },
  };
  return { client: client as unknown as AppStoreClient, writes };
};

const createVideo = () => {
  const path = join(mkdtempSync(join(tmpdir(), "creatives-")), "header.mp4");
  writeFileSync(path, Buffer.from([1, 2, 3, 4]));
  return path;
};

describe("AppStoreCreativesService.pushCreativeAssets", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("plans replacements in a dry run without writing", async () => {
    const { client, writes } = createFakeClient();
    const result = await new AppStoreCreativesService().pushCreativeAssets({
      bundleId: "com.example",
      client,
      dryRun: true,
      assets: [
        { path: createVideo(), placement: "header", locales: ["en-US", "ko"] },
      ],
    });

    assert.equal(result.success, true);
    assert.deepEqual(writes, []);
    if (!result.success) return;
    assert.deepEqual(
      result.data.assets[0].locales.map((locale) => [
        locale.locale,
        locale.replacedPlacementIds,
      ]),
      [
        ["en-US", ["old-en"]],
        ["ko", []],
      ]
    );
  });

  it("uploads once, then deletes each locale's old placement before creating the new one", async () => {
    globalThis.fetch = (async () =>
      new Response(null, { status: 200 })) as unknown as typeof fetch;
    const { client, writes } = createFakeClient();
    const result = await new AppStoreCreativesService().pushCreativeAssets({
      bundleId: "com.example",
      client,
      pollIntervalMs: 1,
      assets: [
        { path: createVideo(), placement: "header", locales: ["en-US", "ko"] },
      ],
    });

    assert.equal(result.success, true);
    assert.deepEqual(writes, [
      "POST /v1/appAssetLibraryVideos",
      "PATCH /v1/appAssetLibraryVideos/vid-1",
      "DELETE /v1/appAssetLibraryPlacements/old-en",
      "POST /v1/appAssetLibraryPlacements",
      "POST /v1/appAssetLibraryPlacements",
    ]);
    if (!result.success) return;
    assert.equal(result.data.assets[0].assetState, "PREPARE_FOR_SUBMISSION");
    assert.deepEqual(result.data.assets[0].locales[0].replacedPlacementIds, [
      "old-en",
    ]);
  });

  it("rejects a locale the version does not have", async () => {
    const { client } = createFakeClient();
    const result = await new AppStoreCreativesService().pushCreativeAssets({
      bundleId: "com.example",
      client,
      assets: [{ path: createVideo(), placement: "header", locales: ["ja"] }],
    });
    assert.equal(result.success, false);
    if (result.success) return;
    assert.match(result.error.message, /no localization for: ja/);
  });

  it("submits uploads for review on their own when no version is editable", async () => {
    globalThis.fetch = (async () =>
      new Response(null, { status: 200 })) as unknown as typeof fetch;
    const { client, writes } = createFakeClient("READY_FOR_SALE");
    const result = await new AppStoreCreativesService().pushCreativeAssets({
      bundleId: "com.example",
      client,
      pollIntervalMs: 1,
      assets: [{ path: createVideo(), placement: "header" }],
    });

    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.target, "standalone");
    assert.equal(result.data.reviewSubmissionId, "sub-1");
    assert.deepEqual(writes, [
      "POST /v1/appAssetLibraryVideos",
      "PATCH /v1/appAssetLibraryVideos/vid-1",
      "POST /v1/reviewSubmissions",
      "POST /v1/reviewSubmissionItems",
      "PATCH /v1/reviewSubmissions/sub-1",
    ]);
  });

  it("writes nothing in a standalone dry run", async () => {
    const { client, writes } = createFakeClient("READY_FOR_SALE");
    const result = await new AppStoreCreativesService().pushCreativeAssets({
      bundleId: "com.example",
      client,
      dryRun: true,
      assets: [{ path: createVideo(), placement: "header" }],
    });
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.target, "standalone");
    assert.deepEqual(writes, []);
  });

  it("places an approved asset on the live version, replacing the old placement", async () => {
    const { client, writes } = createFakeClient("READY_FOR_SALE");
    const result = await new AppStoreCreativesService().placeApprovedAssets({
      bundleId: "com.example",
      client,
      assets: [
        { assetId: "vid-approved", placement: "header", locales: ["en-US"] },
      ],
    });
    assert.equal(result.success, true);
    assert.deepEqual(writes, [
      "DELETE /v1/appAssetLibraryPlacements/old-en",
      "POST /v1/appAssetLibraryPlacements",
    ]);
  });

  it("refuses an unapproved asset on the live version", async () => {
    const { client, writes } = createFakeClient("READY_FOR_SALE");
    const result = await new AppStoreCreativesService().placeApprovedAssets({
      bundleId: "com.example",
      client,
      assets: [
        { assetId: "vid-pending", placement: "header", locales: ["en-US"] },
      ],
    });
    assert.equal(result.success, false);
    if (!result.success)
      assert.match(result.error.message, /only takes approved assets/);
    assert.deepEqual(writes, []);
  });
});
