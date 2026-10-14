import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import { AppError } from "@/packages/common/errors/app-error";
import { ERROR_CODES } from "@/packages/common/errors/error-codes";
import { HTTP_STATUS } from "@/packages/common/errors/status-codes";
import type { AppStoreClient } from "@/packages/stores/app-store/client";
import type { AppStoreVersion } from "@/packages/stores/app-store/types";
import {
  commitAsset,
  createPlacement,
  deletePlacement,
  findAsset,
  getAssetLibraryId,
  getAssetState,
  getCreativePlacementSpec,
  listPlacements,
  reserveAsset,
  submitAssetsForReview,
  uploadParts,
  type AssetKind,
  type AssetState,
  type CreativePlacementType,
  type PlacementSpec,
} from "@/packages/stores/app-store/asset-library";
import { createAppStoreClient } from "@/core/clients/app-store-factory";
import {
  serviceFailure,
  serviceSuccess,
  toServiceResult,
} from "./service-helpers";
import type { ServiceResult } from "./types";

export type CreativePlacement = "header" | "search";
// version: place on the editable App Store version, reviewed with it.
// standalone: submit the assets for review on their own, place them later.
export type CreativePushTarget = "auto" | "version" | "standalone";

export interface CreativeAssetInput {
  path: string;
  placement: CreativePlacement;
  // Required when placing on a version; kept for the later place step otherwise.
  locales?: string[];
  previewFrameTimeCode?: string;
  referenceName?: string;
}

export interface CreativePlaceInput {
  assetId: string;
  placement: CreativePlacement;
  locales: string[];
}

export interface CreativeLocaleResult {
  locale: string;
  replacedPlacementIds: string[];
  placementId?: string;
  error?: string;
}

export interface CreativeAssetResult {
  path?: string;
  placement: CreativePlacement;
  kind: AssetKind;
  assetId?: string;
  assetState?: AssetState;
  error?: string;
  locales: CreativeLocaleResult[];
}

export interface PushCreativesResult {
  dryRun: boolean;
  target: "version" | "standalone";
  versionId?: string;
  versionString?: string;
  specs: PlacementSpec[];
  assets: CreativeAssetResult[];
  reviewSubmissionId?: string;
  submitError?: string;
}

export interface PlaceCreativesResult {
  dryRun: boolean;
  versionId: string;
  versionString?: string;
  versionState?: string;
  specs: PlacementSpec[];
  assets: CreativeAssetResult[];
}

const PLACEMENT_TYPES: Record<CreativePlacement, CreativePlacementType> = {
  header: "PRODUCT_PAGE_HEADER_ASSET",
  search: "APP_STORE_SEARCH_RESULTS_ASSET",
};

const KIND_BY_EXTENSION: Record<string, AssetKind> = {
  ".mp4": "video",
  ".mov": "video",
  ".m4v": "video",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
};

// Processed and placeable, or already further along in review.
const READY_STATES: AssetState[] = [
  "PREPARE_FOR_SUBMISSION",
  "COMPLETE",
  "READY_FOR_REVIEW",
  "WAITING_FOR_REVIEW",
  "IN_REVIEW",
  "ACCEPTED",
  "APPROVED",
];

const EDITABLE_VERSION_STATE = "PREPARE_FOR_SUBMISSION";
const LIVE_VERSION_STATE = "READY_FOR_SALE";
const DEFAULT_PROCESSING_TIMEOUT_MS = 15 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 10 * 1000;

const invalid = <T>(message: string) =>
  serviceFailure<T>(
    AppError.validation(ERROR_CODES.APP_STORE_CREATIVES_INVALID_INPUT, message)
  );

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const failed = <T>(error: unknown, message: string) =>
  serviceFailure<T>(
    AppError.wrap(
      error,
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.APP_STORE_CREATIVES_PUSH_FAILED,
      `${message}: ${messageOf(error)}`
    )
  );

export class AppStoreCreativesService {
  createClient(bundleId: string): ServiceResult<AppStoreClient> {
    return toServiceResult(createAppStoreClient({ bundleId }));
  }

  /**
   * Uploads each file to the app's asset library once. With an editable App
   * Store version, places it on the listed locales of that version (reviewed
   * with the version). Without one, submits the uploads for review on their
   * own; place them on the live version with `placeApprovedAssets` once Apple
   * approves them.
   */
  async pushCreativeAssets(options: {
    bundleId: string;
    assets: CreativeAssetInput[];
    target?: CreativePushTarget;
    versionId?: string;
    dryRun?: boolean;
    processingTimeoutMs?: number;
    pollIntervalMs?: number;
    client?: AppStoreClient;
  }): Promise<ServiceResult<PushCreativesResult>> {
    const {
      assets,
      target = "auto",
      dryRun = false,
      processingTimeoutMs = DEFAULT_PROCESSING_TIMEOUT_MS,
      pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    } = options;
    if (assets.length === 0) return invalid("No creative assets to push.");

    const files = new Map<string, { kind: AssetKind; size: number }>();
    for (const asset of assets) {
      if (!existsSync(asset.path))
        return invalid(`File not found: ${asset.path}`);
      const kind = KIND_BY_EXTENSION[extname(asset.path).toLowerCase()];
      if (!kind)
        return invalid(
          `Unsupported file type: ${asset.path} (use .mp4, .mov, .m4v, .png, .jpg)`
        );
      files.set(asset.path, { kind, size: statSync(asset.path).size });
    }

    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;

    try {
      const versions = await client.getAllVersions();
      const version = options.versionId
        ? versions.find((entry) => entry.id === options.versionId)
        : versions.find(
            (entry) =>
              entry.attributes?.appStoreState === EDITABLE_VERSION_STATE
          );
      if (options.versionId && !version)
        return invalid(`App Store version ${options.versionId} not found.`);
      const mode =
        target === "auto" ? (version ? "version" : "standalone") : target;
      if (mode === "version" && !version)
        return serviceFailure(
          AppError.notFound(
            ERROR_CODES.APP_STORE_VERSION_NOT_EDITABLE,
            'No editable App Store version (PREPARE_FOR_SUBMISSION). Use target "standalone" to submit the assets on their own.'
          )
        );

      let localizations = new Map<string, string>();
      if (mode === "version") {
        const missingLocales = assets.filter((asset) => !asset.locales?.length);
        if (missingLocales.length > 0)
          return invalid(
            `No locales listed for ${missingLocales.map((asset) => asset.path).join(", ")}`
          );
        const loaded = await this.loadLocalizations(
          client,
          version!,
          assets.flatMap((asset) => asset.locales ?? [])
        );
        if (!loaded.success) return serviceFailure(loaded.error);
        localizations = loaded.data;
      }

      const specs = await this.loadSpecs(
        client,
        assets.map((asset) => asset.placement)
      );
      for (const asset of assets) {
        const spec = specs.get(asset.placement)!;
        const file = files.get(asset.path)!;
        const extension = extname(asset.path).toLowerCase();
        if (!spec.acceptsCategories.includes("CREATIVE_ASSETS"))
          return invalid(
            `${spec.placementType} does not accept creative assets.`
          );
        if (
          spec.fileExtensions.length > 0 &&
          !spec.fileExtensions.includes(extension)
        )
          return invalid(
            `${asset.path}: ${spec.placementType} accepts ${spec.fileExtensions.join(", ")}`
          );
        if (spec.maxFileSize && file.size > spec.maxFileSize)
          return invalid(
            `${asset.path} is ${file.size} bytes; the limit is ${spec.maxFileSize}.`
          );
      }

      const appId = await client.getAppId();
      const libraryId = await getAssetLibraryId(client, appId);
      const results: CreativeAssetResult[] = [];

      for (const asset of assets) {
        const spec = specs.get(asset.placement)!;
        const { kind, size } = files.get(asset.path)!;
        const result: CreativeAssetResult = {
          path: asset.path,
          placement: asset.placement,
          kind,
          locales: [],
        };
        results.push(result);

        if (!dryRun) {
          try {
            result.assetId = await this.uploadAsset(client, {
              kind,
              size,
              libraryId,
              asset,
            });
            result.assetState = await this.waitForProcessing(
              client,
              kind,
              result.assetId,
              processingTimeoutMs,
              pollIntervalMs
            );
          } catch (error) {
            result.error = messageOf(error);
            continue;
          }
        }
        if (mode === "version")
          result.locales = await this.placeOnLocales(client, {
            spec,
            kind,
            assetId: result.assetId,
            locales: asset.locales ?? [],
            localizations,
            dryRun,
          });
      }

      const output: PushCreativesResult = {
        dryRun,
        target: mode,
        versionId: version?.id,
        versionString: version?.attributes?.versionString,
        specs: [...specs.values()],
        assets: results,
      };
      if (mode === "standalone" && !dryRun) {
        const uploaded = results.flatMap((result) =>
          result.assetId && !result.error
            ? [{ kind: result.kind, id: result.assetId }]
            : []
        );
        if (uploaded.length > 0) {
          try {
            output.reviewSubmissionId = await submitAssetsForReview(
              client,
              appId,
              uploaded
            );
          } catch (error) {
            output.submitError = messageOf(error);
          }
        }
      }
      // Per-asset and per-locale errors stay in the result, so a partial push
      // reports exactly what changed.
      return serviceSuccess(output);
    } catch (error) {
      return failed(error, "Failed to push App Store creative assets");
    }
  }

  /**
   * Places assets already in the library on a version's locales, replacing what
   * each slot held. Defaults to the editable version, else the live one. A live
   * version only takes approved assets; there the change goes live without a
   * new release.
   */
  async placeApprovedAssets(options: {
    bundleId: string;
    assets: CreativePlaceInput[];
    versionId?: string;
    dryRun?: boolean;
    client?: AppStoreClient;
  }): Promise<ServiceResult<PlaceCreativesResult>> {
    const { assets, dryRun = false } = options;
    if (assets.length === 0) return invalid("No creative assets to place.");
    if (assets.some((asset) => asset.locales.length === 0))
      return invalid("Every asset needs at least one locale.");

    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;

    try {
      const versions = await client.getAllVersions();
      const version = options.versionId
        ? versions.find((entry) => entry.id === options.versionId)
        : (versions.find(
            (entry) =>
              entry.attributes?.appStoreState === EDITABLE_VERSION_STATE
          ) ??
          versions.find(
            (entry) => entry.attributes?.appStoreState === LIVE_VERSION_STATE
          ));
      if (!version)
        return invalid(
          options.versionId
            ? `App Store version ${options.versionId} not found.`
            : "No editable or live App Store version to place on."
        );
      const versionState = version.attributes?.appStoreState;
      const isEditable = versionState === EDITABLE_VERSION_STATE;

      const found = new Map<string, { kind: AssetKind; state?: AssetState }>();
      for (const asset of assets) {
        const info = await findAsset(client, asset.assetId);
        if (!isEditable && info.state !== "APPROVED")
          return invalid(
            `Asset ${asset.assetId} is ${info.state ?? "unknown"}; a version that is not editable (${versionState}) only takes approved assets.`
          );
        found.set(asset.assetId, info);
      }

      const loaded = await this.loadLocalizations(
        client,
        version,
        assets.flatMap((asset) => asset.locales)
      );
      if (!loaded.success) return serviceFailure(loaded.error);
      const specs = await this.loadSpecs(
        client,
        assets.map((asset) => asset.placement)
      );

      const results: CreativeAssetResult[] = [];
      for (const asset of assets) {
        const { kind, state } = found.get(asset.assetId)!;
        results.push({
          placement: asset.placement,
          kind,
          assetId: asset.assetId,
          assetState: state,
          locales: await this.placeOnLocales(client, {
            spec: specs.get(asset.placement)!,
            kind,
            assetId: asset.assetId,
            locales: asset.locales,
            localizations: loaded.data,
            dryRun,
          }),
        });
      }
      return serviceSuccess({
        dryRun,
        versionId: version.id,
        versionString: version.attributes?.versionString,
        versionState,
        specs: [...specs.values()],
        assets: results,
      });
    } catch (error) {
      return failed(error, "Failed to place App Store creative assets");
    }
  }

  private resolveClient(
    bundleId: string,
    existing?: AppStoreClient
  ): ServiceResult<AppStoreClient> {
    return existing ? serviceSuccess(existing) : this.createClient(bundleId);
  }

  private async loadLocalizations(
    client: AppStoreClient,
    version: AppStoreVersion,
    locales: string[]
  ): Promise<ServiceResult<Map<string, string>>> {
    const localizations = new Map(
      (await client.listVersionLocalizations(version.id)).map((entry) => [
        entry.locale,
        entry.id,
      ])
    );
    const missing = [...new Set(locales)].filter(
      (locale) => !localizations.has(locale)
    );
    if (missing.length > 0)
      return invalid(
        `Version ${version.attributes?.versionString ?? version.id} has no localization for: ${missing.join(", ")}. Available: ${[...localizations.keys()].join(", ")}`
      );
    return serviceSuccess(localizations);
  }

  private async loadSpecs(
    client: AppStoreClient,
    placements: CreativePlacement[]
  ): Promise<Map<CreativePlacement, PlacementSpec>> {
    const specs = new Map<CreativePlacement, PlacementSpec>();
    for (const placement of new Set(placements))
      specs.set(
        placement,
        await getCreativePlacementSpec(client, PLACEMENT_TYPES[placement])
      );
    return specs;
  }

  private async uploadAsset(
    client: AppStoreClient,
    options: {
      kind: AssetKind;
      size: number;
      libraryId: string;
      asset: CreativeAssetInput;
    }
  ): Promise<string> {
    const { kind, size, libraryId, asset } = options;
    const reservation = await reserveAsset(client, {
      kind,
      libraryId,
      fileName: basename(asset.path),
      fileSize: size,
      referenceName: asset.referenceName,
      previewFrameTimeCode: asset.previewFrameTimeCode,
    });
    console.error(
      `[Creatives] Uploading ${basename(asset.path)} in ${reservation.uploadOperations.length} part(s)`
    );
    await uploadParts(reservation.uploadOperations, readFileSync(asset.path));
    await commitAsset(client, kind, reservation.id);
    return reservation.id;
  }

  /**
   * Each slot holds spec.maxCount assets (1 for header and search), and a
   * placement cannot be edited, so the old placement goes before the new one
   * is created. A dry run only reports what would be replaced.
   */
  private async placeOnLocales(
    client: AppStoreClient,
    options: {
      spec: PlacementSpec;
      kind: AssetKind;
      assetId?: string;
      locales: string[];
      localizations: Map<string, string>;
      dryRun: boolean;
    }
  ): Promise<CreativeLocaleResult[]> {
    const results: CreativeLocaleResult[] = [];
    for (const locale of options.locales) {
      const result: CreativeLocaleResult = { locale, replacedPlacementIds: [] };
      results.push(result);
      try {
        const localizationId = options.localizations.get(locale)!;
        const existing = await listPlacements(
          client,
          localizationId,
          options.spec
        );
        if (options.dryRun) {
          result.replacedPlacementIds = existing.map((entry) => entry.id);
          continue;
        }
        for (const placement of existing) {
          await deletePlacement(client, placement.id);
          result.replacedPlacementIds.push(placement.id);
        }
        const placement = await createPlacement(client, {
          spec: options.spec,
          kind: options.kind,
          assetId: options.assetId!,
          localizationId,
        });
        result.placementId = placement.id;
      } catch (error) {
        result.error = messageOf(error);
      }
    }
    return results;
  }

  private async waitForProcessing(
    client: AppStoreClient,
    kind: AssetKind,
    assetId: string,
    timeoutMs: number,
    intervalMs: number
  ): Promise<AssetState | undefined> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const { state, details } = await getAssetState(client, kind, assetId);
      if (state && READY_STATES.includes(state)) return state;
      if (state === "FAILED")
        throw new Error(
          `Asset ${assetId} failed processing: ${details.join("; ") || "no detail"}`
        );
      if (Date.now() >= deadline)
        throw new Error(
          `Asset ${assetId} still ${state ?? "unknown"} after ${Math.round(timeoutMs / 1000)}s; it stays in the library, use it once it finishes processing.`
        );
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
}
