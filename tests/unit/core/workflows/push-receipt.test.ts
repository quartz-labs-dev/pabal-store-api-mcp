import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildPushReceipt } from "@/core/workflows/push-receipt";
import type { AsoData } from "@/packages/configs/aso-config/types";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

const createStoreDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pabal-receipt-"));
  const write = (relativePath: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, relativePath)), {
      recursive: true,
    });
    fs.writeFileSync(path.join(dir, relativePath), content);
  };
  write("app-store/screenshots/en-US/iphone65-1.png", "iphone-1");
  write("app-store/screenshots/en-US/mac-1.png", "mac-1");
  write("google-play/screenshots/en-US/wear-1.png", "wear-1");
  return dir;
};

const asoData: AsoData = {
  appStore: {
    locales: {
      "en-US": {
        name: "Example",
        subtitle: "Subtitle",
        description: "iPhone description",
        bundleId: "com.example.app",
        locale: "en-US",
        screenshots: {
          iphone65: ["app-store/screenshots/en-US/iphone65-1.png"],
        },
        macOS: {
          description: "Mac description",
          screenshots: { mac: ["app-store/screenshots/en-US/mac-1.png"] },
        },
      },
    },
  },
  googlePlay: {
    locales: {
      "en-US": {
        title: "Example",
        shortDescription: "Short",
        fullDescription: "Full",
        packageName: "com.example.app",
        defaultLanguage: "en-US",
        screenshots: {
          phone: [],
          wear: ["google-play/screenshots/en-US/wear-1.png"],
        },
      },
    },
  },
};

describe("buildPushReceipt", () => {
  it("records what each platform received, with screenshot hashes", () => {
    const receipt = buildPushReceipt({
      slug: "example",
      asoData,
      pushedAt: new Date("2026-11-19T00:00:00Z"),
      uploadImages: true,
      screenshotsBaseDir: createStoreDir(),
      appStore: {
        success: true,
        localesPushed: ["en-US"],
        failedFields: [{ locale: "en-US", fields: ["name", "subtitle"] }],
        macOS: {
          noMacVersion: false,
          versionString: "1.5.0",
          pushed: [
            { locale: "en-US", fields: ["description"], screenshots: 1 },
          ],
          failed: [],
        },
      },
      googlePlay: { success: true, localesPushed: ["en-US"] },
    });

    assert.deepEqual(receipt.entries, [
      {
        store: "appStore",
        platform: "IOS",
        locale: "en-US",
        fields: { description: "iPhone description" },
        screenshots: { iphone65: [sha("iphone-1")] },
      },
      {
        store: "appStore",
        platform: "MAC_OS",
        locale: "en-US",
        fields: { description: "Mac description" },
        screenshots: { mac: [sha("mac-1")] },
      },
      {
        store: "googlePlay",
        platform: "ANDROID",
        locale: "en-US",
        fields: {
          title: "Example",
          shortDescription: "Short",
          fullDescription: "Full",
        },
        screenshots: { wear: [sha("wear-1")] },
      },
    ]);
  });

  it("records nothing for a failed push", () => {
    const receipt = buildPushReceipt({
      slug: "example",
      asoData,
      pushedAt: new Date("2026-11-19T00:00:00Z"),
      uploadImages: false,
      screenshotsBaseDir: "/missing",
      appStore: {
        success: false,
        error: new Error("boom") as never,
      },
    });

    assert.deepEqual(receipt.entries, []);
  });
});
