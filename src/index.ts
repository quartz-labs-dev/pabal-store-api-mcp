import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { handleAuthCheck } from "./tools/auth/check";
import { handleSetupApps } from "./tools/apps/init";
import { handleAddApp } from "./tools/apps/add";
import { handleSearchApps } from "./tools/apps/search";
import { handleAsoPull } from "./tools/aso/pull";
import { handleAsoPush } from "./tools/aso/push";
import { handleCreativesPlace } from "./tools/creatives/place";
import { handleCreativesPush } from "./tools/creatives/push";
import { handleEventsPull } from "./tools/events/pull";
import { handleEventsPush } from "./tools/events/push";
import { handleNominationsPull } from "./tools/nominations/pull";
import { handleNominationsPush } from "./tools/nominations/push";
import { handleAsoCreateVersion } from "./tools/release/create";
import { handleAsoPullReleaseNotes } from "./tools/release/pull-notes";
import { handleUpdateNotes } from "./tools/release/update-notes";
import { handleCheckLatestVersions } from "./tools/release/check-versions";

// Redirect console.log and console.info to stderr
// This prevents third-party libraries (like appstore-connect-sdk) from corrupting
// the stdout JSON-RPC stream required by strict MCP clients (like Antigravity).
const originalLog = console.log;
const originalInfo = console.info;

console.log = function (...args) {
  console.error(...args);
};
console.info = function (...args) {
  console.error(...args);
};

// MCP config sets cwd to project root, so we don't need to chdir
// Just verify we're in the right place
console.error(`[MCP] 📂 Working directory: ${process.cwd()}`);

const server = new McpServer(
  { name: "pabal-store-api-mcp", version: "0.0.1" },
  {
    instructions: "Provides tools for App Store/Play Store ASO.",
  }
);

// ============================================================================
// Common Schemas
// ============================================================================

const storeSchema = z.enum(["appStore", "googlePlay", "both"]).optional();
const appStorePlatformSchema = z
  .enum(["ios", "macos"])
  .optional()
  .describe(
    "App Store platform (default: ios). macos targets the Mac version of a universal app and skips Google Play."
  );

// ============================================================================
// Tool Registration Info (for documentation)
// ============================================================================

interface ToolInfo {
  name: string;
  description: string;
  inputSchema?: z.ZodObject<any> | z.ZodTypeAny;
  category?: string;
}

const toolInfos: ToolInfo[] = [];

/**
 * Format parameters for logging (hide sensitive data)
 */
function formatParamsForLogging(params: any): string {
  if (!params || typeof params !== "object") return "";

  const safeParams: Record<string, any> = {};
  const sensitiveKeys = [
    "privateKey",
    "serviceAccountJson",
    "serviceAccountKey",
  ];

  for (const [key, value] of Object.entries(params)) {
    if (
      sensitiveKeys.some((sk) => key.toLowerCase().includes(sk.toLowerCase()))
    ) {
      safeParams[key] = "[REDACTED]";
    } else if (typeof value === "object" && value !== null) {
      safeParams[key] = formatParamsForLogging(value);
    } else {
      safeParams[key] = value;
    }
  }

  const entries = Object.entries(safeParams)
    .filter(([_, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`)
    .slice(0, 3); // Limit to first 3 params to keep it concise

  return entries.length > 0 ? ` (${entries.join(", ")})` : "";
}

/**
 * Wrap handler with logging
 */
function wrapHandlerWithLogging(name: string, handler: any) {
  return async (params: any) => {
    const paramsStr = formatParamsForLogging(params);
    console.error(`[MCP] 🔧 ${name}${paramsStr}`);

    const startTime = Date.now();
    try {
      const result = await handler(params);
      const duration = Date.now() - startTime;
      console.error(`[MCP] ✅ ${name} completed (${duration}ms)`);
      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`[MCP] ❌ ${name} failed (${duration}ms): ${errorMsg}`);
      throw error;
    }
  };
}

function registerToolWithInfo(
  name: string,
  info: { description: string; inputSchema?: z.ZodObject<any> | z.ZodTypeAny },
  handler: any,
  category?: string
) {
  // Store tool info for documentation (keep zod schema)
  toolInfos.push({
    name,
    description: info.description,
    inputSchema: info.inputSchema,
    category,
  });

  // Convert zod schema to plain object for MCP SDK
  const mcpInfo: { description: string; inputSchema?: any } = {
    description: info.description,
  };

  if (info.inputSchema && info.inputSchema instanceof z.ZodObject) {
    // Convert ZodObject to plain object format expected by MCP SDK
    const shape = info.inputSchema.shape;
    const plainSchema: Record<string, any> = {};
    for (const [key, value] of Object.entries(shape)) {
      plainSchema[key] = value;
    }
    mcpInfo.inputSchema = plainSchema;
  }

  // Wrap handler with logging
  const wrappedHandler = wrapHandlerWithLogging(name, handler);
  server.registerTool(name, mcpInfo, wrappedHandler);
}

// Export tool info for documentation
export function getToolInfos(): ToolInfo[] {
  return toolInfos;
}

// ============================================================================
// Authentication (auth-*)
// ============================================================================

registerToolWithInfo(
  "auth-check",
  {
    description:
      "Check authentication status for App Store Connect / Google Play Console.",
    inputSchema: z.object({
      store: storeSchema.describe("Store to check (default: both)"),
    }),
  },
  handleAuthCheck,
  "Authentication"
);

// ============================================================================
// App Management (apps-*)
// ============================================================================

registerToolWithInfo(
  "apps-init",
  {
    description:
      "Query app list from store API and register automatically. App Store: auto-register all apps, Google Play: packageName required.",
    inputSchema: z.object({
      store: z
        .enum(["appStore", "googlePlay"])
        .optional()
        .describe("Target store (default: appStore)"),
      packageName: z
        .string()
        .optional()
        .describe(
          "Google Play package name (required when setting up Google Play)"
        ),
    }),
  },
  handleSetupApps,
  "App Management"
);

registerToolWithInfo(
  "apps-add",
  {
    description:
      "Register individual app by bundleId or packageName. Automatically checks both stores.",
    inputSchema: z.object({
      identifier: z
        .string()
        .describe(
          "App identifier (bundleId or packageName, e.g., com.example.app)"
        ),
      slug: z
        .string()
        .optional()
        .describe(
          "Custom slug (if not specified, uses last part of identifier)"
        ),
      store: storeSchema.describe("Store to check (default: both)"),
    }),
  },
  handleAddApp,
  "App Management"
);

registerToolWithInfo(
  "apps-search",
  {
    description:
      "Search registered apps. Returns all apps if called without query.",
    inputSchema: z.object({
      query: z
        .string()
        .optional()
        .describe(
          "Search term (slug, bundleId, packageName, name). Returns all apps if empty"
        ),
      store: z
        .enum(["all", "appStore", "googlePlay"])
        .optional()
        .describe("Store filter (default: all)"),
    }),
  },
  handleSearchApps,
  "App Management"
);

// ============================================================================
// ASO Data Sync (aso-*)
// ============================================================================

registerToolWithInfo(
  "aso-pull",
  {
    description:
      "Fetch ASO data from App Store/Google Play and save to local cache.",
    inputSchema: z.object({
      app: z
        .string()
        .optional()
        .describe("Registered app slug (app registered via apps-init)"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      store: storeSchema.describe("Target store (default: both)"),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, only outputs result without actually saving"),
    }),
  },
  handleAsoPull,
  "ASO Data Sync"
);

registerToolWithInfo(
  "aso-push",
  {
    description: "Push ASO data from local cache to App Store/Google Play.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      store: storeSchema.describe("Target store (default: both)"),
      uploadImages: z
        .boolean()
        .optional()
        .describe("Whether to upload images as well"),
      locales: z
        .array(z.string())
        .optional()
        .describe(
          "Optional locale allowlist to push (e.g. ['en-US', 'ko-KR'])"
        ),
      imageUploadTimeoutMs: z
        .number()
        .int()
        .positive()
        .optional()
        .describe(
          "Per-image upload timeout in milliseconds (default: 600000 when uploadImages=true)"
        ),
      imageLocaleBatchSize: z
        .number()
        .int()
        .positive()
        .optional()
        .describe(
          "Google Play image locale batch size (default: 1 when uploadImages=true, replacing screenshots per locale while preserving videos)"
        ),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, only outputs result without actually pushing"),
    }),
  },
  handleAsoPush,
  "ASO Data Sync"
);

// ============================================================================
// Creative Assets (creatives-*)
// ============================================================================

registerToolWithInfo(
  "creatives-push",
  {
    description:
      "Upload App Store product page header and search results creatives (video or image) to the app's asset library. With an editable App Store version, places them per locale on that version (reviewed with it). Without one, submits them for review on their own; place them with creatives-place after approval. Submitting sends the assets to App Review, so run with dryRun first.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      assets: z
        .array(
          z.object({
            path: z
              .string()
              .describe(
                "Absolute path to the .mp4/.mov/.m4v or .png/.jpg file"
              ),
            placement: z
              .enum(["header", "search"])
              .describe(
                "header = product page header, search = search results asset"
              ),
            locales: z
              .array(z.string())
              .optional()
              .describe(
                "Version locales to place on (required when placing on a version)"
              ),
            previewFrameTimeCode: z
              .string()
              .optional()
              .describe("Video poster frame, HH:MM:SS:FF (e.g. 00:00:01:00)"),
            referenceName: z
              .string()
              .optional()
              .describe("Name shown in the asset library"),
          })
        )
        .min(1),
      target: z
        .enum(["auto", "version", "standalone"])
        .optional()
        .describe(
          "auto (default): editable version if one exists, else standalone review. version: place on the editable version. standalone: submit for review on their own"
        ),
      versionId: z
        .string()
        .optional()
        .describe(
          "App Store version ID (default: the version in PREPARE_FOR_SUBMISSION)"
        ),
      processingTimeoutMs: z
        .number()
        .int()
        .positive()
        .optional()
        .describe(
          "How long to wait for Apple to process each upload (default: 900000)"
        ),
      dryRun: z
        .boolean()
        .optional()
        .describe(
          "If true, resolves the target, specs, and current placements without uploading or submitting"
        ),
    }),
  },
  handleCreativesPush,
  "Creative Assets"
);

registerToolWithInfo(
  "creatives-place",
  {
    description:
      "Place creative assets already in the asset library on a version's locales, replacing the current header or search results asset. Defaults to the editable version, else the live version; the live version only takes approved assets and the change goes live without a new release. Run with dryRun first.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      assets: z
        .array(
          z.object({
            assetId: z
              .string()
              .describe(
                "Asset library image or video ID (from creatives-push)"
              ),
            placement: z
              .enum(["header", "search"])
              .describe(
                "header = product page header, search = search results asset"
              ),
            locales: z
              .array(z.string())
              .min(1)
              .describe("Version locales to place the asset on"),
          })
        )
        .min(1),
      versionId: z
        .string()
        .optional()
        .describe(
          "App Store version ID (default: editable version, else the live one)"
        ),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, shows what each slot would replace"),
    }),
  },
  handleCreativesPlace,
  "Creative Assets"
);

// ============================================================================
// In-App Events (events-*)
// ============================================================================

registerToolWithInfo(
  "events-pull",
  {
    description:
      "List the app's App Store in-app events with state, schedule, localized text, and media slots.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      includeClosed: z
        .boolean()
        .optional()
        .describe("Also list PAST and ARCHIVED events (default: false)"),
    }),
  },
  handleEventsPull,
  "In-App Events"
);

registerToolWithInfo(
  "events-push",
  {
    description:
      "Create or update an App Store in-app event: attributes, territory schedule, localized text (name 30, short 50, long 120 chars), and card / details page media per locale. Matches an existing event by eventId or referenceName. Saves a draft; submit: true opens a new review submission holding only this event. Run with dryRun first.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      eventId: z
        .string()
        .optional()
        .describe("Event to update (default: match by referenceName)"),
      referenceName: z
        .string()
        .describe("Internal name in App Store Connect (not shown to users)"),
      badge: z
        .enum([
          "LIVE_EVENT",
          "PREMIERE",
          "CHALLENGE",
          "COMPETITION",
          "NEW_SEASON",
          "MAJOR_UPDATE",
          "SPECIAL_EVENT",
        ])
        .optional(),
      purpose: z
        .enum([
          "APPROPRIATE_FOR_ALL_USERS",
          "ATTRACT_NEW_USERS",
          "KEEP_ACTIVE_USERS_INFORMED",
          "BRING_BACK_LAPSED_USERS",
        ])
        .optional(),
      priority: z.enum(["HIGH", "NORMAL"]).optional(),
      deepLink: z.string().optional().describe("Universal link or URL scheme"),
      purchaseRequirement: z
        .string()
        .optional()
        .describe("e.g. NO_COST_ASSOCIATED, IN_APP_PURCHASE"),
      primaryLocale: z.string().optional().describe("e.g. en-US"),
      schedules: z
        .array(
          z.object({
            territories: z
              .array(z.string())
              .optional()
              .describe("Territory IDs (USA, KOR, ...). Omit for all"),
            publishStart: z
              .string()
              .describe("ISO 8601; when the event card starts showing"),
            eventStart: z.string().describe("ISO 8601"),
            eventEnd: z.string().describe("ISO 8601"),
          })
        )
        .optional(),
      localizations: z
        .array(
          z.object({
            locale: z.string(),
            name: z.string().optional(),
            shortDescription: z.string().optional(),
            longDescription: z.string().optional(),
            cardMedia: z
              .string()
              .optional()
              .describe("Absolute path: event card image or video (16:9)"),
            detailsMedia: z
              .string()
              .optional()
              .describe(
                "Absolute path: event details page image or video (9:16)"
              ),
            previewFrameTimeCode: z
              .string()
              .optional()
              .describe("Video poster frame, HH:MM:SS:FF"),
          })
        )
        .min(1),
      submit: z
        .boolean()
        .optional()
        .describe(
          "If true, submits the event for review after saving (default: false)"
        ),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, shows what would be created or replaced"),
      processingTimeoutMs: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("How long to wait for each media upload (default: 600000)"),
    }),
  },
  handleEventsPush,
  "In-App Events"
);

// ============================================================================
// Featuring Nominations (nominations-*)
// ============================================================================

registerToolWithInfo(
  "nominations-pull",
  {
    description:
      "List the app's App Store featuring nominations (draft and submitted).",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      includeArchived: z
        .boolean()
        .optional()
        .describe("Also list archived nominations (default: false)"),
    }),
  },
  handleNominationsPull,
  "Featuring Nominations"
);

registerToolWithInfo(
  "nominations-push",
  {
    description:
      "Create or update an App Store featuring nomination for this app. Matches a draft by nominationId or name. Saves a draft; submit: true sends it to Apple's editorial team. Run with dryRun first.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      nominationId: z
        .string()
        .optional()
        .describe("Nomination to update (default: draft with the same name)"),
      name: z.string().describe("Nomination name"),
      type: z.enum(["APP_LAUNCH", "APP_ENHANCEMENTS", "NEW_CONTENT"]),
      description: z
        .string()
        .describe("What is new and why it is worth featuring"),
      publishStartDate: z
        .string()
        .describe("ISO 8601; when the launch or content goes live"),
      publishEndDate: z.string().optional().describe("ISO 8601"),
      deviceFamilies: z
        .array(
          z.enum(["IPHONE", "IPAD", "APPLE_TV", "APPLE_WATCH", "MAC", "VISION"])
        )
        .optional(),
      locales: z
        .array(z.string())
        .optional()
        .describe("Localizations the release supports"),
      supplementalMaterialsUris: z
        .array(z.string())
        .optional()
        .describe("Links to press kits, videos, or screenshots"),
      inAppEventIds: z
        .array(z.string())
        .optional()
        .describe("Related in-app event IDs (from events-pull)"),
      launchInSelectMarketsFirst: z.boolean().optional(),
      notes: z.string().optional(),
      preOrderEnabled: z.boolean().optional(),
      territories: z
        .array(z.string())
        .optional()
        .describe("Supported territory IDs (USA, KOR, ...)"),
      submit: z
        .boolean()
        .optional()
        .describe("If true, submits the nomination (default: false, draft)"),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, shows whether it would create or update"),
    }),
  },
  handleNominationsPush,
  "Featuring Nominations"
);

// ============================================================================
// Release Management (release-*)
// ============================================================================

registerToolWithInfo(
  "release-check-versions",
  {
    description: "Check latest versions from App Store/Google Play.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      store: storeSchema.describe("Target store (default: both)"),
    }),
  },
  handleCheckLatestVersions,
  "Release Management"
);

registerToolWithInfo(
  "release-create",
  {
    description:
      "Create a new version on App Store/Google Play. If version is not provided, checks and displays latest versions from each store.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      version: z
        .string()
        .optional()
        .describe(
          "Version string to create (e.g., 1.2.0). If not provided, will check and display latest versions."
        ),
      store: storeSchema.describe("Target store (default: both)"),
      platform: appStorePlatformSchema,
      versionCodes: z
        .array(z.number())
        .optional()
        .describe(
          "Version code array for Google Play (required when creating Google Play version)"
        ),
    }),
  },
  handleAsoCreateVersion,
  "Release Management"
);

registerToolWithInfo(
  "release-pull-notes",
  {
    description: "Fetch release notes from App Store/Google Play.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      store: storeSchema.describe("Target store (default: both)"),
      dryRun: z
        .boolean()
        .optional()
        .describe("If true, only outputs result without actually saving"),
    }),
  },
  handleAsoPullReleaseNotes,
  "Release Management"
);

registerToolWithInfo(
  "release-update-notes",
  {
    description:
      "Update release notes (What's New) for App Store/Google Play version.",
    inputSchema: z.object({
      app: z.string().optional().describe("Registered app slug"),
      packageName: z.string().optional().describe("Google Play package name"),
      bundleId: z.string().optional().describe("App Store bundle ID"),
      store: storeSchema.describe("Target store (default: both)"),
      platform: appStorePlatformSchema,
      versionId: z
        .string()
        .optional()
        .describe(
          "App Store version ID (auto-detects editable version if not specified)"
        ),
      whatsNew: z
        .record(z.string(), z.string())
        .optional()
        .describe(
          'Release notes by locale (e.g., { "en-US": "Bug fixes", "ko": "Bug fixes" })'
        ),
      text: z
        .string()
        .optional()
        .describe("Source text to translate to all supported languages"),
      sourceLocale: z
        .string()
        .optional()
        .describe("Source locale (default: en-US)"),
    }),
  },
  handleUpdateNotes,
  "Release Management"
);

async function main() {
  console.error("[MCP] 🚀 Starting pabal-store-api-mcp server...");
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[MCP] ✅ Server connected and ready");
}

// Exported for CLI entrypoint (bin/pabal-store-api-mcp.js) so npx can start the server
export async function startServer() {
  return main();
}

// Only start server if this file is run directly (not imported)
// Check if the current file is the main module being executed
const isMainModule =
  import.meta.url === `file://${process.argv[1]}` ||
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMainModule) {
  startServer().catch((error) => {
    console.error("MCP server failed to start", error);
    process.exit(1);
  });
}
