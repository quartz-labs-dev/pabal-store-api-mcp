import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import { AppError } from "@/packages/common/errors/app-error";
import { ERROR_CODES } from "@/packages/common/errors/error-codes";
import { HTTP_STATUS } from "@/packages/common/errors/status-codes";
import type { AppStoreClient } from "@/packages/stores/app-store/client";
import { uploadParts } from "@/packages/stores/app-store/asset-library";
import {
  commitEventMedia,
  createAppEvent,
  createEventLocalization,
  deleteEventMedia,
  getEventMediaState,
  listAppEvents,
  listEventLocalizations,
  listTerritoryIds,
  reserveEventMedia,
  submitEventForReview,
  updateAppEvent,
  updateEventLocalization,
  type AppEventAttributes,
  type AppEventLocalizationSummary,
  type AppEventMediaKind,
  type AppEventMediaSlot,
  type AppEventState,
  type AppEventSummary,
  type AppEventWritableAttributes,
} from "@/packages/stores/app-store/app-events";
import { createAppStoreClient } from "@/core/clients/app-store-factory";
import {
  serviceFailure,
  serviceSuccess,
  toServiceResult,
} from "./service-helpers";
import type { ServiceResult } from "./types";

export interface AppEventScheduleInput {
  // Territory IDs such as USA, KOR. Omitted: every territory.
  territories?: string[];
  publishStart: string;
  eventStart: string;
  eventEnd: string;
}

export interface AppEventLocalizationInput {
  locale: string;
  name?: string;
  shortDescription?: string;
  longDescription?: string;
  // Image or video for the event card / the event details page.
  cardMedia?: string;
  detailsMedia?: string;
  previewFrameTimeCode?: string;
}

export interface AppEventInput {
  // Event to update. Omitted: the live (not past or archived) event with the
  // same referenceName, else a new event.
  eventId?: string;
  referenceName: string;
  badge?: AppEventAttributes["badge"];
  purpose?: AppEventAttributes["purpose"];
  priority?: AppEventAttributes["priority"];
  deepLink?: string;
  purchaseRequirement?: string;
  primaryLocale?: string;
  schedules?: AppEventScheduleInput[];
  localizations: AppEventLocalizationInput[];
}

export interface AppEventMediaResult {
  slot: AppEventMediaSlot;
  path: string;
  kind: AppEventMediaKind;
  replacedIds: string[];
  id?: string;
  state?: string;
  error?: string;
}

export interface AppEventLocalizationResult {
  locale: string;
  action: "create" | "update";
  id?: string;
  media: AppEventMediaResult[];
  error?: string;
}

export interface PushAppEventResult {
  dryRun: boolean;
  action: "create" | "update";
  eventId?: string;
  eventState?: AppEventState;
  localizations: AppEventLocalizationResult[];
  reviewSubmissionId?: string;
  submitError?: string;
}

export interface AppEventDetails extends AppEventSummary {
  localizations: AppEventLocalizationSummary[];
}

// Apple's limits for the localized text of an event.
export const EVENT_TEXT_LIMITS = {
  name: 30,
  shortDescription: 50,
  longDescription: 120,
} as const;

const KIND_BY_EXTENSION: Record<string, AppEventMediaKind> = {
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".mp4": "video",
  ".mov": "video",
  ".m4v": "video",
};

const MEDIA_SLOTS: Array<{
  key: "cardMedia" | "detailsMedia";
  slot: AppEventMediaSlot;
}> = [
  { key: "cardMedia", slot: "EVENT_CARD" },
  { key: "detailsMedia", slot: "EVENT_DETAILS_PAGE" },
];

// Events that ended or were archived are left alone when matching by name.
const CLOSED_STATES: AppEventState[] = ["PAST", "ARCHIVED"];
const DEFAULT_PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 5 * 1000;

const invalid = <T>(message: string) =>
  serviceFailure<T>(
    AppError.validation(ERROR_CODES.APP_STORE_EVENTS_INVALID_INPUT, message)
  );

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const failed = <T>(error: unknown, message: string) =>
  serviceFailure<T>(
    AppError.wrap(
      error,
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.APP_STORE_EVENTS_PUSH_FAILED,
      `${message}: ${messageOf(error)}`
    )
  );

export const validateAppEventInput = (input: AppEventInput): string[] => {
  const problems: string[] = [];
  if (!input.referenceName.trim()) problems.push("referenceName is empty.");
  if (input.localizations.length === 0)
    problems.push("At least one localization is required.");
  const locales = input.localizations.map((entry) => entry.locale);
  const duplicated = locales.filter(
    (locale, index) => locales.indexOf(locale) !== index
  );
  if (duplicated.length > 0)
    problems.push(`Duplicate locales: ${[...new Set(duplicated)].join(", ")}`);
  for (const localization of input.localizations) {
    for (const [field, limit] of Object.entries(EVENT_TEXT_LIMITS)) {
      const value = localization[field as keyof typeof EVENT_TEXT_LIMITS];
      if (value && [...value].length > limit)
        problems.push(
          `${localization.locale} ${field} is ${[...value].length} characters; the limit is ${limit}.`
        );
    }
    for (const { key } of MEDIA_SLOTS) {
      const path = localization[key];
      if (!path) continue;
      if (!existsSync(path)) problems.push(`File not found: ${path}`);
      else if (!KIND_BY_EXTENSION[extname(path).toLowerCase()])
        problems.push(
          `Unsupported file type: ${path} (use .png, .jpg, .mp4, .mov, .m4v)`
        );
    }
  }
  for (const schedule of input.schedules ?? []) {
    const times = [
      schedule.publishStart,
      schedule.eventStart,
      schedule.eventEnd,
    ].map((value) => Date.parse(value));
    if (times.some(Number.isNaN)) {
      problems.push(
        `Schedule dates must be ISO 8601 date-times: ${JSON.stringify(schedule)}`
      );
      continue;
    }
    const [publishStart, eventStart, eventEnd] = times;
    if (publishStart > eventStart)
      problems.push("publishStart must not be after eventStart.");
    if (eventStart >= eventEnd)
      problems.push("eventStart must be before eventEnd.");
  }
  return problems;
};

const toAttributes = async (
  client: AppStoreClient,
  input: AppEventInput
): Promise<AppEventWritableAttributes> => {
  const attributes: AppEventWritableAttributes = {
    referenceName: input.referenceName,
  };
  if (input.badge !== undefined) attributes.badge = input.badge;
  if (input.purpose !== undefined) attributes.purpose = input.purpose;
  if (input.priority !== undefined) attributes.priority = input.priority;
  if (input.deepLink !== undefined) attributes.deepLink = input.deepLink;
  if (input.purchaseRequirement !== undefined)
    attributes.purchaseRequirement = input.purchaseRequirement;
  if (input.primaryLocale !== undefined)
    attributes.primaryLocale = input.primaryLocale;
  if (input.schedules) {
    const needsAll = input.schedules.some(
      (schedule) => !schedule.territories?.length
    );
    const allTerritories = needsAll ? await listTerritoryIds(client) : [];
    attributes.territorySchedules = input.schedules.map((schedule) => ({
      territories: schedule.territories?.length
        ? schedule.territories
        : allTerritories,
      publishStart: new Date(schedule.publishStart).toISOString(),
      eventStart: new Date(schedule.eventStart).toISOString(),
      eventEnd: new Date(schedule.eventEnd).toISOString(),
    }));
  }
  return attributes;
};

const localizationText = (input: AppEventLocalizationInput) => {
  const text: {
    name?: string;
    shortDescription?: string;
    longDescription?: string;
  } = {};
  if (input.name !== undefined) text.name = input.name;
  if (input.shortDescription !== undefined)
    text.shortDescription = input.shortDescription;
  if (input.longDescription !== undefined)
    text.longDescription = input.longDescription;
  return text;
};

export class AppStoreEventsService {
  createClient(bundleId: string): ServiceResult<AppStoreClient> {
    return toServiceResult(createAppStoreClient({ bundleId }));
  }

  async listEvents(options: {
    bundleId: string;
    includeClosed?: boolean;
    client?: AppStoreClient;
  }): Promise<ServiceResult<AppEventDetails[]>> {
    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;
    try {
      const appId = await client.getAppId();
      const events = (await listAppEvents(client, appId)).filter(
        (event) =>
          options.includeClosed ||
          !CLOSED_STATES.includes(event.attributes.eventState!)
      );
      const details: AppEventDetails[] = [];
      for (const event of events)
        details.push({
          ...event,
          localizations: await listEventLocalizations(client, event.id),
        });
      return serviceSuccess(details);
    } catch (error) {
      return failed(error, "Failed to list in-app events");
    }
  }

  /**
   * Creates or updates one in-app event with its localized text and media.
   * The event stays a draft unless `submit` is set, which opens a new review
   * submission holding only this event.
   */
  async pushEvent(options: {
    bundleId: string;
    event: AppEventInput;
    submit?: boolean;
    dryRun?: boolean;
    processingTimeoutMs?: number;
    pollIntervalMs?: number;
    client?: AppStoreClient;
  }): Promise<ServiceResult<PushAppEventResult>> {
    const { event, dryRun = false, submit = false } = options;
    const problems = validateAppEventInput(event);
    if (problems.length > 0) return invalid(problems.join("\n"));

    const clientResult = this.resolveClient(options.bundleId, options.client);
    if (!clientResult.success) return serviceFailure(clientResult.error);
    const client = clientResult.data;

    try {
      const appId = await client.getAppId();
      const events = await listAppEvents(client, appId);
      const existing = event.eventId
        ? events.find((entry) => entry.id === event.eventId)
        : events.find(
            (entry) =>
              entry.attributes.referenceName === event.referenceName &&
              !CLOSED_STATES.includes(entry.attributes.eventState!)
          );
      if (event.eventId && !existing)
        return invalid(`In-app event ${event.eventId} not found.`);

      const currentLocalizations = existing
        ? await listEventLocalizations(client, existing.id)
        : [];
      const result: PushAppEventResult = {
        dryRun,
        action: existing ? "update" : "create",
        eventId: existing?.id,
        eventState: existing?.attributes.eventState,
        localizations: event.localizations.map((localization) => {
          const current = currentLocalizations.find(
            (entry) => entry.locale === localization.locale
          );
          return {
            locale: localization.locale,
            action: current ? "update" : "create",
            id: current?.id,
            media: MEDIA_SLOTS.flatMap(({ key, slot }) => {
              const path = localization[key];
              if (!path) return [];
              return [
                {
                  slot,
                  path,
                  kind: KIND_BY_EXTENSION[extname(path).toLowerCase()],
                  replacedIds: (current?.media ?? [])
                    .filter((media) => media.slot === slot)
                    .map((media) => media.id),
                },
              ];
            }),
          };
        }),
      };
      if (dryRun) return serviceSuccess(result);

      const attributes = await toAttributes(client, event);
      const saved = existing
        ? await updateAppEvent(client, existing.id, attributes)
        : await createAppEvent(client, appId, attributes);
      result.eventId = saved.id;
      result.eventState = saved.attributes.eventState;

      // Apple may create the primary locale's localization with the event.
      const localizations = existing
        ? currentLocalizations
        : await listEventLocalizations(client, saved.id);
      for (const [index, input] of event.localizations.entries()) {
        const entry = result.localizations[index];
        try {
          await this.saveLocalization(client, {
            eventId: saved.id,
            input,
            current: localizations.find(
              (localization) => localization.locale === input.locale
            ),
            result: entry,
            processingTimeoutMs:
              options.processingTimeoutMs ?? DEFAULT_PROCESSING_TIMEOUT_MS,
            pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
          });
        } catch (error) {
          entry.error = messageOf(error);
        }
      }

      if (!submit) return serviceSuccess(result);
      const hasErrors = result.localizations.some(
        (entry) => entry.error || entry.media.some((media) => media.error)
      );
      if (hasErrors) {
        result.submitError =
          "Not submitted: fix the failed localizations or media first.";
        return serviceSuccess(result);
      }
      try {
        result.reviewSubmissionId = await submitEventForReview(
          client,
          appId,
          saved.id
        );
      } catch (error) {
        result.submitError = messageOf(error);
      }
      return serviceSuccess(result);
    } catch (error) {
      return failed(error, "Failed to push in-app event");
    }
  }

  private resolveClient(
    bundleId: string,
    existing?: AppStoreClient
  ): ServiceResult<AppStoreClient> {
    return existing ? serviceSuccess(existing) : this.createClient(bundleId);
  }

  private async saveLocalization(
    client: AppStoreClient,
    options: {
      eventId: string;
      input: AppEventLocalizationInput;
      current?: AppEventLocalizationSummary;
      result: AppEventLocalizationResult;
      processingTimeoutMs: number;
      pollIntervalMs: number;
    }
  ): Promise<void> {
    const { input, current, result } = options;
    const text = localizationText(input);
    if (current) {
      result.action = "update";
      result.id = current.id;
      if (Object.keys(text).length > 0)
        await updateEventLocalization(client, current.id, text);
    } else {
      result.action = "create";
      result.id = await createEventLocalization(
        client,
        options.eventId,
        input.locale,
        text
      );
    }

    for (const media of result.media) {
      try {
        // A slot holds one image or one video: clear it before uploading.
        const replaced = (current?.media ?? []).filter(
          (entry) => entry.slot === media.slot
        );
        media.replacedIds = [];
        for (const entry of replaced) {
          await deleteEventMedia(client, entry);
          media.replacedIds.push(entry.id);
        }
        const reservation = await reserveEventMedia(client, {
          kind: media.kind,
          localizationId: result.id!,
          slot: media.slot,
          fileName: basename(media.path),
          fileSize: statSync(media.path).size,
          previewFrameTimeCode: input.previewFrameTimeCode,
        });
        media.id = reservation.id;
        console.error(
          `[Events] Uploading ${basename(media.path)} (${input.locale} ${media.slot}) in ${reservation.uploadOperations.length} part(s)`
        );
        await uploadParts(
          reservation.uploadOperations,
          readFileSync(media.path)
        );
        await commitEventMedia(client, media.kind, reservation.id);
        media.state = await this.waitForProcessing(
          client,
          media.kind,
          reservation.id,
          options.processingTimeoutMs,
          options.pollIntervalMs
        );
      } catch (error) {
        media.error = messageOf(error);
      }
    }
  }

  private async waitForProcessing(
    client: AppStoreClient,
    kind: AppEventMediaKind,
    id: string,
    timeoutMs: number,
    intervalMs: number
  ): Promise<string | undefined> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const { state, errors } = await getEventMediaState(client, kind, id);
      if (state === "COMPLETE") return state;
      if (state === "FAILED")
        throw new Error(
          `Event ${kind} ${id} failed processing: ${errors.join("; ") || "no detail"}`
        );
      if (Date.now() >= deadline)
        throw new Error(
          `Event ${kind} ${id} still ${state ?? "unknown"} after ${Math.round(timeoutMs / 1000)}s; check it in App Store Connect before submitting.`
        );
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
}
