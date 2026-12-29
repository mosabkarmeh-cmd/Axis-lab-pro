/**
 * AxisLab_Persistence.ts
 * Isolated 100% offline atomic workspace persistence engine for Axis Lab Pro.
 * Primary store: IndexedDB (full lossless SVG/DXF + custom metadata).
 * Fallback store: localStorage (compact quota-safe snapshot on QuotaExceededError).
 */

import { APP_MANIFEST } from '../config/appManifest';
import { migrateWorkspaceState } from './AxisLab_Migrations';

export const WORKSPACE_IDB_NAME = 'axislab_workspace_db_v1';
export const WORKSPACE_IDB_STORE = 'snapshots';
export const WORKSPACE_IDB_KEY = 'active_workspace';
export const WORKSPACE_LS_KEY = 'axis_lab_workspace_state_v2';
export const WORKSPACE_SCHEMA_VERSION = APP_MANIFEST.workspaceSchemaVersion;

export const CUSTOM_ITEM_PROPS = [
  'id',
  'name',
  'categoryKey',
  'toolKey',
  'svg',
  'dxf',
  'x',
  'y',
  'rotation',
  'scale',
  'scaleX',
  'scaleY',
  'flipX',
  'flipY',
  'locked',
  'widthMm',
  'heightMm',
  'groupId',
  'materialPresetId',
  'materialPresetName',
  'paramValues',
  'sheetIndex',
  'excludeFromExport',
  'layerType',
  'isCut',
  'isEngrave',
  'pieceMeta',
  'selectable',
  'evented',
] as const;

export interface PersistedWorkspaceItem {
  id: string;
  name: string;
  categoryKey: string;
  toolKey: string;
  svg: string;
  dxf: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  widthMm: number;
  heightMm: number;
  groupId?: string;
  materialPresetId?: string;
  materialPresetName?: string;
  paramValues?: Record<string, any>;
  sheetIndex?: number;
  excludeFromExport?: boolean;
  layerType?: string;
  isCut?: boolean;
  isEngrave?: boolean;
  pieceMeta?: Record<string, any>;
  selectable?: boolean;
  evented?: boolean;
}

export interface WorkspaceSnapshot {
  schemaVersion: number;
  savedAt: number;
  selectedCategoryKey?: string;
  selectedToolKey?: string;
  paramValues?: Record<string, any>;
  canvasItems: PersistedWorkspaceItem[];
  selectedItemId: string | null;
  selectedItemIds: string[];
  zoom: number;
  pan: { x: number; y: number };
  sheetsCount: number;
  activeSheetIndex: number;
  showSheetOverlay: boolean;
  nestingMetrics: Record<string, any> | null;
}

function deepSafeClone<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

function sanitizePersistedItem(raw: any): PersistedWorkspaceItem | null {
  if (!raw || typeof raw !== 'object') return null;
  // Never persist helper frames, sheet guides, or grid artifacts
  if (raw.excludeFromExport === true) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : null;
  if (!id) return null;

  const out: Record<string, any> = {};
  for (const key of CUSTOM_ITEM_PROPS) {
    if (key in raw && raw[key] !== undefined) {
      out[key] =
        key === 'paramValues' || key === 'pieceMeta'
          ? deepSafeClone(raw[key])
          : raw[key];
    }
  }

  out.id = id;
  out.name = typeof raw.name === 'string' ? raw.name : id;
  out.categoryKey = typeof raw.categoryKey === 'string' ? raw.categoryKey : 'BoxesAndEnclosures';
  out.toolKey = typeof raw.toolKey === 'string' ? raw.toolKey : 'FingerJointBox';
  out.svg = typeof raw.svg === 'string' ? raw.svg : '';
  out.dxf = typeof raw.dxf === 'string' ? raw.dxf : '';
  out.x = Number.isFinite(Number(raw.x)) ? Number(raw.x) : 0;
  out.y = Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0;
  out.rotation = Number.isFinite(Number(raw.rotation)) ? Number(raw.rotation) : 0;
  out.scale = Number.isFinite(Number(raw.scale)) && Number(raw.scale) > 0 ? Number(raw.scale) : 1;
  out.scaleX =
    Number.isFinite(Number(raw.scaleX)) && Number(raw.scaleX) > 0
      ? Number(raw.scaleX)
      : out.scale;
  out.scaleY =
    Number.isFinite(Number(raw.scaleY)) && Number(raw.scaleY) > 0
      ? Number(raw.scaleY)
      : out.scale;
  out.flipX = Boolean(raw.flipX);
  out.flipY = Boolean(raw.flipY);
  out.locked = Boolean(raw.locked);
  out.widthMm = Number.isFinite(Number(raw.widthMm)) ? Number(raw.widthMm) : 100;
  out.heightMm = Number.isFinite(Number(raw.heightMm)) ? Number(raw.heightMm) : 100;
  if (raw.sheetIndex !== undefined) {
    out.sheetIndex = Math.max(0, Math.floor(Number(raw.sheetIndex) || 0));
  }
  out.excludeFromExport = false;
  return out as PersistedWorkspaceItem;
}

/**
 * Serializes complete workspace state into a clean, atomic, lossless snapshot.
 * Explicitly preserves all custom item metadata, multi-sheet state, nesting metrics,
 * and viewport transform (zoom + pan) while stripping non-exportable guide frames.
 */
export function serializeWorkspaceSnapshot(input: Partial<WorkspaceSnapshot>): WorkspaceSnapshot {
  const cleanItems: PersistedWorkspaceItem[] = [];
  for (const raw of Array.isArray(input.canvasItems) ? input.canvasItems : []) {
    const clean = sanitizePersistedItem(raw);
    if (clean) cleanItems.push(clean);
  }

  const validIds = new Set(cleanItems.map((it) => it.id));
  const selectedItemId =
    input.selectedItemId && validIds.has(input.selectedItemId) ? input.selectedItemId : null;
  const selectedItemIds = Array.isArray(input.selectedItemIds)
    ? input.selectedItemIds.filter((id) => validIds.has(id))
    : selectedItemId
    ? [selectedItemId]
    : [];

  const metrics = input.nestingMetrics ? deepSafeClone(input.nestingMetrics) : null;
  const derivedSheets = Math.max(
    1,
    Math.floor(
      Number(input.sheetsCount) ||
        Number((metrics as any)?.sheetsUsedCount) ||
        Math.max(1, ...cleanItems.map((i) => (i.sheetIndex ?? 0) + 1))
    )
  );

  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    savedAt: Date.now(),
    selectedCategoryKey: input.selectedCategoryKey,
    selectedToolKey: input.selectedToolKey,
    paramValues: input.paramValues ? deepSafeClone(input.paramValues) : undefined,
    canvasItems: cleanItems,
    selectedItemId,
    selectedItemIds,
    zoom: Number.isFinite(Number(input.zoom)) && Number(input.zoom) > 0 ? Number(input.zoom) : 1,
    pan: {
      x: Number.isFinite(Number(input.pan?.x)) ? Number(input.pan?.x) : 0,
      y: Number.isFinite(Number(input.pan?.y)) ? Number(input.pan?.y) : 0,
    },
    sheetsCount: derivedSheets,
    activeSheetIndex: Math.max(0, Math.min(derivedSheets - 1, Math.floor(Number(input.activeSheetIndex) || 0))),
    showSheetOverlay: input.showSheetOverlay !== false,
    nestingMetrics: metrics,
  };
}

/**
 * Restores a raw JSON/IDB snapshot safely while preserving exact coordinates,
 * rotations, scales, custom props, nesting summary, and multi-sheet metadata.
 */
export function deserializeWorkspaceSnapshot(raw: any): WorkspaceSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.canvasItems) && !Array.isArray(raw.items)) return null;
  const needsMigration =
    !Array.isArray(raw.canvasItems) ||
    Array.isArray(raw.items) ||
    'sheetCount' in raw ||
    'viewport' in raw ||
    (Number.isFinite(Number(raw.schemaVersion)) && Number(raw.schemaVersion) < WORKSPACE_SCHEMA_VERSION);
  const normalized = needsMigration
    ? migrateWorkspaceState(raw, WORKSPACE_SCHEMA_VERSION).data
    : raw;
  if (!Array.isArray(normalized.canvasItems)) return null;
  return serializeWorkspaceSnapshot(normalized);
}

function buildCompactLsFallback(snapshot: WorkspaceSnapshot, stripSvg = false): WorkspaceSnapshot {
  return {
    ...snapshot,
    canvasItems: snapshot.canvasItems.map((it) => {
      const maxSvg = stripSvg ? 0 : 32000;
      return {
        ...it,
        svg: it.svg && it.svg.length <= maxSvg ? it.svg : '',
        dxf: '',
      };
    }),
  };
}

export function saveSnapshotToLocalStorage(snapshot: WorkspaceSnapshot): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const compact = buildCompactLsFallback(snapshot, false);
    localStorage.setItem(WORKSPACE_LS_KEY, JSON.stringify(compact));
    return true;
  } catch {
    // Handle QuotaExceededError gracefully with ultra-compact metadata snapshot
    try {
      if (typeof localStorage === 'undefined') return false;
      const ultra = buildCompactLsFallback(snapshot, true);
      localStorage.setItem(WORKSPACE_LS_KEY, JSON.stringify(ultra));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadSnapshotFromLocalStorage(): WorkspaceSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WORKSPACE_LS_KEY);
    if (!raw) return null;
    return deserializeWorkspaceSnapshot(JSON.parse(raw));
  } catch {
    return null;
  }
}

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(WORKSPACE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WORKSPACE_IDB_STORE)) {
          db.createObjectStore(WORKSPACE_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves full lossless snapshot to IndexedDB AND writes a compact mirror to localStorage
 * for instant synchronous startup recovery.
 */
export async function saveWorkspaceSnapshot(input: Partial<WorkspaceSnapshot>): Promise<WorkspaceSnapshot> {
  const snapshot = serializeWorkspaceSnapshot(input);
  // Always keep a compact synchronous localStorage copy for unload safety
  saveSnapshotToLocalStorage(snapshot);

  const db = await openWorkspaceDb();
  if (!db) return snapshot;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_IDB_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_IDB_STORE).put(snapshot, WORKSPACE_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
  return snapshot;
}

/**
 * Loads the newest valid snapshot from IndexedDB (preferred, lossless SVG/DXF),
 * falling back to localStorage if IndexedDB is empty or unavailable.
 */
export async function loadWorkspaceSnapshot(): Promise<WorkspaceSnapshot | null> {
  const lsSnap = loadSnapshotFromLocalStorage();
  const db = await openWorkspaceDb();
  if (!db) return lsSnap;

  const idbSnap = await new Promise<WorkspaceSnapshot | null>((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_IDB_STORE, 'readonly');
      const req = tx.objectStore(WORKSPACE_IDB_STORE).get(WORKSPACE_IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(deserializeWorkspaceSnapshot(req.result));
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });

  if (idbSnap && lsSnap) {
    return idbSnap.savedAt >= lsSnap.savedAt ? idbSnap : lsSnap;
  }
  return idbSnap || lsSnap;
}

/**
 * Explicitly wipes persisted workspace state (used ONLY on explicit "New Project / Clear All").
 */
export async function clearWorkspaceSnapshot(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WORKSPACE_LS_KEY);
    }
  } catch {
    // ignore
  }
  const db = await openWorkspaceDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WORKSPACE_IDB_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_IDB_STORE).delete(WORKSPACE_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

/**
 * Strict boot hydration lock: blocks auto-save, auto-update, smart placement,
 * and auto-nesting while restoring a persisted snapshot.
 */
export function createHydrationGuard(initiallyHydrating = true) {
  let hydrating = initiallyHydrating;
  return {
    isHydrating(): boolean {
      return hydrating;
    },
    beginHydration(): void {
      hydrating = true;
    },
    finishHydration(): void {
      hydrating = false;
    },
    canAutoSave(): boolean {
      return !hydrating;
    },
    canAutoGenerate(): boolean {
      return !hydrating;
    },
  };
}
