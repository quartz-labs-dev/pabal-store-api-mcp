import type {
  CreativeAssetResult,
  PlaceCreativesResult,
  PushCreativesResult,
} from "@/core/services/app-store-creatives-service";
import type { PlacementSpec } from "@/packages/stores/app-store/asset-library";

const specLine = (spec: PlacementSpec) =>
  `ℹ️  ${spec.placementType} (${spec.placementGroup}, max ${spec.maxCount}): video ${spec.videoSizes.join(", ") || "-"} @ ${spec.videoFrameRates.join("/") || "-"}fps ${spec.videoDuration?.min ?? ""}–${spec.videoDuration?.max ?? ""}; image ${spec.imageSizes.join(", ") || "-"}`;

const localeLines = (asset: CreativeAssetResult, dryRun: boolean) =>
  asset.locales.map((locale) => {
    const replaced = locale.replacedPlacementIds.length
      ? ` (replaces ${locale.replacedPlacementIds.join(", ")})`
      : "";
    if (dryRun) return `   • ${locale.locale}: would place${replaced}`;
    if (locale.error) return `   ❌ ${locale.locale}: ${locale.error}`;
    return `   ✅ ${locale.locale}: placement ${locale.placementId}${replaced}`;
  });

const assetHead = (asset: CreativeAssetResult) =>
  `${asset.error ? "❌" : "✅"} ${asset.placement} · ${asset.path ?? asset.assetId} (${asset.kind})${asset.assetId && asset.path ? ` → ${asset.assetId}` : ""}${asset.assetState ? ` ${asset.assetState}` : ""}`;

export const formatCreativesPush = (result: PushCreativesResult): string => {
  const where =
    result.target === "version"
      ? `version ${result.versionString ?? result.versionId}`
      : "standalone review (no editable version)";
  const lines = [
    `${result.dryRun ? "🔍 Dry run" : "📤 Creative assets"} · ${where}`,
    "",
    ...result.specs.map(specLine),
    "",
  ];
  for (const asset of result.assets) {
    lines.push(assetHead(asset));
    if (asset.error) lines.push(`   ${asset.error}`);
    lines.push(...localeLines(asset, result.dryRun));
  }
  lines.push("");
  if (result.target === "version")
    lines.push(
      result.dryRun
        ? "Would upload each file once and place it on the listed locales."
        : "Placements go to App Review with the App Store version. Submit the version to publish them."
    );
  else if (result.dryRun)
    lines.push(
      "Would upload each file once and submit them for review on their own. Place them with creatives-place after approval."
    );
  else if (result.submitError)
    lines.push(`❌ Review submission failed: ${result.submitError}`);
  else if (result.reviewSubmissionId)
    lines.push(
      `📨 Submitted for review on their own: ${result.reviewSubmissionId}. Once approved, run creatives-place with these asset IDs to put them on the live version.`
    );
  return lines.join("\n");
};

export const formatCreativesPlace = (result: PlaceCreativesResult): string => {
  const lines = [
    `${result.dryRun ? "🔍 Dry run" : "📌 Creative placements"} · version ${result.versionString ?? result.versionId} (${result.versionState ?? "unknown"})`,
    "",
    ...result.specs.map(specLine),
    "",
  ];
  for (const asset of result.assets) {
    lines.push(assetHead(asset));
    lines.push(...localeLines(asset, result.dryRun));
  }
  if (!result.dryRun)
    lines.push(
      "",
      result.versionState === "PREPARE_FOR_SUBMISSION"
        ? "Placements go to App Review with this version."
        : "Placed on a version that is not editable; check the product page to confirm it went live."
    );
  return lines.join("\n");
};
