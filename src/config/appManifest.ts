export interface AppManifest {
  readonly name: string;
  readonly version: string;
  readonly channel: 'stable' | 'beta' | 'nightly';
  readonly workspaceSchemaVersion: number;
  readonly backupSchemaVersion: number;
  readonly offlineFirst: true;
  readonly updateManifestUrl: string;
}

export interface FeatureFlags {
  readonly enablePairTilingFastPath: boolean;
  readonly enableStaggeredBrickTiling: boolean;
  readonly enableMultiSheetNesting: boolean;
  readonly enableDesktopTrace: boolean;
  readonly enable3DAssemblyPreview: boolean;
  readonly enableOfflineUpdateCheck: boolean;
}

export interface UpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'offline' | 'error';
  currentVersion: string;
  latestVersion?: string;
  channel?: string;
  notes?: string;
}

export const APP_MANIFEST: AppManifest = {
  name: 'Axis Lab Pro',
  version: '1.0.0',
  channel: 'stable',
  workspaceSchemaVersion: 3,
  backupSchemaVersion: 1,
  offlineFirst: true,
  updateManifestUrl: './version.json',
};

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  enablePairTilingFastPath: true,
  enableStaggeredBrickTiling: true,
  enableMultiSheetNesting: true,
  enableDesktopTrace: true,
  enable3DAssemblyPreview: true,
  enableOfflineUpdateCheck: true,
};

function parseSemver(v: string): [number, number, number] {
  const cleaned = String(v || '0.0.0').trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export async function checkForAppUpdate(
  manifestUrl: string = APP_MANIFEST.updateManifestUrl,
  timeoutMs: number = 3500
): Promise<UpdateCheckResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline', currentVersion: APP_MANIFEST.version };
  }
  if (typeof fetch !== 'function') {
    return { status: 'offline', currentVersion: APP_MANIFEST.version };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(manifestUrl, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) {
      return { status: 'offline', currentVersion: APP_MANIFEST.version };
    }
    const payload = (await res.json()) as { version?: string; channel?: string; notes?: string };
    const latest = typeof payload?.version === 'string' ? payload.version.trim() : '';
    if (!latest) {
      return { status: 'error', currentVersion: APP_MANIFEST.version };
    }
    if (compareSemver(latest, APP_MANIFEST.version) > 0) {
      return {
        status: 'update-available',
        currentVersion: APP_MANIFEST.version,
        latestVersion: latest,
        channel: payload.channel,
        notes: payload.notes,
      };
    }
    return {
      status: 'up-to-date',
      currentVersion: APP_MANIFEST.version,
      latestVersion: latest,
      channel: payload.channel,
    };
  } catch {
    return { status: 'offline', currentVersion: APP_MANIFEST.version };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
