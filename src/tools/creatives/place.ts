import {
  AppStoreCreativesService,
  type CreativePlaceInput,
} from "@/core/services/app-store-creatives-service";
import { formatCreativesPlace } from "./format";
import { resolveAppStoreBundleId, text } from "./push";

const creativesService = new AppStoreCreativesService();

interface CreativesPlaceOptions {
  app?: string;
  bundleId?: string;
  assets: CreativePlaceInput[];
  versionId?: string;
  dryRun?: boolean;
}

export async function handleCreativesPlace(options: CreativesPlaceOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  console.error(
    `[MCP] 📌 Placing ${options.assets.length} creative asset(s) for ${app.bundleId}${options.dryRun ? " (dry run)" : ""}`
  );
  const result = await creativesService.placeApprovedAssets({
    bundleId: app.bundleId,
    assets: options.assets,
    versionId: options.versionId,
    dryRun: options.dryRun,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatCreativesPlace(result.data));
}
