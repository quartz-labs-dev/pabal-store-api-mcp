import type { StoreType } from "@/packages/configs/aso-config/types";
import {
  isGooglePlayMultilingual,
  isAppStoreMultilingual,
  loadAsoData,
  getAsoDir,
  getAsoDataPaths,
  getAsoPushDir,
} from "@/packages/configs/aso-config/utils";
import { loadConfig } from "@/packages/configs/secrets-config/config";
import { existsSync } from "node:fs";
import { AppResolutionService } from "@/core/services/app-resolution-service";
import { AppStoreService } from "@/core/services/app-store-service";
import { GooglePlayService } from "@/core/services/google-play-service";
import { formatPushResult } from "@/core/helpers/formatters";
import type { PushAsoResult } from "@/core/services/types";
import {
  buildPushReceipt,
  writePushReceipt,
} from "@/core/workflows/push-receipt";
import { join } from "node:path";

const DEFAULT_IMAGE_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_IMAGE_LOCALE_BATCH_SIZE = 1;

const appResolutionService = new AppResolutionService();
const appStoreService = new AppStoreService();
const googlePlayService = new GooglePlayService();

interface AsoPushOptions {
  app?: string; // Registered app slug
  packageName?: string; // For Google Play
  bundleId?: string; // For App Store
  store?: StoreType;
  uploadImages?: boolean;
  locales?: string[];
  imageUploadTimeoutMs?: number;
  imageLocaleBatchSize?: number;
  dryRun?: boolean;
}

export async function handleAsoPush(options: AsoPushOptions) {
  const {
    store = "both",
    uploadImages = false,
    locales,
    dryRun = false,
  } = options;
  const imageUploadTimeoutMs =
    options.imageUploadTimeoutMs ??
    (uploadImages ? DEFAULT_IMAGE_UPLOAD_TIMEOUT_MS : undefined);
  const imageLocaleBatchSize =
    options.imageLocaleBatchSize ??
    (uploadImages ? DEFAULT_IMAGE_LOCALE_BATCH_SIZE : undefined);

  const resolved = appResolutionService.resolve({
    slug: options.app,
    packageName: options.packageName,
    bundleId: options.bundleId,
  });

  if (!resolved.success) {
    return {
      content: [
        {
          type: "text" as const,
          text: resolved.error.message,
        },
      ],
    };
  }

  const { slug, packageName, bundleId, hasAppStore, hasGooglePlay } =
    resolved.data;

  console.error(`[MCP] 📤 Pushing ASO data`);
  console.error(`[MCP]   Store: ${store}`);
  console.error(`[MCP]   App: ${slug}`);
  if (packageName) console.error(`[MCP]   Package Name: ${packageName}`);
  if (bundleId) console.error(`[MCP]   Bundle ID: ${bundleId}`);
  console.error(`[MCP]   Upload Images: ${uploadImages ? "Yes" : "No"}`);
  if (uploadImages) {
    console.error(
      `[MCP]   Image Upload Mode: overwrite screenshots only (videos preserved)`
    );
  }
  if (locales?.length) console.error(`[MCP]   Locales: ${locales.join(", ")}`);
  if (imageUploadTimeoutMs) {
    console.error(`[MCP]   Image Upload Timeout: ${imageUploadTimeoutMs}ms`);
  }
  if (imageLocaleBatchSize) {
    console.error(`[MCP]   Image Locale Batch Size: ${imageLocaleBatchSize}`);
  }
  console.error(`[MCP]   Mode: ${dryRun ? "Dry run" : "Actual push"}`);

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [
        { type: "text" as const, text: `❌ Failed to load config: ${message}` },
      ],
      isError: true,
    };
  }

  // Load local data from ASO directory
  const asoDir = getAsoPushDir();
  const { googlePlay: googlePlayDataPath, appStore: appStoreDataPath } =
    getAsoDataPaths(slug, asoDir);

  console.error(`[MCP]   📁 ASO Directory: ${asoDir}`);
  console.error(`[MCP]   📁 Base ASO Dir: ${getAsoDir()}`);
  console.error(`[MCP]   🔍 Checking data files...`);
  console.error(`[MCP]     Google Play: ${googlePlayDataPath}`);
  console.error(
    `[MCP]       Exists: ${existsSync(googlePlayDataPath) ? "✅ Yes" : "❌ No"}`
  );
  console.error(`[MCP]     App Store: ${appStoreDataPath}`);
  console.error(
    `[MCP]       Exists: ${existsSync(appStoreDataPath) ? "✅ Yes" : "❌ No"}`
  );

  let configData;
  try {
    configData = loadAsoData(slug, { asoDir });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: "text" as const,
          text: `❌ Failed to load ASO data: ${message}`,
        },
      ],
      isError: true,
    };
  }

  console.error(`[MCP]   📊 Loaded data status:`);
  console.error(
    `[MCP]     Google Play: ${
      configData.googlePlay ? "✅ Loaded" : "❌ Not found"
    }`
  );
  if (configData.googlePlay) {
    const gpData = configData.googlePlay;
    if (isGooglePlayMultilingual(gpData)) {
      const locales = Object.keys(gpData.locales);
      console.error(
        `[MCP]       Locales: ${locales.join(", ")} (${locales.length} total)`
      );
    } else {
      console.error(
        `[MCP]       Language: ${gpData.defaultLanguage || "unknown"}`
      );
    }
  }
  console.error(
    `[MCP]     App Store: ${configData.appStore ? "✅ Loaded" : "❌ Not found"}`
  );
  if (configData.appStore) {
    const asData = configData.appStore;
    if (isAppStoreMultilingual(asData)) {
      const locales = Object.keys(asData.locales);
      console.error(
        `[MCP]       Locales: ${locales.join(", ")} (${locales.length} total)`
      );
    } else {
      console.error(`[MCP]       Locale: ${asData.locale || "unknown"}`);
    }
  }

  if (!configData.googlePlay && !configData.appStore) {
    const errorDetails = `❌ No ASO data found for ${slug}.

📁 Expected paths:
   Google Play: ${googlePlayDataPath}
   App Store: ${appStoreDataPath}

💡 To fix this:
   1. Run \`aso-pull\` to fetch data from stores
   2. Or ensure data exists at the paths above
   3. Check that data directory is set correctly (current: ${getAsoDir()})`;

    console.error(`[MCP]   ${errorDetails}`);
    return {
      content: [{ type: "text" as const, text: errorDetails }],
    };
  }

  if (dryRun) {
    return {
      content: [
        {
          type: "text" as const,
          text: `📋 Dry run - Data that would be pushed:\n${JSON.stringify(
            configData,
            null,
            2
          )}${
            uploadImages
              ? "\n\nImage upload mode: overwrite screenshots only; videos/app previews are preserved."
              : ""
          }`,
        },
      ],
    };
  }

  const results: string[] = [];
  let googlePlayResult: PushAsoResult | undefined;
  let appStoreResult: PushAsoResult | undefined;

  // Push to Google Play
  if (store === "googlePlay" || store === "both") {
    if (!hasGooglePlay) {
      results.push(`⏭️  Skipping Google Play (not registered for Google Play)`);
    } else {
      googlePlayResult = await googlePlayService.pushAsoData({
        config,
        packageName,
        localAsoData: configData,
        googlePlayDataPath,
        uploadImages,
        locales,
        imageUploadTimeoutMs,
        imageLocaleBatchSize,
        slug,
      });
      results.push(formatPushResult("Google Play", googlePlayResult));
    }
  }

  // Push to App Store
  if (store === "appStore" || store === "both") {
    if (!hasAppStore) {
      results.push(`⏭️  Skipping App Store (not registered for App Store)`);
    } else {
      appStoreResult = await appStoreService.pushAsoData({
        config,
        bundleId,
        localAsoData: configData,
        appStoreDataPath,
        uploadImages,
        locales,
        imageUploadTimeoutMs,
        slug,
      });
      results.push(formatPushResult("App Store", appStoreResult));
    }
  }

  const receipt = buildPushReceipt({
    slug,
    asoData: configData,
    pushedAt: new Date(),
    uploadImages,
    screenshotsBaseDir: join(getAsoPushDir(), "products", slug, "store"),
    appStore: appStoreResult,
    googlePlay: googlePlayResult,
  });
  if (receipt.entries.length > 0) {
    try {
      const receiptPath = writePushReceipt(getAsoDir(), receipt);
      results.push(`🧾 Push receipt: ${receiptPath}`);
    } catch (error) {
      results.push(
        `⚠️  Push receipt not written: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  return {
    content: [
      {
        type: "text" as const,
        text: `📤 ASO Push Results:\n${results.join("\n")}`,
      },
    ],
  };
}
