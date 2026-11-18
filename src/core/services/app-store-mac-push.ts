import type {
  AppStoreAsoData,
  AppStoreMacAsoData,
} from "@/packages/configs/aso-config/types";
import type { AppStoreClient } from "@/packages/stores/app-store/client";

export const MAC_SCREENSHOT_DISPLAY_TYPE = "APP_DESKTOP";

export interface MacScreenshotUpload {
  path: string;
  displayType: string;
  filename: string;
}

export interface MacPushSummary {
  /** The app has no macOS version, so nothing was written. */
  noMacVersion: boolean;
  versionString?: string;
  pushed: { locale: string; fields: string[]; screenshots: number }[];
  failed: { locale: string; error: string }[];
}

export const resolveMacScreenshotUploads = (
  screenshotsBaseDir: string,
  macOS: AppStoreMacAsoData | undefined
): MacScreenshotUpload[] =>
  (macOS?.screenshots?.mac ?? []).map((relativePath) => ({
    path: `${screenshotsBaseDir}/${relativePath}`,
    displayType: MAC_SCREENSHOT_DISPLAY_TYPE,
    filename: relativePath.split("/").pop() || relativePath,
  }));

/**
 * Pushes each locale's `macOS` block to the app's latest macOS version. A
 * locale without a block, or a block without screenshots, is left alone on
 * the store. Failures are collected per locale instead of thrown, so a Mac
 * version in review never fails (or auto-versions) the iOS push.
 */
export const pushMacAsoForLocales = async ({
  client,
  locales,
  localesToPush,
  uploadImages,
  screenshotsBaseDir,
  imageUploadTimeoutMs,
}: {
  client: Pick<
    AppStoreClient,
    "getLatestVersion" | "pushMacAsoData" | "uploadScreenshotsForLocale"
  >;
  locales: Record<string, AppStoreAsoData>;
  localesToPush: string[];
  uploadImages: boolean;
  screenshotsBaseDir?: string;
  imageUploadTimeoutMs?: number;
}): Promise<MacPushSummary | undefined> => {
  const targets = localesToPush.filter((locale) => locales[locale]?.macOS);
  if (targets.length === 0) return undefined;

  const version = await client.getLatestVersion("MAC_OS");
  if (!version) {
    console.error(
      `[AppStore]   ⏭️  Mac copy found for ${targets.join(", ")} but the app has no macOS version`
    );
    return { noMacVersion: true, pushed: [], failed: [] };
  }

  const summary: MacPushSummary = {
    noMacVersion: false,
    versionString: version.attributes?.versionString,
    pushed: [],
    failed: [],
  };

  for (const locale of targets) {
    const macOS = locales[locale].macOS!;
    try {
      const fields = await client.pushMacAsoData(version.id, locale, macOS);

      const uploads =
        uploadImages && screenshotsBaseDir
          ? resolveMacScreenshotUploads(screenshotsBaseDir, macOS)
          : [];
      if (uploads.length > 0) {
        const uploadResult = await client.uploadScreenshotsForLocale({
          locale,
          screenshots: uploads,
          imageUploadTimeoutMs,
          platform: "MAC_OS",
        });
        if (uploadResult.failed > 0) {
          throw new Error(
            `Mac screenshot upload reported ${uploadResult.failed} failed files`
          );
        }
      }

      summary.pushed.push({ locale, fields, screenshots: uploads.length });
      console.error(
        `[AppStore]   ✅ macOS ${locale}: ${fields.join(", ") || "no text"}, ${uploads.length} screenshots`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      summary.failed.push({ locale, error: message });
      console.error(`[AppStore]   ❌ macOS ${locale}: ${message}`);
    }
  }

  return summary;
};
