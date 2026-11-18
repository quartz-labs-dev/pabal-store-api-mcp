import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  pushMacAsoForLocales,
  resolveMacScreenshotUploads,
} from "@/core/services/app-store-mac-push";
import type { AppStoreAsoData } from "@/packages/configs/aso-config/types";

const iosLocale = (
  locale: string,
  macOS?: AppStoreAsoData["macOS"]
): AppStoreAsoData => ({
  name: "Example",
  description: "iPhone description",
  bundleId: "com.example.app",
  locale,
  screenshots: {},
  ...(macOS ? { macOS } : {}),
});

const createClient = (options: {
  hasMacVersion?: boolean;
  failFor?: string;
}) => {
  const calls = {
    text: [] as { versionId: string; locale: string; fields: string[] }[],
    uploads: [] as { locale: string; platform?: string; count: number }[],
  };
  const client = {
    getLatestVersion: async (platform?: string) =>
      options.hasMacVersion === false || platform !== "MAC_OS"
        ? null
        : ({
            id: "mac-version",
            type: "appStoreVersions",
            attributes: { versionString: "1.5.0", platform: "MAC_OS" },
          } as never),
    pushMacAsoData: async (
      versionId: string,
      locale: string,
      data: Record<string, string | undefined>
    ) => {
      if (locale === options.failFor) throw new Error("STATE_ERROR");
      const fields = ["description", "keywords", "promotionalText"].filter(
        (field) => typeof data[field] === "string"
      );
      calls.text.push({ versionId, locale, fields });
      return fields;
    },
    uploadScreenshotsForLocale: async ({
      locale,
      platform,
      screenshots,
    }: {
      locale: string;
      platform?: string;
      screenshots: unknown[];
    }) => {
      calls.uploads.push({ locale, platform, count: screenshots.length });
      return { uploaded: screenshots.length, deleted: 0, failed: 0 };
    },
  };
  return { client, calls };
};

describe("app-store-mac-push", () => {
  it("maps Mac screenshots to APP_DESKTOP", () => {
    assert.deepEqual(
      resolveMacScreenshotUploads("/push/store", {
        screenshots: { mac: ["app-store/screenshots/en-US/mac-1.png"] },
      }),
      [
        {
          path: "/push/store/app-store/screenshots/en-US/mac-1.png",
          displayType: "APP_DESKTOP",
          filename: "mac-1.png",
        },
      ]
    );
  });

  it("does nothing for an app without Mac data", async () => {
    const { client, calls } = createClient({});
    const result = await pushMacAsoForLocales({
      client: client as never,
      locales: { "en-US": iosLocale("en-US") },
      localesToPush: ["en-US"],
      uploadImages: true,
      screenshotsBaseDir: "/push/store",
    });

    assert.equal(result, undefined);
    assert.deepEqual(calls, { text: [], uploads: [] });
  });

  it("reports a missing macOS version instead of writing anywhere", async () => {
    const { client, calls } = createClient({ hasMacVersion: false });
    const result = await pushMacAsoForLocales({
      client: client as never,
      locales: { "en-US": iosLocale("en-US", { description: "Mac" }) },
      localesToPush: ["en-US"],
      uploadImages: true,
      screenshotsBaseDir: "/push/store",
    });

    assert.deepEqual(result, { noMacVersion: true, pushed: [], failed: [] });
    assert.deepEqual(calls, { text: [], uploads: [] });
  });

  it("pushes only the locales that carry Mac data, to the macOS version", async () => {
    const { client, calls } = createClient({});
    const result = await pushMacAsoForLocales({
      client: client as never,
      locales: {
        "en-US": iosLocale("en-US", {
          description: "Mac description",
          screenshots: { mac: ["app-store/screenshots/en-US/mac-1.png"] },
        }),
        ko: iosLocale("ko"),
      },
      localesToPush: ["en-US", "ko"],
      uploadImages: true,
      screenshotsBaseDir: "/push/store",
    });

    assert.deepEqual(calls.text, [
      { versionId: "mac-version", locale: "en-US", fields: ["description"] },
    ]);
    assert.deepEqual(calls.uploads, [
      { locale: "en-US", platform: "MAC_OS", count: 1 },
    ]);
    assert.deepEqual(result?.pushed, [
      { locale: "en-US", fields: ["description"], screenshots: 1 },
    ]);
  });

  it("collects a failing locale and keeps going", async () => {
    const { client } = createClient({ failFor: "en-US" });
    const result = await pushMacAsoForLocales({
      client: client as never,
      locales: {
        "en-US": iosLocale("en-US", { keywords: "mac" }),
        ko: iosLocale("ko", { keywords: "맥" }),
      },
      localesToPush: ["en-US", "ko"],
      uploadImages: false,
    });

    assert.deepEqual(result?.failed, [
      { locale: "en-US", error: "STATE_ERROR" },
    ]);
    assert.deepEqual(
      result?.pushed.map((entry) => entry.locale),
      ["ko"]
    );
  });
});
