import type { MacPushSummary } from "./app-store-mac-push";
import type { AppError } from "@/packages/common/errors/app-error";
import type { RegisteredApp } from "@/packages/configs/secrets-config/registered-apps";

export type ServiceResult<T> =
  | { success: true; data: T }
  | { success: false; error: AppError };

export type MaybeResult<T> =
  | ({ found: true } & T)
  | { found: false; error?: AppError };

export interface StoreAppSummary {
  id: string;
  name: string;
  bundleId: string;
  sku: string;
  isReleased: boolean;
}

export interface AppStoreVersionInfo {
  versionString: string;
  state: string;
}

export interface GooglePlayReleaseInfo {
  versionName?: string;
  releaseName?: string;
  status?: string;
  versionCodes: number[];
}

export interface CreatedAppStoreVersion {
  id: string;
  versionString: string;
  state?: string;
}

export interface CreatedGooglePlayVersion {
  versionName: string;
  versionCodes: number[];
  status: string;
  releaseName?: string;
}

export interface UpdatedReleaseNotesResult {
  updated: string[];
  failed: Array<{ locale: string; error: string }>;
}

export interface PushFailedFields {
  locale: string;
  fields: string[];
}

export type PushAsoResult =
  | {
      success: true;
      localesPushed: string[];
      failedFields?: PushFailedFields[];
      /** macOS version result; absent when no locale carried Mac data. */
      macOS?: MacPushSummary;
    }
  | {
      success: false;
      error: AppError;
      needsNewVersion?: boolean;
      versionInfo?: {
        versionId: string;
        versionString: string;
        locales: string[];
      };
    };

export interface VerifyAuthResult<TPayload = Record<string, unknown>> {
  success: boolean;
  error?: AppError;
  data?: TPayload;
}

export interface ResolvedAppContext {
  app: RegisteredApp;
  slug: string;
  bundleId?: string;
  packageName?: string;
  hasAppStore: boolean;
  hasGooglePlay: boolean;
}
