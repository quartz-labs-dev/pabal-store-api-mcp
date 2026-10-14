import { AppResolutionService } from "@/core/services/app-resolution-service";
import {
  AppStoreCreativesService,
  type CreativeAssetInput,
  type CreativePushTarget,
} from "@/core/services/app-store-creatives-service";
import { formatCreativesPush } from "./format";

const appResolutionService = new AppResolutionService();
const creativesService = new AppStoreCreativesService();

interface CreativesPushOptions {
  app?: string;
  bundleId?: string;
  assets: CreativeAssetInput[];
  target?: CreativePushTarget;
  versionId?: string;
  dryRun?: boolean;
  processingTimeoutMs?: number;
}

export const text = (value: string) => ({
  content: [{ type: "text" as const, text: value }],
});

export const resolveAppStoreBundleId = (options: {
  app?: string;
  bundleId?: string;
}): { bundleId: string } | { error: string } => {
  const resolved = appResolutionService.resolve({
    slug: options.app,
    bundleId: options.bundleId,
  });
  if (!resolved.success) return { error: resolved.error.message };
  if (!resolved.data.hasAppStore || !resolved.data.bundleId)
    return { error: "❌ This app has no App Store bundle ID registered." };
  return { bundleId: resolved.data.bundleId };
};

export async function handleCreativesPush(options: CreativesPushOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  console.error(
    `[MCP] 🎬 Creative assets: ${options.assets.length} file(s) for ${app.bundleId} (target ${options.target ?? "auto"}${options.dryRun ? ", dry run" : ""})`
  );
  const result = await creativesService.pushCreativeAssets({
    bundleId: app.bundleId,
    assets: options.assets,
    target: options.target,
    versionId: options.versionId,
    dryRun: options.dryRun,
    processingTimeoutMs: options.processingTimeoutMs,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatCreativesPush(result.data));
}
