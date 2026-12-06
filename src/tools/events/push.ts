import {
  AppStoreEventsService,
  type AppEventInput,
} from "@/core/services/app-store-events-service";
import { resolveAppStoreBundleId, text } from "../creatives/push";
import { formatEventsPush } from "./format";

const eventsService = new AppStoreEventsService();

interface EventsPushOptions extends AppEventInput {
  app?: string;
  bundleId?: string;
  submit?: boolean;
  dryRun?: boolean;
  processingTimeoutMs?: number;
}

export async function handleEventsPush(options: EventsPushOptions) {
  const app = resolveAppStoreBundleId(options);
  if ("error" in app) return text(app.error);
  const {
    app: _app,
    bundleId: _bundleId,
    submit,
    dryRun,
    processingTimeoutMs,
    ...event
  } = options;
  console.error(
    `[MCP] 📅 In-app event "${event.referenceName}" for ${app.bundleId}${dryRun ? " (dry run)" : ""}${submit ? " + submit" : ""}`
  );
  const result = await eventsService.pushEvent({
    bundleId: app.bundleId,
    event,
    submit,
    dryRun,
    processingTimeoutMs,
  });
  if (!result.success) return text(`❌ ${result.error.message}`);
  return text(formatEventsPush(result.data));
}
