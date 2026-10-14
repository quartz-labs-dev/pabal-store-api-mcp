import type { components } from "./generated-types";

type Schemas = components["schemas"];

// App Asset Library (App Store Connect API 4.5). appstore-connect-sdk does not
// generate these endpoints yet, so they go through AppStoreClient.requestJson
// with request and response shapes from the bundled OpenAPI types.

export type CreativePlacementType = Extract<
  Schemas["AppAssetLibraryPlacementType"],
  "PRODUCT_PAGE_HEADER_ASSET" | "APP_STORE_SEARCH_RESULTS_ASSET"
>;
export type AssetKind = "image" | "video";
export type AssetState = Schemas["AppAssetLibraryAssetState"];
type UploadOperation = Schemas["UploadOperation"];

export interface JsonRequester {
  requestJson<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: object
  ): Promise<T | undefined>;
}

// Attributes shared by every state variant of an image or video.
interface AssetAttributes {
  state?: AssetState;
  stateDetails?: Schemas["StateDetail"][];
  uploadOperations?: UploadOperation[];
  specId?: string;
}

interface AssetResource {
  id: string;
  attributes?: AssetAttributes;
}

export interface PlacementSpec {
  placementType: CreativePlacementType;
  placementGroup: string;
  maxCount: number;
  acceptsCategories: Schemas["AppAssetLibraryAssetCategory"][];
  imageSizes: string[];
  videoSizes: string[];
  videoFrameRates: string[];
  videoDuration?: { min?: string; max?: string };
  fileExtensions: string[];
  maxFileSize?: number;
}

export interface ExistingPlacement {
  id: string;
  state?: Schemas["AppAssetLibraryPlacementState"];
}

const RESOURCE: Record<AssetKind, string> = {
  image: "appAssetLibraryImages",
  video: "appAssetLibraryVideos",
};

const required = <T>(value: T | undefined, what: string): T => {
  if (value === undefined || value === null)
    throw new Error(`App Store Connect returned no ${what}.`);
  return value;
};

const sizeRange = (dimensions?: {
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
}) => {
  if (!dimensions) return "?";
  const min = `${dimensions.minWidth}x${dimensions.minHeight}`;
  const max = `${dimensions.maxWidth}x${dimensions.maxHeight}`;
  return min === max ? min : `${min}~${max}`;
};

export const getAssetLibraryId = async (
  api: JsonRequester,
  appId: string
): Promise<string> => {
  const response = await api.requestJson<Schemas["AppAssetLibraryResponse"]>(
    "GET",
    `/v1/apps/${appId}/assetLibrary`
  );
  return required(response?.data?.id, "asset library");
};

/**
 * Reads the placement group, limit, and accepted files for a creative placement
 * on App Store versions from the reference data. Apple adds groups and specs as
 * devices ship, so none of this is hard-coded.
 */
export const getCreativePlacementSpec = async (
  api: JsonRequester,
  placementType: CreativePlacementType
): Promise<PlacementSpec> => {
  const response = await api.requestJson<
    Schemas["AppAssetLibraryRefDataResponse"]
  >(
    "GET",
    "/v1/appAssetLibraryRefData?fields[appAssetLibraryRefData]=features,placementTypes,imageSpecs,videoSpecs"
  );
  const data = required(response?.data?.[0]?.attributes, "reference data");
  const type = data.placementTypes?.find(
    (entry) => entry.placementTypeId === placementType
  );
  const mappings = type?.specMappings ?? [];
  if (mappings.length !== 1 || !mappings[0].placementGroupId)
    throw new Error(
      `${placementType} has ${mappings.length} placement groups in the reference data; expected exactly one.`
    );
  const { placementGroupId, specs = [] } = mappings[0];
  const policy = data.features
    ?.find((feature) => feature.featureId === "APP_STORE_VERSIONS")
    ?.placementPolicies?.find((entry) => entry.placementType === placementType);
  const limit = policy?.groupLimits?.find((entry) =>
    entry.groupIds?.includes(placementGroupId)
  );
  if (!limit?.maxCount)
    throw new Error(
      `${placementType} is not available on App Store versions for this app.`
    );
  const imageSpecs = (data.imageSpecs ?? []).filter((spec) =>
    specs.includes(spec.specId ?? "")
  );
  const videoSpecs = (data.videoSpecs ?? []).filter((spec) =>
    specs.includes(spec.specId ?? "")
  );
  const allSpecs = [...imageSpecs, ...videoSpecs];
  return {
    placementType,
    placementGroup: placementGroupId,
    maxCount: limit.maxCount,
    acceptsCategories: type?.acceptsAssetCategories ?? [],
    imageSizes: imageSpecs.map((spec) => sizeRange(spec.dimensions)),
    videoSizes: videoSpecs.map((spec) => sizeRange(spec.dimensions)),
    videoFrameRates: videoSpecs.flatMap((spec) =>
      (spec.frameRates ?? []).map((rate) =>
        rate.minFps === rate.maxFps
          ? `${rate.minFps}`
          : `${rate.minFps}-${rate.maxFps}`
      )
    ),
    videoDuration: videoSpecs[0]?.duration,
    fileExtensions: [
      ...new Set(allSpecs.flatMap((spec) => spec.fileExtensions ?? [])),
    ],
    maxFileSize: Math.max(...allSpecs.map((spec) => spec.maxFileSize ?? 0)),
  };
};

export const reserveAsset = async (
  api: JsonRequester,
  options: {
    kind: AssetKind;
    libraryId: string;
    fileName: string;
    fileSize: number;
    referenceName?: string;
    previewFrameTimeCode?: string;
  }
): Promise<{ id: string; uploadOperations: UploadOperation[] }> => {
  const attributes = {
    category: "CREATIVE_ASSETS" as const,
    fileName: options.fileName,
    fileSize: options.fileSize,
    referenceName: options.referenceName ?? null,
  };
  const relationships = {
    assetLibrary: {
      data: { type: "appAssetLibraries" as const, id: options.libraryId },
    },
  };
  const body:
    | Schemas["AppAssetLibraryVideoCreateRequest"]
    | Schemas["AppAssetLibraryImageCreateRequest"] =
    options.kind === "video"
      ? {
          data: {
            type: "appAssetLibraryVideos",
            attributes: {
              ...attributes,
              previewFrameTimeCode: options.previewFrameTimeCode ?? null,
            },
            relationships,
          },
        }
      : { data: { type: "appAssetLibraryImages", attributes, relationships } };
  const response = await api.requestJson<{ data: AssetResource }>(
    "POST",
    `/v1/${RESOURCE[options.kind]}`,
    body
  );
  const asset = required(response?.data, "asset reservation");
  return {
    id: asset.id,
    uploadOperations: required(
      asset.attributes?.uploadOperations,
      "upload operations"
    ),
  };
};

/**
 * Sends each part to its pre-signed URL. The URLs are unauthenticated, so no
 * token is attached. Parts may go in any order; a failed part is retried.
 */
export const uploadParts = async (
  operations: UploadOperation[],
  bytes: Buffer,
  options: {
    concurrency?: number;
    retries?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<void> => {
  const { concurrency = 4, retries = 2, fetchImpl = fetch } = options;
  const queue = [...operations];
  const sendPart = async (operation: UploadOperation) => {
    const offset = operation.offset ?? 0;
    const length = operation.length ?? bytes.length - offset;
    const headers = Object.fromEntries(
      (operation.requestHeaders ?? []).flatMap((header) =>
        header.name ? [[header.name, header.value ?? ""]] : []
      )
    );
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetchImpl(
          required(operation.url, "upload URL"),
          {
            method: operation.method ?? "PUT",
            headers,
            body: new Uint8Array(bytes.subarray(offset, offset + length)),
          }
        );
        if (response.ok) return;
        throw new Error(
          `Upload part at offset ${offset} failed: ${response.status} ${response.statusText}`
        );
      } catch (error) {
        if (attempt >= retries) throw error;
      }
    }
  };
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift())
      await sendPart(next);
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, worker)
  );
};

// App Store Connect checks the received bytes against the reserved fileSize.
export const commitAsset = async (
  api: JsonRequester,
  kind: AssetKind,
  id: string
): Promise<void> => {
  const body:
    | Schemas["AppAssetLibraryVideoUpdateRequest"]
    | Schemas["AppAssetLibraryImageUpdateRequest"] =
    kind === "video"
      ? {
          data: {
            type: "appAssetLibraryVideos",
            id,
            attributes: { uploaded: true },
          },
        }
      : {
          data: {
            type: "appAssetLibraryImages",
            id,
            attributes: { uploaded: true },
          },
        };
  await api.requestJson("PATCH", `/v1/${RESOURCE[kind]}/${id}`, body);
};

export const getAssetState = async (
  api: JsonRequester,
  kind: AssetKind,
  id: string
): Promise<{ state?: AssetState; details: string[]; specId?: string }> => {
  const response = await api.requestJson<{ data: AssetResource }>(
    "GET",
    `/v1/${RESOURCE[kind]}/${id}`
  );
  const attributes = response?.data?.attributes;
  return {
    state: attributes?.state,
    details: (attributes?.stateDetails ?? []).map(
      (detail) => detail.description ?? detail.code ?? "unknown"
    ),
    specId: attributes?.specId,
  };
};

export const listPlacements = async (
  api: JsonRequester,
  localizationId: string,
  spec: Pick<PlacementSpec, "placementType" | "placementGroup">
): Promise<ExistingPlacement[]> => {
  const query = `filter[placementType]=${spec.placementType}&filter[placementGroup]=${spec.placementGroup}`;
  const response = await api.requestJson<
    Schemas["AppAssetLibraryPlacementsResponse"]
  >(
    "GET",
    `/v1/appStoreVersionLocalizations/${localizationId}/placements?${query}`
  );
  return (response?.data ?? []).map((placement) => ({
    id: placement.id,
    state: placement.attributes?.state,
  }));
};

export const deletePlacement = async (
  api: JsonRequester,
  id: string
): Promise<void> => {
  await api.requestJson("DELETE", `/v1/appAssetLibraryPlacements/${id}`);
};

export const createPlacement = async (
  api: JsonRequester,
  options: {
    spec: Pick<PlacementSpec, "placementType" | "placementGroup">;
    kind: AssetKind;
    assetId: string;
    localizationId: string;
  }
): Promise<ExistingPlacement> => {
  const asset =
    options.kind === "video"
      ? {
          video: {
            data: {
              type: "appAssetLibraryVideos" as const,
              id: options.assetId,
            },
          },
        }
      : {
          image: {
            data: {
              type: "appAssetLibraryImages" as const,
              id: options.assetId,
            },
          },
        };
  const body: Schemas["AppAssetLibraryPlacementCreateRequest"] = {
    data: {
      type: "appAssetLibraryPlacements",
      attributes: {
        placementType: options.spec.placementType,
        placementGroup: options.spec.placementGroup,
      },
      relationships: {
        ...asset,
        appStoreVersionLocalization: {
          data: {
            type: "appStoreVersionLocalizations",
            id: options.localizationId,
          },
        },
      },
    },
  };
  const response = await api.requestJson<
    Schemas["AppAssetLibraryPlacementResponse"]
  >("POST", "/v1/appAssetLibraryPlacements", body);
  const placement = required(response?.data, "placement");
  return { id: placement.id, state: placement.attributes?.state };
};

/**
 * Looks an asset up by id without knowing whether it is an image or a video.
 */
export const findAsset = async (
  api: JsonRequester,
  id: string
): Promise<{ kind: AssetKind; state?: AssetState }> => {
  for (const kind of ["video", "image"] as const) {
    try {
      const { state } = await getAssetState(api, kind, id);
      return { kind, state };
    } catch (error) {
      if (!/\b404\b/.test(String(error))) throw error;
    }
  }
  throw new Error(`No asset library image or video with id ${id}.`);
};

/**
 * Submits assets for review on their own, outside any app version. Apple
 * reviews them against the app's latest version; once approved they can be
 * placed on the live version without a new release.
 *
 * Always opens a new submission. An existing draft submission may already hold
 * other items (an app version, events), and submitting it would send those too.
 */
export const submitAssetsForReview = async (
  api: JsonRequester,
  appId: string,
  assets: Array<{ kind: AssetKind; id: string }>
): Promise<string> => {
  const submissionBody: Schemas["ReviewSubmissionCreateRequest"] = {
    data: {
      type: "reviewSubmissions",
      attributes: { platform: "IOS" },
      relationships: { app: { data: { type: "apps", id: appId } } },
    },
  };
  const submission = await api.requestJson<Schemas["ReviewSubmissionResponse"]>(
    "POST",
    "/v1/reviewSubmissions",
    submissionBody
  );
  const submissionId = required(submission?.data?.id, "review submission");
  for (const asset of assets) {
    const itemBody: Schemas["ReviewSubmissionItemCreateRequest"] = {
      data: {
        type: "reviewSubmissionItems",
        relationships: {
          reviewSubmission: {
            data: { type: "reviewSubmissions", id: submissionId },
          },
          ...(asset.kind === "video"
            ? {
                appAssetLibraryVideo: {
                  data: { type: "appAssetLibraryVideos", id: asset.id },
                },
              }
            : {
                appAssetLibraryImage: {
                  data: { type: "appAssetLibraryImages", id: asset.id },
                },
              }),
        },
      },
    };
    await api.requestJson("POST", "/v1/reviewSubmissionItems", itemBody);
  }
  const submitBody: Schemas["ReviewSubmissionUpdateRequest"] = {
    data: {
      type: "reviewSubmissions",
      id: submissionId,
      attributes: { submitted: true },
    },
  };
  await api.requestJson(
    "PATCH",
    `/v1/reviewSubmissions/${submissionId}`,
    submitBody
  );
  return submissionId;
};
