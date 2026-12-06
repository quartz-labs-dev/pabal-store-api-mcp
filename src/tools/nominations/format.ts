import type { PushNominationResult } from "@/core/services/app-store-nominations-service";
import type { NominationSummary } from "@/packages/stores/app-store/nominations";

const nominationLines = (nomination: NominationSummary) => {
  const {
    name,
    type,
    state,
    publishStartDate,
    publishEndDate,
    locales,
    deviceFamilies,
    description,
  } = nomination.attributes;
  return [
    `⭐ ${name ?? "(no name)"} · ${nomination.id} · ${state ?? "?"} · ${type ?? "?"}`,
    `   publish ${publishStartDate ?? "?"}${publishEndDate ? ` → ${publishEndDate}` : ""} · ${deviceFamilies?.join(", ") ?? "-"} · ${locales?.join(", ") ?? "-"}`,
    ...(nomination.inAppEventIds.length
      ? [`   events: ${nomination.inAppEventIds.join(", ")}`]
      : []),
    ...(description ? [`   ${description}`] : []),
  ];
};

export const formatNominationsPull = (
  nominations: NominationSummary[]
): string =>
  nominations.length === 0
    ? "No featuring nominations."
    : nominations
        .flatMap((entry) => [...nominationLines(entry), ""])
        .join("\n")
        .trimEnd();

export const formatNominationsPush = (result: PushNominationResult): string => {
  if (result.dryRun)
    return [
      `🔍 Dry run · would ${result.action} the nomination`,
      ...(result.nomination ? nominationLines(result.nomination) : []),
      "",
      "Nothing was changed. Run again without dryRun to save.",
    ].join("\n");
  return [
    `⭐ Featuring nomination · ${result.action}d`,
    ...(result.nomination ? nominationLines(result.nomination) : []),
    "",
    result.submitted
      ? "📨 Submitted to Apple's editorial team."
      : "Saved as a draft, not submitted. Check it in App Store Connect, then run nominations-push again with submit: true.",
  ].join("\n");
};
