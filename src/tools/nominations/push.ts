import {
  AppStoreNominationsService,
  type NominationInput,
} from "@/core/services/app-store-nominations-service";
import { resolveAppStoreBundleId, text } from "../creatives/push";
import { formatNominationsPush } from "./format";

const nominationsService = new AppStoreNominationsService();

interface NominationsPushOptions extends NominationInput {
  app?: string;
  bundleId?: string;
  submit?: boolean;
  dryRun?: boolean;
}

export async function handleNominationsPush(options: NominationsPushOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  const {
    app: _app,
    bundleId: _bundleId,
    submit,
    dryRun,
    ...nomination
  } = options;
  console.error(
    `[MCP] ⭐ Featuring nomination "${nomination.name}" for ${app.bundleId}${dryRun ? " (dry run)" : ""}${submit ? " + submit" : ""}`
  );
  const result = await nominationsService.pushNomination({
    bundleId: app.bundleId,
    nomination,
    submit,
    dryRun,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatNominationsPush(result.data));
}
