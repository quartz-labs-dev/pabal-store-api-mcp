import { AppError } from "@/packages/common/errors/app-error";
import { ERROR_CODES } from "@/packages/common/errors/error-codes";
import { HTTP_STATUS } from "@/packages/common/errors/status-codes";
import type { AppStoreClient } from "@/packages/stores/app-store/client";
import {
  createNomination,
  listNominations,
  updateNomination,
  type NominationState,
  type NominationSummary,
  type NominationType,
  type NominationWritableAttributes,
} from "@/packages/stores/app-store/nominations";
import type { components } from "@/packages/stores/app-store/generated-types";
import { createAppStoreClient } from "@/core/clients/app-store-factory";
import {
  serviceFailure,
  serviceSuccess,
  toServiceResult,
} from "./service-helpers";
import type { ServiceResult } from "./types";

export interface NominationInput {
  // Nomination to update. Omitted: the draft with the same name, else new.
  nominationId?: string;
  name: string;
  type: NominationType;
  description: string;
  publishStartDate: string;
  publishEndDate?: string;
  deviceFamilies?: components["schemas"]["DeviceFamily"][];
  locales?: string[];
  supplementalMaterialsUris?: string[];
  inAppEventIds?: string[];
  launchInSelectMarketsFirst?: boolean;
  notes?: string;
  preOrderEnabled?: boolean;
  territories?: string[];
}

export interface PushNominationResult {
  dryRun: boolean;
  action: "create" | "update";
  submitted: boolean;
  nomination?: NominationSummary;
}

const invalid = <T>(message: string) =>
  serviceFailure<T>(
    AppError.validation(
      ERROR_CODES.APP_STORE_NOMINATIONS_INVALID_INPUT,
      message
    )
  );

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const failed = <T>(error: unknown, message: string) =>
  serviceFailure<T>(
    AppError.wrap(
      error,
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.APP_STORE_NOMINATIONS_PUSH_FAILED,
      `${message}: ${messageOf(error)}`
    )
  );

export const validateNominationInput = (input: NominationInput): string[] => {
  const problems: string[] = [];
  if (!input.name.trim()) problems.push("name is empty.");
  if (!input.description.trim()) problems.push("description is empty.");
  const start = Date.parse(input.publishStartDate);
  if (Number.isNaN(start))
    problems.push("publishStartDate must be an ISO 8601 date-time.");
  if (input.publishEndDate) {
    const end = Date.parse(input.publishEndDate);
    if (Number.isNaN(end))
      problems.push("publishEndDate must be an ISO 8601 date-time.");
    else if (end <= start)
      problems.push("publishEndDate must be after publishStartDate.");
  }
  return problems;
};

const toAttributes = (input: NominationInput): NominationWritableAttributes => {
  const attributes: NominationWritableAttributes = {
    name: input.name,
    type: input.type,
    description: input.description,
    publishStartDate: new Date(input.publishStartDate).toISOString(),
    hasInAppEvents: (input.inAppEventIds?.length ?? 0) > 0,
  };
  if (input.publishEndDate)
    attributes.publishEndDate = new Date(input.publishEndDate).toISOString();
  if (input.deviceFamilies) attributes.deviceFamilies = input.deviceFamilies;
  if (input.locales) attributes.locales = input.locales;
  if (input.supplementalMaterialsUris)
    attributes.supplementalMaterialsUris = input.supplementalMaterialsUris;
  if (input.launchInSelectMarketsFirst !== undefined)
    attributes.launchInSelectMarketsFirst = input.launchInSelectMarketsFirst;
  if (input.notes !== undefined) attributes.notes = input.notes;
  if (input.preOrderEnabled !== undefined)
    attributes.preOrderEnabled = input.preOrderEnabled;
  return attributes;
};

export class AppStoreNominationsService {
  createClient(bundleId: string): ServiceResult<AppStoreClient> {
    return toServiceResult(createAppStoreClient({ bundleId }));
  }

  async listNominations(options: {
    bundleId: string;
    includeArchived?: boolean;
    client?: AppStoreClient;
  }): Promise<ServiceResult<NominationSummary[]>> {
    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;
    const states: NominationState[] = options.includeArchived
      ? ["DRAFT", "SUBMITTED", "ARCHIVED"]
      : ["DRAFT", "SUBMITTED"];
    try {
      const appId = await client.getAppId();
      return serviceSuccess(await listNominations(client, appId, states));
    } catch (error) {
      return failed(error, "Failed to list featuring nominations");
    }
  }

  /**
   * Saves a featuring nomination for this app. It stays a draft unless
   * `submit` is set; a submitted nomination goes to Apple's editorial team.
   */
  async pushNomination(options: {
    bundleId: string;
    nomination: NominationInput;
    submit?: boolean;
    dryRun?: boolean;
    client?: AppStoreClient;
  }): Promise<ServiceResult<PushNominationResult>> {
    const { nomination, submit = false, dryRun = false } = options;
    const problems = validateNominationInput(nomination);
    if (problems.length > 0) return invalid(problems.join("\n"));

    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;

    try {
      const appId = await client.getAppId();
      const existing = nomination.nominationId
        ? (
            await listNominations(client, appId, [
              "DRAFT",
              "SUBMITTED",
              "ARCHIVED",
            ])
          ).find((entry) => entry.id === nomination.nominationId)
        : (await listNominations(client, appId, ["DRAFT"])).find(
            (entry) => entry.attributes.name === nomination.name
          );
      if (nomination.nominationId && !existing)
        return invalid(`Nomination ${nomination.nominationId} not found.`);

      const result: PushNominationResult = {
        dryRun,
        action: existing ? "update" : "create",
        submitted: false,
        nomination: existing,
      };
      if (dryRun) return serviceSuccess(result);

      const relationships = {
        appIds: [appId],
        inAppEventIds: nomination.inAppEventIds,
        territories: nomination.territories,
      };
      const attributes = toAttributes(nomination);
      result.nomination = existing
        ? await updateNomination(
            client,
            existing.id,
            submit ? { ...attributes, submitted: true } : attributes,
            relationships
          )
        : await createNomination(client, attributes, relationships, submit);
      result.submitted = result.nomination.attributes.state === "SUBMITTED";
      return serviceSuccess(result);
    } catch (error) {
      return failed(error, "Failed to push featuring nomination");
    }
  }

  private resolveClient(
    bundleId: string,
    existing?: AppStoreClient
  ): ServiceResult<AppStoreClient> {
    return existing ? serviceSuccess(existing) : this.createClient(bundleId);
  }
}
