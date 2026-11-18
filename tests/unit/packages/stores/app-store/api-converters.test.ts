import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  convertToMacAsoData,
  sortReleaseNotes,
} from "@/packages/stores/app-store/api-converters";
import { SCREENSHOT_TYPE_MAP } from "@/packages/stores/app-store/constants";

describe("app-store api-converters", () => {
  it("keeps iOS and macOS notes that share a version string", () => {
    const notes = sortReleaseNotes([
      {
        versionString: "1.5.0",
        platform: "IOS",
        releaseNotes: { "en-US": "iPhone" },
      },
      {
        versionString: "1.5.0",
        platform: "MAC_OS",
        releaseNotes: { "en-US": "Mac" },
      },
      {
        versionString: "1.4.0",
        platform: "IOS",
        releaseNotes: { "en-US": "Old" },
      },
    ]);

    assert.deepEqual(
      notes.map((note) => `${note.platform} ${note.versionString}`),
      ["IOS 1.5.0", "MAC_OS 1.5.0", "IOS 1.4.0"]
    );
  });

  it("reads Mac screenshot sets as the mac key", () => {
    assert.equal(SCREENSHOT_TYPE_MAP.APP_DESKTOP, "mac");
  });

  it("keeps only the Mac fields a macOS localization has", () => {
    assert.deepEqual(
      convertToMacAsoData(
        {
          id: "loc",
          type: "appStoreVersionLocalizations",
          attributes: { locale: "en-US", description: "Mac", keywords: "" },
        } as never,
        { mac: ["https://example.com/{w}x{h}.{f}"] }
      ),
      {
        description: "Mac",
        screenshots: { mac: ["https://example.com/{w}x{h}.{f}"] },
      }
    );
  });
});
