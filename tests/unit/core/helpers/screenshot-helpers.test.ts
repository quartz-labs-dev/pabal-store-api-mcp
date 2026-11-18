import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseGooglePlayScreenshots } from "@/core/helpers/screenshot-helpers";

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
