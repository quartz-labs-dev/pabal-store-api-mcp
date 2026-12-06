import type { components } from "./generated-types";
import type { JsonRequester } from "./asset-library";

type Schemas = components["schemas"];

// Featuring nominations (App Store Connect API). Not covered by
// appstore-connect-sdk, so they go through AppStoreClient.requestJson.

export type NominationAttributes = NonNullable<
  Schemas["Nomination"]["attributes"]
>;
export type NominationState = NonNullable<NominationAttributes["state"]>;
export type NominationType =
  Schemas["NominationCreateRequest"]["data"]["attributes"]["type"];
export type NominationWritableAttributes = Omit<
  Schemas["NominationCreateRequest"]["data"]["attributes"],
  "submitted"
>;

export interface NominationSummary {
  id: string;
  attributes: NominationAttributes;
  inAppEventIds: string[];
}

export interface NominationRelationships {
  appIds: string[];
  inAppEventIds?: string[];
  territories?: string[];
}

const required = <T>(value: T | undefined | null, what: string): T => {
  if (value === undefined || value === null)
    throw new Error(`App Store Connect returned no ${what}.`);
  return value;
};

const toSummary = (nomination: Schemas["Nomination"]): NominationSummary => ({
  id: nomination.id,
  attributes: nomination.attributes ?? {},
  inAppEventIds: (nomination.relationships?.inAppEvents?.data ?? []).map(
    (entry) => entry.id
  ),
});

/**
 * filter[state] is required and takes a single value (a comma list is
 * rejected), so each state is one request.
 */
export const listNominations = async (
  api: JsonRequester,
  appId: string,
  states: NominationState[]
): Promise<NominationSummary[]> => {
  const nominations: NominationSummary[] = [];
  for (const state of states) {
    let next: string | undefined =
      `/v1/nominations?filter[state]=${state}&filter[relatedApps]=${appId}&include=inAppEvents&limit=200`;
    while (next) {
      const response: Schemas["NominationsResponse"] | undefined =
        await api.requestJson<Schemas["NominationsResponse"]>("GET", next);
      nominations.push(...(response?.data ?? []).map(toSummary));
      next = response?.links?.next?.replace(
        /^https:\/\/api\.appstoreconnect\.apple\.com/,
        ""
      );
    }
  }
  return nominations;
};

const relationshipsOf = (relationships: NominationRelationships) => ({
  relatedApps: {
    data: relationships.appIds.map((id) => ({ type: "apps" as const, id })),
  },
  ...(relationships.inAppEventIds
    ? {
        inAppEvents: {
          data: relationships.inAppEventIds.map((id) => ({
            type: "appEvents" as const,
            id,
          })),
        },
      }
    : {}),
  ...(relationships.territories
    ? {
        supportedTerritories: {
          data: relationships.territories.map((id) => ({
            type: "territories" as const,
            id,
          })),
        },
      }
    : {}),
});

export const createNomination = async (
  api: JsonRequester,
  attributes: NominationWritableAttributes,
  relationships: NominationRelationships,
  submitted: boolean
): Promise<NominationSummary> => {
  const body: Schemas["NominationCreateRequest"] = {
    data: {
      type: "nominations",
      attributes: { ...attributes, submitted },
      relationships: relationshipsOf(relationships),
    },
  };
  const response = await api.requestJson<Schemas["NominationResponse"]>(
    "POST",
    "/v1/nominations",
    body
  );
  return toSummary(required(response?.data, "nomination"));
};

export const updateNomination = async (
  api: JsonRequester,
  id: string,
  attributes: Partial<NominationWritableAttributes> & { submitted?: boolean },
  relationships?: NominationRelationships
): Promise<NominationSummary> => {
  const body: Schemas["NominationUpdateRequest"] = {
    data: {
      type: "nominations",
      id,
      attributes,
      ...(relationships
        ? { relationships: relationshipsOf(relationships) }
        : {}),
    },
  };
  const response = await api.requestJson<Schemas["NominationResponse"]>(
    "PATCH",
    `/v1/nominations/${id}`,
    body
  );
  return toSummary(required(response?.data, "nomination"));
};
