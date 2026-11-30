import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  AppStoreAsoData,
  AsoData,
  GooglePlayAsoData,
} from "@/packages/configs/aso-config/types";
import type { PushAsoResult } from "@/core/services/types";

/**
 * What one successful `aso-push` put on a store, per store, platform and
 * locale. Text is stored as sent; screenshots as content hashes in upload
 * order, so two receipts tell whether a set changed (and which slot) without
 * keeping image copies. Receipts are what a listing-history log is built
 * from: git records what was written, a receipt records what was sent.
 */
export interface PushReceiptEntry {
  store: "appStore" | "googlePlay";
  platform: "IOS" | "MAC_OS" | "ANDROID";
  locale: string;
  fields: Record<string, string>;
  /** Only present when images were uploaded in this push. */
  screenshots?: Record<string, string[]>;
}

export interface PushReceipt {
  slug: string;
  pushedAt: string;
  uploadImages: boolean;
  entries: PushReceiptEntry[];
}

const hashFile = (filePath: string): string | null =>
  existsSync(filePath)
    ? createHash("sha256").update(readFileSync(filePath)).digest("hex")
    : null;

const pickText = (
  source: Record<string, unknown>,
  keys: readonly string[]
): Record<string, string> =>
  Object.fromEntries(
    keys.flatMap((key) =>
      typeof source[key] === "string" ? [[key, source[key] as string]] : []
    )
  );

const hashSets = (
  screenshotsBaseDir: string,
  sets: Record<string, string[] | string | undefined>
): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(sets).flatMap(([key, value]) => {
      const paths = typeof value === "string" ? [value] : (value ?? []);
      const hashes = paths
        .map((relativePath) => hashFile(join(screenshotsBaseDir, relativePath)))
        .filter((hash): hash is string => hash !== null);
      return hashes.length > 0 ? [[key, hashes]] : [];
    })
  );

const APP_STORE_TEXT = [
  "name",
  "subtitle",
  "description",
  "keywords",
  "promotionalText",
] as const;
const MAC_TEXT = ["description", "keywords", "promotionalText"] as const;
const GOOGLE_PLAY_TEXT = [
  "title",
  "shortDescription",
  "fullDescription",
] as const;

const localesOf = <T>(data: unknown): Record<string, T> =>
  data && typeof data === "object" && "locales" in data
    ? (data as { locales: Record<string, T> }).locales
    : {};

const appStoreEntries = (
  asoData: AsoData,
  result: PushAsoResult,
  uploadImages: boolean,
  screenshotsBaseDir: string
): PushReceiptEntry[] => {
  if (!result.success) return [];
  const locales = localesOf<AppStoreAsoData>(asoData.appStore);
  const entries: PushReceiptEntry[] = [];

  for (const locale of result.localesPushed) {
    const data = locales[locale];
    if (!data) continue;
    const failed = new Set(
      result.failedFields?.find((entry) => entry.locale === locale)?.fields
    );
    const fields = pickText(
      data as unknown as Record<string, unknown>,
      APP_STORE_TEXT.filter((key) => !failed.has(key))
    );
    entries.push({
      store: "appStore",
      platform: "IOS",
      locale,
      fields,
      ...(uploadImages
        ? {
            screenshots: hashSets(screenshotsBaseDir, {
              iphone65: data.screenshots?.iphone65,
              iphoneDuo: data.screenshots?.iphoneDuo,
              ipad13: data.screenshots?.ipad13 ?? data.screenshots?.ipadPro129,
              appleWatch: data.screenshots?.appleWatch,
            }),
          }
        : {}),
    });
  }

  for (const pushed of result.macOS?.pushed ?? []) {
    const macOS = locales[pushed.locale]?.macOS;
    if (!macOS) continue;
    entries.push({
      store: "appStore",
      platform: "MAC_OS",
      locale: pushed.locale,
      fields: pickText(
        macOS as Record<string, unknown>,
        MAC_TEXT.filter((key) => pushed.fields.includes(key))
      ),
      ...(pushed.screenshots > 0
        ? {
            screenshots: hashSets(screenshotsBaseDir, {
              mac: macOS.screenshots?.mac,
            }),
          }
        : {}),
    });
  }

  return entries;
};

const googlePlayEntries = (
  asoData: AsoData,
  result: PushAsoResult,
  uploadImages: boolean,
  screenshotsBaseDir: string
): PushReceiptEntry[] => {
  if (!result.success) return [];
  const locales = localesOf<GooglePlayAsoData>(asoData.googlePlay);

  return result.localesPushed.flatMap((locale) => {
    const data = locales[locale];
    if (!data) return [];
    return [
      {
        store: "googlePlay" as const,
        platform: "ANDROID" as const,
        locale,
        fields: pickText(
          data as unknown as Record<string, unknown>,
          GOOGLE_PLAY_TEXT
        ),
        ...(uploadImages
          ? {
              screenshots: hashSets(screenshotsBaseDir, {
                phone: data.screenshots?.phone,
                tablet: data.screenshots?.tablet,
                wear: data.screenshots?.wear,
                featureGraphic: data.featureGraphic,
              }),
            }
          : {}),
      },
    ];
  });
};

export const buildPushReceipt = ({
  slug,
  asoData,
  pushedAt,
  uploadImages,
  screenshotsBaseDir,
  appStore,
  googlePlay,
}: {
  slug: string;
  asoData: AsoData;
  pushedAt: Date;
  uploadImages: boolean;
  /** `.aso/pushData/products/<slug>/store`, which screenshot paths are relative to. */
  screenshotsBaseDir: string;
  appStore?: PushAsoResult;
  googlePlay?: PushAsoResult;
}): PushReceipt => ({
  slug,
  pushedAt: pushedAt.toISOString(),
  uploadImages,
  entries: [
    ...(appStore
      ? appStoreEntries(asoData, appStore, uploadImages, screenshotsBaseDir)
      : []),
    ...(googlePlay
      ? googlePlayEntries(asoData, googlePlay, uploadImages, screenshotsBaseDir)
      : []),
  ],
});

/** Writes the receipt under `<asoDir>/pushHistory/products/<slug>/`. */
export const writePushReceipt = (
  asoDir: string,
  receipt: PushReceipt
): string => {
  const dir = join(asoDir, "pushHistory", "products", receipt.slug);
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, `${receipt.pushedAt.replace(/[:.]/g, "-")}.json`);
  writeFileSync(filePath, `${JSON.stringify(receipt, null, 2)}\n`);
  return filePath;
};
