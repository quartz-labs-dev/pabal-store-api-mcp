import { AppStoreEventsService } from "@/core/services/app-store-events-service";
import { resolveAppStoreBundleId, text } from "../creatives/push";
import { formatEventsPull } from "./format";

const eventsService = new AppStoreEventsService();

interface EventsPullOptions {
  app?: string;
  bundleId?: string;
  includeClosed?: boolean;
}

export async function handleEventsPull(options: EventsPullOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  const result = await eventsService.listEvents({
    bundleId: app.bundleId,
    includeClosed: options.includeClosed,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatEventsPull(result.data));
}
