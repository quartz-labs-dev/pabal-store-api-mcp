import { AppStoreNominationsService } from "@/core/services/app-store-nominations-service";
import { resolveAppStoreBundleId, text } from "../creatives/push";
import { formatNominationsPull } from "./format";

const nominationsService = new AppStoreNominationsService();

interface NominationsPullOptions {
  app?: string;
  bundleId?: string;
  includeArchived?: boolean;
}

export async function handleNominationsPull(options: NominationsPullOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  const result = await nominationsService.listNominations({
    bundleId: app.bundleId,
    includeArchived: options.includeArchived,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatNominationsPull(result.data));
}
