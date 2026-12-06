import type { components } from "./generated-types";
import type { JsonRequester } from "./asset-library";

type Schemas = components["schemas"];

// In-app events (App Store Connect API). appstore-connect-sdk does not cover
// them, so they go through AppStoreClient.requestJson with shapes from the
// bundled OpenAPI types.

export type AppEventAttributes = NonNullable<Schemas["AppEvent"]["attributes"]>;
export type AppEventState = NonNullable<AppEventAttributes["eventState"]>;
export type AppEventWritableAttributes = Omit<
  Schemas["AppEventUpdateRequest"]["data"]["attributes"] & object,
  "referenceName"
> & { referenceName: string };
export type AppEventMediaSlot = Schemas["AppEventAssetType"];
export type AppEventMediaKind = "image" | "video";
type UploadOperation = Schemas["UploadOperation"];
type MediaState = NonNullable<Schemas["AppMediaAssetState"]["state"]>;
type VideoState = NonNullable<Schemas["AppMediaVideoState"]["state"]>;

export interface AppEventSummary {
  id: string;
  attributes: AppEventAttributes;
}

export interface AppEventMedia {
  id: string;
  kind: AppEventMediaKind;
  slot?: AppEventMediaSlot;
}

export interface AppEventLocalizationSummary {
  id: string;
  locale: string;
  name?: string;
  shortDescription?: string;
  longDescription?: string;
  media: AppEventMedia[];
}

const MEDIA_RESOURCE: Record<AppEventMediaKind, string> = {
  image: "appEventScreenshots",
  video: "appEventVideoClips",
};

const required = <T>(value: T | undefined | null, what: string): T => {
  if (value === undefined || value === null)
    throw new Error(`App Store Connect returned no ${what}.`);
  return value;
};

const listAll = async <T>(
  api: JsonRequester,
  path: string
): Promise<{ data: T[]; included: unknown[] }> => {
  const data: T[] = [];
  const included: unknown[] = [];
  let next: string | undefined = path;
  while (next) {
    const response: {
      data?: T[];
      included?: unknown[];
      links?: { next?: string };
    } =
      (await api.requestJson<{
        data?: T[];
        included?: unknown[];
        links?: { next?: string };
      }>("GET", next)) ?? {};
    data.push(...(response.data ?? []));
    included.push(...(response.included ?? []));
    // The next link is absolute; requestJson accepts only a path.
    next = response.links?.next?.replace(
      /^https:\/\/api\.appstoreconnect\.apple\.com/,
      ""
    );
  }
  return { data, included };
};

export const listAppEvents = async (
  api: JsonRequester,
  appId: string
): Promise<AppEventSummary[]> => {
  const { data } = await listAll<Schemas["AppEvent"]>(
    api,
    `/v1/apps/${appId}/appEvents?limit=200`
  );
  return data.map((event) => ({
    id: event.id,
    attributes: event.attributes ?? {},
  }));
};

export const createAppEvent = async (
  api: JsonRequester,
  appId: string,
  attributes: AppEventWritableAttributes
): Promise<AppEventSummary> => {
  const body: Schemas["AppEventCreateRequest"] = {
    data: {
      type: "appEvents",
      attributes,
      relationships: { app: { data: { type: "apps", id: appId } } },
    },
  };
  const response = await api.requestJson<Schemas["AppEventResponse"]>(
    "POST",
    "/v1/appEvents",
    body
  );
  const event = required(response?.data, "app event");
  return { id: event.id, attributes: event.attributes ?? {} };
};

export const updateAppEvent = async (
  api: JsonRequester,
  id: string,
  attributes: AppEventWritableAttributes
): Promise<AppEventSummary> => {
  const body: Schemas["AppEventUpdateRequest"] = {
    data: { type: "appEvents", id, attributes },
  };
  const response = await api.requestJson<Schemas["AppEventResponse"]>(
    "PATCH",
    `/v1/appEvents/${id}`,
    body
  );
  const event = required(response?.data, "app event");
  return { id: event.id, attributes: event.attributes ?? {} };
};

export const listEventLocalizations = async (
  api: JsonRequester,
  eventId: string
): Promise<AppEventLocalizationSummary[]> => {
  const { data, included } = await listAll<Schemas["AppEventLocalization"]>(
    api,
    `/v1/appEvents/${eventId}/localizations?limit=50&include=appEventScreenshots,appEventVideoClips`
  );
  const slots = new Map<string, AppEventMediaSlot | undefined>(
    (
      included as Array<{
        id: string;
        attributes?: { appEventAssetType?: AppEventMediaSlot };
      }>
    ).map((entry) => [entry.id, entry.attributes?.appEventAssetType])
  );
  return data.map((localization) => ({
    id: localization.id,
    locale: localization.attributes?.locale ?? "",
    name: localization.attributes?.name,
    shortDescription: localization.attributes?.shortDescription,
    longDescription: localization.attributes?.longDescription,
    media: [
      ...(localization.relationships?.appEventScreenshots?.data ?? []).map(
        (entry) => ({
          id: entry.id,
          kind: "image" as const,
          slot: slots.get(entry.id),
        })
      ),
      ...(localization.relationships?.appEventVideoClips?.data ?? []).map(
        (entry) => ({
          id: entry.id,
          kind: "video" as const,
          slot: slots.get(entry.id),
        })
      ),
    ],
  }));
};

export interface EventLocalizationText {
  name?: string;
  shortDescription?: string;
  longDescription?: string;
}

export const createEventLocalization = async (
  api: JsonRequester,
  eventId: string,
  locale: string,
  text: EventLocalizationText
): Promise<string> => {
  const body: Schemas["AppEventLocalizationCreateRequest"] = {
    data: {
      type: "appEventLocalizations",
      attributes: { locale, ...text },
      relationships: {
        appEvent: { data: { type: "appEvents", id: eventId } },
      },
    },
  };
  const response = await api.requestJson<
    Schemas["AppEventLocalizationResponse"]
  >("POST", "/v1/appEventLocalizations", body);
  return required(response?.data?.id, "event localization");
};

export const updateEventLocalization = async (
  api: JsonRequester,
  id: string,
  text: EventLocalizationText
): Promise<void> => {
  const body: Schemas["AppEventLocalizationUpdateRequest"] = {
    data: { type: "appEventLocalizations", id, attributes: text },
  };
  await api.requestJson("PATCH", `/v1/appEventLocalizations/${id}`, body);
};

export const reserveEventMedia = async (
  api: JsonRequester,
  options: {
    kind: AppEventMediaKind;
    localizationId: string;
    slot: AppEventMediaSlot;
    fileName: string;
    fileSize: number;
    previewFrameTimeCode?: string;
  }
): Promise<{ id: string; uploadOperations: UploadOperation[] }> => {
  const attributes = {
    fileName: options.fileName,
    fileSize: options.fileSize,
    appEventAssetType: options.slot,
  };
  const relationships = {
    appEventLocalization: {
      data: {
        type: "appEventLocalizations" as const,
        id: options.localizationId,
      },
    },
  };
  const body:
    | Schemas["AppEventVideoClipCreateRequest"]
    | Schemas["AppEventScreenshotCreateRequest"] =
    options.kind === "video"
      ? {
          data: {
            type: "appEventVideoClips",
            attributes: {
              ...attributes,
              previewFrameTimeCode: options.previewFrameTimeCode ?? null,
            },
            relationships,
          },
        }
      : { data: { type: "appEventScreenshots", attributes, relationships } };
  const response = await api.requestJson<{
    data?: {
      id: string;
      attributes?: { uploadOperations?: UploadOperation[] };
    };
  }>("POST", `/v1/${MEDIA_RESOURCE[options.kind]}`, body);
  const media = required(response?.data, "event media reservation");
  return {
    id: media.id,
    uploadOperations: required(
      media.attributes?.uploadOperations,
      "upload operations"
    ),
  };
};

export const commitEventMedia = async (
  api: JsonRequester,
  kind: AppEventMediaKind,
  id: string
): Promise<void> => {
  const body:
    | Schemas["AppEventVideoClipUpdateRequest"]
    | Schemas["AppEventScreenshotUpdateRequest"] =
    kind === "video"
      ? {
          data: {
            type: "appEventVideoClips",
            id,
            attributes: { uploaded: true },
          },
        }
      : {
          data: {
            type: "appEventScreenshots",
            id,
            attributes: { uploaded: true },
          },
        };
  await api.requestJson("PATCH", `/v1/${MEDIA_RESOURCE[kind]}/${id}`, body);
};

export const deleteEventMedia = async (
  api: JsonRequester,
  media: Pick<AppEventMedia, "id" | "kind">
): Promise<void> => {
  await api.requestJson(
    "DELETE",
    `/v1/${MEDIA_RESOURCE[media.kind]}/${media.id}`
  );
};

export const getEventMediaState = async (
  api: JsonRequester,
  kind: AppEventMediaKind,
  id: string
): Promise<{ state?: MediaState | VideoState; errors: string[] }> => {
  const response = await api.requestJson<{
    data?: {
      attributes?: {
        assetDeliveryState?: Schemas["AppMediaAssetState"];
        videoDeliveryState?: Schemas["AppMediaVideoState"];
      };
    };
  }>("GET", `/v1/${MEDIA_RESOURCE[kind]}/${id}`);
  const attributes = response?.data?.attributes;
  // A video is ready once its video delivery finishes, not just the upload.
  const delivery =
    kind === "video"
      ? (attributes?.videoDeliveryState ?? attributes?.assetDeliveryState)
      : attributes?.assetDeliveryState;
  return {
    state: delivery?.state,
    errors: (delivery?.errors ?? []).map(
      (error) => error.description ?? error.code ?? "unknown"
    ),
  };
};

export const listTerritoryIds = async (
  api: JsonRequester
): Promise<string[]> => {
  const { data } = await listAll<{ id: string }>(
    api,
    "/v1/territories?limit=200"
  );
  return data.map((territory) => territory.id);
};

/**
 * Submits one event for review on its own. Always opens a new submission:
 * an existing draft submission may hold an app version or other items, and
 * submitting it would send those too.
 */
export const submitEventForReview = async (
  api: JsonRequester,
  appId: string,
  eventId: string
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
  const itemBody: Schemas["ReviewSubmissionItemCreateRequest"] = {
    data: {
      type: "reviewSubmissionItems",
      relationships: {
        reviewSubmission: {
          data: { type: "reviewSubmissions", id: submissionId },
        },
        appEvent: { data: { type: "appEvents", id: eventId } },
      },
    },
  };
  await api.requestJson("POST", "/v1/reviewSubmissionItems", itemBody);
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
