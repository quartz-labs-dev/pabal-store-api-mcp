import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  parseAppStoreScreenshotFilename,
  parseGooglePlayScreenshots,
} from "@/core/helpers/screenshot-helpers";
import { SCREENSHOT_TYPE_MAP } from "@/packages/stores/app-store/constants";

describe("parseGooglePlayScreenshots", () => {
  it("lists a locale's Wear OS files in order, and none for other locales", () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "pabal-play-shots-"));
    for (const name of [
      "phone-1.png",
      "phone-2.png",
      "wear-2.png",
      "wear-1.png",
    ]) {
      fs.mkdirSync(path.join(baseDir, "en-US"), { recursive: true });
      fs.writeFileSync(path.join(baseDir, "en-US", name), "fixture");
    }
    fs.mkdirSync(path.join(baseDir, "ko-KR"), { recursive: true });
    fs.writeFileSync(path.join(baseDir, "ko-KR", "phone-1.png"), "fixture");

    assert.deepEqual(parseGooglePlayScreenshots(baseDir, "en-US").wear, [
      `${baseDir}/en-US/wear-1.png`,
      `${baseDir}/en-US/wear-2.png`,
    ]);
    assert.deepEqual(parseGooglePlayScreenshots(baseDir, "ko-KR").wear, []);
  });
});

describe("parseAppStoreScreenshotFilename", () => {
  it("maps iphoneDuo files to the APP_IPHONE_DUO display type", () => {
    assert.deepEqual(parseAppStoreScreenshotFilename("iphoneDuo-3.png", "/x"), {
      filename: "iphoneDuo-3.png",
      path: "/x/iphoneDuo-3.png",
      deviceType: "APP_IPHONE_DUO",
      order: 3,
    });
  });
});

describe("SCREENSHOT_TYPE_MAP", () => {
  it("pulls APP_IPHONE_DUO sets into iphoneDuo", () => {
    assert.equal(SCREENSHOT_TYPE_MAP.APP_IPHONE_DUO, "iphoneDuo");
  });
});
