import {
  ProgramArchiveItem,
  bulkImportProgramArchiveItems,
  loadProgramArchiveItems,
} from './AxisLab_ArchiveStore';
import { migrateBackupPayload } from './AxisLab_Migrations';

export const BACKUP_FORMAT_ID = 'AxisLab_FullBackup';
export const BACKUP_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  WORKSPACE: 'axis_lab_workspace_state_v2',
  NESTING_CONFIG: 'axislab_nesting_config_v1',
  MATERIAL_PRESETS: 'axis_lab_material_presets_v1',
  SHORTCUTS: 'axislab_custom_shortcuts_v1',
  STROKE_PX: 'axislab_workspace_stroke_px',
  SESSION_HEALTH: 'axislab_session_health_v1',
  RECOVERY_SNAPSHOT: 'axislab_recovery_snapshot_v1',
} as const;

export interface FullBackupBundle {
  format: typeof BACKUP_FORMAT_ID;
  version: number;
  app: 'Axis Lab Pro';
  exportedAt: string;
  summary: {
    canvasItemCount: number;
    archiveItemCount: number;
    materialPresetCount: number;
    hasNestingConfig: boolean;
    hasShortcuts: boolean;
  };
  workspace: Record<string, unknown> | null;
  nestingConfig: Record<string, unknown> | null;
  materialPresets: unknown[] | null;
  shortcuts: Record<string, string> | null;
  strokePx: number | null;
  archiveItems: ProgramArchiveItem[];
}

export interface ParsedBackupValidation {
  ok: boolean;
  kind: 'full' | 'legacy-archive' | 'invalid';
  bundle?: FullBackupBundle;
  error?: string;
}

export interface CrashRecoverySnapshot {
  savedAt: number;
  itemCount: number;
  payload: Record<string, unknown>;
}

function safeReadJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function buildFullBackupBundle(): Promise<FullBackupBundle> {
  const workspace = safeReadJson<Record<string, unknown>>(STORAGE_KEYS.WORKSPACE);
  const nestingConfig = safeReadJson<Record<string, unknown>>(STORAGE_KEYS.NESTING_CONFIG);
  const materialPresetsRaw = safeReadJson<unknown>(STORAGE_KEYS.MATERIAL_PRESETS);
  const materialPresets = Array.isArray(materialPresetsRaw) ? materialPresetsRaw : null;
  const shortcuts = safeReadJson<Record<string, string>>(STORAGE_KEYS.SHORTCUTS);
  const strokeRaw =
    typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.STROKE_PX) : null;
  const strokeNum = strokeRaw !== null ? Number(strokeRaw) : NaN;
  const strokePx = Number.isFinite(strokeNum) && strokeNum > 0 ? strokeNum : null;

  let archiveItems: ProgramArchiveItem[] = [];
  try {
    archiveItems = await loadProgramArchiveItems();
  } catch {
    archiveItems = [];
  }

  const canvasItems = Array.isArray((workspace as { canvasItems?: unknown[] } | null)?.canvasItems)
    ? ((workspace as { canvasItems: unknown[] }).canvasItems)
    : [];

  return {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_SCHEMA_VERSION,
    app: 'Axis Lab Pro',
    exportedAt: new Date().toISOString(),
    summary: {
      canvasItemCount: canvasItems.length,
      archiveItemCount: archiveItems.length,
      materialPresetCount: materialPresets ? materialPresets.length : 0,
      hasNestingConfig: Boolean(nestingConfig),
      hasShortcuts: Boolean(shortcuts && Object.keys(shortcuts).length > 0),
    },
    workspace,
    nestingConfig,
    materialPresets,
    shortcuts,
    strokePx,
    archiveItems,
  };
}

export async function downloadFullBackupJson(): Promise<FullBackupBundle> {
  const bundle = await buildFullBackupBundle();
  const content = JSON.stringify(bundle, null, 2);
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `AxisLab_FullBackup_${stamp}.axislab.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return bundle;
}

export function parseAndValidateBackupJson(rawText: string): ParsedBackupValidation {
  if (!rawText || !rawText.trim()) {
    return { ok: false, kind: 'invalid', error: 'الملف فارغ أو لا يحتوي على بيانات.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      kind: 'invalid',
      error: 'تنسيق JSON غير صالح. تأكد من اختيار ملف نسخة احتياطية سليم.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      kind: 'invalid',
      error: 'بنية الملف غير معروفة ولا يمكن استعادتها.',
    };
  }

  const obj = parsed as Record<string, unknown>;

  // Case 1: Official Full Backup Bundle
  if (obj.format === BACKUP_FORMAT_ID) {
    const version = Number(obj.version);
    if (!Number.isFinite(version) || version < 1 || version > BACKUP_SCHEMA_VERSION + 1) {
      return {
        ok: false,
        kind: 'invalid',
        error: `إصدار النسخة الاحتياطية غير مدعوم (${String(obj.version)}).`,
      };
    }

    const migratedObj = migrateBackupPayload(obj).data;
    const workspace =
      migratedObj.workspace &&
      typeof migratedObj.workspace === 'object' &&
      !Array.isArray(migratedObj.workspace)
        ? (migratedObj.workspace as Record<string, unknown>)
        : null;
    const nestingConfig =
      obj.nestingConfig &&
      typeof obj.nestingConfig === 'object' &&
      !Array.isArray(obj.nestingConfig)
        ? (obj.nestingConfig as Record<string, unknown>)
        : null;
    const materialPresets = Array.isArray(obj.materialPresets) ? obj.materialPresets : null;
    const shortcuts =
      obj.shortcuts && typeof obj.shortcuts === 'object' && !Array.isArray(obj.shortcuts)
        ? (obj.shortcuts as Record<string, string>)
        : null;
    const strokePxNum = Number(obj.strokePx);
    const strokePx = Number.isFinite(strokePxNum) && strokePxNum > 0 ? strokePxNum : null;
    const archiveItems = Array.isArray(obj.archiveItems)
      ? (obj.archiveItems as ProgramArchiveItem[]).filter(
          (it) => it && typeof it === 'object' && typeof it.svg === 'string' && it.svg.length > 0
        )
      : [];

    const canvasItems = Array.isArray((workspace as { canvasItems?: unknown[] } | null)?.canvasItems)
      ? (workspace as { canvasItems: unknown[] }).canvasItems
      : [];

    return {
      ok: true,
      kind: 'full',
      bundle: {
        format: BACKUP_FORMAT_ID,
        version,
        app: 'Axis Lab Pro',
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
        summary: {
          canvasItemCount: canvasItems.length,
          archiveItemCount: archiveItems.length,
          materialPresetCount: materialPresets ? materialPresets.length : 0,
          hasNestingConfig: Boolean(nestingConfig),
          hasShortcuts: Boolean(shortcuts && Object.keys(shortcuts).length > 0),
        },
        workspace,
        nestingConfig,
        materialPresets,
        shortcuts,
        strokePx,
        archiveItems,
      },
    };
  }

  // Case 2: Legacy Program Archive Backup
  const legacyItems = Array.isArray(parsed)
    ? parsed
    : obj.format === 'AxisLab_ProgramArchive' && Array.isArray(obj.items)
    ? obj.items
    : null;

  if (legacyItems && legacyItems.length > 0) {
    const validItems = (legacyItems as ProgramArchiveItem[]).filter(
      (it) => it && typeof it === 'object' && typeof it.svg === 'string' && it.svg.length > 0
    );
    if (validItems.length === 0) {
      return {
        ok: false,
        kind: 'invalid',
        error: 'ملف الأرشيف لا يحتوي على تصاميم صالحة للاستيراد.',
      };
    }
    return {
      ok: true,
      kind: 'legacy-archive',
      bundle: {
        format: BACKUP_FORMAT_ID,
        version: BACKUP_SCHEMA_VERSION,
        app: 'Axis Lab Pro',
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
        summary: {
          canvasItemCount: 0,
          archiveItemCount: validItems.length,
          materialPresetCount: 0,
          hasNestingConfig: false,
          hasShortcuts: false,
        },
        workspace: null,
        nestingConfig: null,
        materialPresets: null,
        shortcuts: null,
        strokePx: null,
        archiveItems: validItems,
      },
    };
  }

  // Case 3: Raw single workspace export fallback (has canvasItems)
  if (Array.isArray(obj.canvasItems)) {
    return {
      ok: true,
      kind: 'full',
      bundle: {
        format: BACKUP_FORMAT_ID,
        version: BACKUP_SCHEMA_VERSION,
        app: 'Axis Lab Pro',
        exportedAt: new Date().toISOString(),
        summary: {
          canvasItemCount: obj.canvasItems.length,
          archiveItemCount: 0,
          materialPresetCount: 0,
          hasNestingConfig: false,
          hasShortcuts: false,
        },
        workspace: obj,
        nestingConfig: null,
        materialPresets: null,
        shortcuts: null,
        strokePx: null,
        archiveItems: [],
      },
    };
  }

  return {
    ok: false,
    kind: 'invalid',
    error: 'هذا الملف ليس نسخة احتياطية معتمدة من Axis Lab Pro.',
  };
}

export async function restoreFullBackupBundle(
  bundle: FullBackupBundle,
  mode: 'replace' | 'merge'
): Promise<{
  restoredWorkspace: boolean;
  restoredArchiveCount: number;
}> {
  let restoredWorkspace = false;

  if (typeof localStorage !== 'undefined') {
    if (bundle.nestingConfig) {
      try {
        localStorage.setItem(STORAGE_KEYS.NESTING_CONFIG, JSON.stringify(bundle.nestingConfig));
      } catch {
        // Ignore quota errors
      }
    }
    if (bundle.materialPresets && bundle.materialPresets.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEYS.MATERIAL_PRESETS, JSON.stringify(bundle.materialPresets));
      } catch {
        // Ignore quota errors
      }
    }
    if (bundle.shortcuts) {
      try {
        localStorage.setItem(STORAGE_KEYS.SHORTCUTS, JSON.stringify(bundle.shortcuts));
      } catch {
        // Ignore quota errors
      }
    }
    if (bundle.strokePx && bundle.strokePx > 0) {
      try {
        localStorage.setItem(STORAGE_KEYS.STROKE_PX, String(bundle.strokePx));
      } catch {
        // Ignore quota errors
      }
    }
    if (bundle.workspace && mode === 'replace') {
      try {
        localStorage.setItem(STORAGE_KEYS.WORKSPACE, JSON.stringify(bundle.workspace));
        restoredWorkspace = true;
      } catch {
        // Ignore quota errors
      }
    } else if (bundle.workspace && mode === 'merge') {
      try {
        const existing = safeReadJson<Record<string, unknown>>(STORAGE_KEYS.WORKSPACE);
        const existingItems = Array.isArray(existing?.canvasItems)
          ? (existing.canvasItems as Record<string, unknown>[])
          : [];
        const incomingItems = Array.isArray(bundle.workspace.canvasItems)
          ? (bundle.workspace.canvasItems as Record<string, unknown>[])
          : [];
        const existingIds = new Set(existingItems.map((it) => String(it.id ?? '')));
        const dedupedIncoming = incomingItems.map((it, idx) => {
          const origId = String(it.id ?? `merged-${Date.now()}-${idx}`);
          return existingIds.has(origId)
            ? { ...it, id: `${origId}-restored-${idx}` }
            : it;
        });
        const merged = {
          ...(existing || bundle.workspace),
          canvasItems: [...existingItems, ...dedupedIncoming],
        };
        localStorage.setItem(STORAGE_KEYS.WORKSPACE, JSON.stringify(merged));
        restoredWorkspace = dedupedIncoming.length > 0;
      } catch {
        // Ignore quota errors
      }
    }
  }

  let restoredArchiveCount = 0;
  if (bundle.archiveItems.length > 0) {
    await bulkImportProgramArchiveItems(bundle.archiveItems);
    restoredArchiveCount = bundle.archiveItems.length;
  }

  return { restoredWorkspace, restoredArchiveCount };
}

export function markSessionActive(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEYS.SESSION_HEALTH,
      JSON.stringify({ cleanExit: false, startedAt: Date.now() })
    );
  } catch {
    // Ignore
  }
}

export function markSessionCleanShutdown(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEYS.SESSION_HEALTH,
      JSON.stringify({ cleanExit: true, closedAt: Date.now() })
    );
  } catch {
    // Ignore
  }
}

export function wasPreviousSessionUnclean(): boolean {
  const health = safeReadJson<{ cleanExit?: boolean }>(STORAGE_KEYS.SESSION_HEALTH);
  return Boolean(health && health.cleanExit === false);
}

export function saveCrashRecoverySnapshot(payload: Record<string, unknown>, itemCount: number): void {
  if (typeof localStorage === 'undefined') return;
  if (itemCount <= 0) return;
  try {
    const snapshot: CrashRecoverySnapshot = {
      savedAt: Date.now(),
      itemCount,
      payload,
    };
    const serialized = JSON.stringify(snapshot);
    if (serialized.length < 1_800_000) {
      localStorage.setItem(STORAGE_KEYS.RECOVERY_SNAPSHOT, serialized);
    }
  } catch {
    // Never disrupt user work if recovery storage is full
  }
}

export function detectCrashRecoverySnapshot(currentCanvasCount: number): CrashRecoverySnapshot | null {
  if (typeof localStorage === 'undefined') return null;
  if (!wasPreviousSessionUnclean()) return null;
  const snap = safeReadJson<CrashRecoverySnapshot>(STORAGE_KEYS.RECOVERY_SNAPSHOT);
  if (!snap || typeof snap !== 'object' || !snap.payload || !snap.itemCount || snap.itemCount <= 0) {
    return null;
  }
  const savedWorkspace = safeReadJson<{ updatedAt?: number; canvasItems?: unknown[] }>(
    STORAGE_KEYS.WORKSPACE
  );
  const lastSavedAt = Number(savedWorkspace?.updatedAt || 0);
  // Offer recovery when snapshot is meaningfully newer or has more parts than current canvas
  if (snap.savedAt > lastSavedAt + 1500 || snap.itemCount > currentCanvasCount) {
    return snap;
  }
  return null;
}

export function clearCrashRecoverySnapshot(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEYS.RECOVERY_SNAPSHOT);
  } catch {
    // Ignore
  }
}

export function safeResetCorruptedWorkspace(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEYS.WORKSPACE);
    localStorage.removeItem(STORAGE_KEYS.RECOVERY_SNAPSHOT);
    markSessionCleanShutdown();
  } catch {
    // Ignore
  }
}
