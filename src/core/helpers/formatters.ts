import type { MacPushSummary } from "@/core/services/app-store-mac-push";
import type {
  PushAsoResult,
  PushFailedFields,
  UpdatedReleaseNotesResult,
} from "@/core/services/types";

const fieldDisplayNames: Record<string, string> = {
  name: "Name",
  subtitle: "Subtitle",
};

function formatFailedFields(failedFields: PushFailedFields[]): string {
  return failedFields
    .map((f) => {
      const fieldNames = f.fields.map(
        (field) => fieldDisplayNames[field] || field
      );
      return `   • ${f.locale}: ${fieldNames.join(", ")}`;
    })
    .join("\n");
}

const formatMacSummary = (macOS: MacPushSummary): string => {
  if (macOS.noMacVersion) {
    return "⏭️  macOS: Mac data found but the app has no macOS version";
  }
  const icon = macOS.failed.length > 0 ? "⚠️" : "✅";
  const version = macOS.versionString ? ` ${macOS.versionString}` : "";
  const lines = [
    `${icon} macOS${version}: ${macOS.pushed.length} locales pushed`,
    ...macOS.failed.map((fail) => `   • ${fail.locale}: ${fail.error}`),
  ];
  return lines.join("\n");
};

export function formatPushResult(
  storeLabel: "App Store" | "Google Play",
  result: PushAsoResult
): string {
  const base = formatPushResultBase(storeLabel, result);
  return result.success && result.macOS
    ? `${base}\n${formatMacSummary(result.macOS)}`
    : base;
}

function formatPushResultBase(
  storeLabel: "App Store" | "Google Play",
  result: PushAsoResult
): string {
  if (!result.success) {
    if (result.needsNewVersion && result.versionInfo) {
      const { versionString, versionId } = result.versionInfo;
      return `✅ New version ${versionString} created (Version ID: ${versionId})`;
    }
    return `❌ ${storeLabel} push failed: ${result.error.message}`;
  }

  if (result.failedFields && result.failedFields.length > 0) {
    return `⚠️  ${storeLabel} data pushed with partial failures (${result.localesPushed.length} locales)\n${formatFailedFields(
      result.failedFields
    )}`;
  }

  return `✅ ${storeLabel} data pushed (${result.localesPushed.length} locales)`;
}

export const formatReleaseNotesUpdate = (
  storeLabel: "App Store" | "App Store (macOS)" | "Google Play",
  result: UpdatedReleaseNotesResult
): string[] => {
  const lines: string[] = [];
  lines.push(`**${storeLabel}**`);
  if (result.updated.length > 0) {
    lines.push(`  ✅ Updated: ${result.updated.join(", ")}`);
  }
  if (result.failed.length > 0) {
    for (const fail of result.failed) {
      lines.push(`  ❌ ${fail.locale}: ${fail.error}`);
    }
  }
  return lines;
};
