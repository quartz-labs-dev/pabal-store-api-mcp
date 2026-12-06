import type {
  AppEventDetails,
  PushAppEventResult,
} from "@/core/services/app-store-events-service";

const scheduleLines = (event: AppEventDetails) =>
  (event.attributes.territorySchedules ?? []).map(
    (schedule) =>
      `   🗓  publish ${schedule.publishStart ?? "?"} · event ${schedule.eventStart ?? "?"} → ${schedule.eventEnd ?? "?"} (${schedule.territories?.length ?? 0} territories)`
  );

export const formatEventsPull = (events: AppEventDetails[]): string => {
  if (events.length === 0) return "No in-app events.";
  const lines: string[] = [];
  for (const event of events) {
    const { referenceName, eventState, badge, purpose, priority, deepLink } =
      event.attributes;
    lines.push(
      `📅 ${referenceName ?? "(no name)"} · ${event.id} · ${eventState ?? "?"}`,
      `   badge ${badge ?? "-"} · purpose ${purpose ?? "-"} · priority ${priority ?? "-"}${deepLink ? ` · ${deepLink}` : ""}`,
      ...scheduleLines(event)
    );
    for (const localization of event.localizations) {
      const media = localization.media
        .map((entry) => `${entry.slot ?? "?"}:${entry.kind}`)
        .join(", ");
      lines.push(
        `   • ${localization.locale}: ${localization.name ?? ""} — ${localization.shortDescription ?? ""}${media ? ` [${media}]` : ""}`
      );
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
};

export const formatEventsPush = (result: PushAppEventResult): string => {
  const verb = result.dryRun ? "Would" : "";
  const lines = [
    `${result.dryRun ? "🔍 Dry run" : "📅 In-app event"} · ${result.action}${result.eventId ? ` ${result.eventId}` : ""}${result.eventState ? ` (${result.eventState})` : ""}`,
    "",
  ];
  for (const localization of result.localizations) {
    lines.push(
      `${localization.error ? "❌" : "✅"} ${localization.locale}: ${verb ? `${verb} ${localization.action}` : localization.action}${localization.id ? ` ${localization.id}` : ""}`
    );
    if (localization.error) lines.push(`   ${localization.error}`);
    for (const media of localization.media) {
      const replaced = media.replacedIds.length
        ? ` (replaces ${media.replacedIds.join(", ")})`
        : "";
      if (result.dryRun)
        lines.push(`   • ${media.slot}: would upload ${media.path}${replaced}`);
      else if (media.error)
        lines.push(`   ❌ ${media.slot}: ${media.path}\n      ${media.error}`);
      else
        lines.push(
          `   ✅ ${media.slot}: ${media.id} ${media.state ?? ""}${replaced}`
        );
    }
  }
  lines.push("");
  if (result.dryRun)
    lines.push("Nothing was changed. Run again without dryRun to save.");
  else if (result.submitError)
    lines.push(`❌ Review submission: ${result.submitError}`);
  else if (result.reviewSubmissionId)
    lines.push(`📨 Submitted for review: ${result.reviewSubmissionId}`);
  else
    lines.push(
      "Saved as a draft, not submitted. Check it in App Store Connect, then run events-push again with submit: true."
    );
  return lines.join("\n");
};
