export interface MigrationStep<T = Record<string, any>> {
  fromVersion: number;
  toVersion: number;
  description: string;
  migrate: (state: T) => T;
}

export interface MigrationResult<T = Record<string, any>> {
  data: T;
  fromVersion: number;
  toVersion: number;
  appliedSteps: number[];
}

export const CURRENT_WORKSPACE_SCHEMA_VERSION = 3;
export const CURRENT_BACKUP_SCHEMA_VERSION = 1;

function normalizePanAndZoom(state: Record<string, any>): { pan: { x: number; y: number }; zoom: number } {
  const rawPan = state.pan && typeof state.pan === 'object' ? state.pan : null;
  const rawVp = state.viewport && typeof state.viewport === 'object' ? state.viewport : null;
  const panX = Number.isFinite(Number(rawPan?.x))
    ? Number(rawPan.x)
    : Number.isFinite(Number(rawVp?.panX))
      ? Number(rawVp.panX)
      : Number.isFinite(Number(rawVp?.x))
        ? Number(rawVp.x)
        : 0;
  const panY = Number.isFinite(Number(rawPan?.y))
    ? Number(rawPan.y)
    : Number.isFinite(Number(rawVp?.panY))
      ? Number(rawVp.panY)
      : Number.isFinite(Number(rawVp?.y))
        ? Number(rawVp.y)
        : 0;
  const zoom = Number.isFinite(Number(state.zoom))
    ? Number(state.zoom)
    : Number.isFinite(Number(rawVp?.zoom))
      ? Number(rawVp.zoom)
      : 1;
  return { pan: { x: panX, y: panY }, zoom };
}

const WORKSPACE_MIGRATIONS: MigrationStep<Record<string, any>>[] = [
  {
    fromVersion: 1,
    toVersion: 2,
    description: 'Migrate legacy items -> canvasItems and normalize sheetIndex, rotation, scaleX, scaleY',
    migrate: (state) => {
      const sourceItems = Array.isArray(state.canvasItems)
        ? state.canvasItems
        : Array.isArray(state.items)
          ? state.items
          : [];
      const canvasItems = sourceItems.map((it: any) => ({
        ...it,
        sheetIndex: Number.isFinite(Number(it?.sheetIndex)) ? Math.max(0, Math.floor(Number(it.sheetIndex))) : 0,
        rotation: Number.isFinite(Number(it?.rotation)) ? Number(it.rotation) : 0,
        scaleX: Number.isFinite(Number(it?.scaleX)) ? Number(it.scaleX) : 1,
        scaleY: Number.isFinite(Number(it?.scaleY)) ? Number(it.scaleY) : 1,
      }));
      const next: Record<string, any> = {
        ...state,
        canvasItems,
        schemaVersion: 2,
      };
      delete next.items;
      return next;
    },
  },
  {
    fromVersion: 2,
    toVersion: 3,
    description: 'Align WorkspaceSnapshot v3 fields (sheetsCount, pan, zoom, selection, activeSheetIndex, showSheetOverlay, nestingMetrics)',
    migrate: (state) => {
      const canvasItems = Array.isArray(state.canvasItems)
        ? state.canvasItems.map((it: any) => ({
            ...it,
            sheetIndex: Number.isFinite(Number(it?.sheetIndex)) ? Math.max(0, Math.floor(Number(it.sheetIndex))) : 0,
            rotation: Number.isFinite(Number(it?.rotation)) ? Number(it.rotation) : 0,
            scaleX: Number.isFinite(Number(it?.scaleX)) ? Number(it.scaleX) : 1,
            scaleY: Number.isFinite(Number(it?.scaleY)) ? Number(it.scaleY) : 1,
          }))
        : Array.isArray(state.items)
          ? state.items.map((it: any) => ({
              ...it,
              sheetIndex: Number.isFinite(Number(it?.sheetIndex)) ? Math.max(0, Math.floor(Number(it.sheetIndex))) : 0,
              rotation: Number.isFinite(Number(it?.rotation)) ? Number(it.rotation) : 0,
              scaleX: Number.isFinite(Number(it?.scaleX)) ? Number(it.scaleX) : 1,
              scaleY: Number.isFinite(Number(it?.scaleY)) ? Number(it.scaleY) : 1,
            }))
          : [];

      const rawSheetsCount = state.sheetsCount ?? state.sheetCount;
      const derivedSheets = canvasItems.reduce(
        (m: number, it: any) => Math.max(m, (Number(it?.sheetIndex) || 0) + 1),
        1
      );
      const sheetsCount = Math.max(
        1,
        Number.isFinite(Number(rawSheetsCount)) ? Math.floor(Number(rawSheetsCount)) : derivedSheets
      );

      const { pan, zoom } = normalizePanAndZoom(state);

      const next: Record<string, any> = {
        ...state,
        canvasItems,
        selectedItemId: state.selectedItemId !== undefined ? state.selectedItemId : null,
        selectedItemIds: Array.isArray(state.selectedItemIds) ? state.selectedItemIds : [],
        zoom,
        pan,
        sheetsCount,
        activeSheetIndex: Number.isFinite(Number(state.activeSheetIndex))
          ? Math.max(0, Math.floor(Number(state.activeSheetIndex)))
          : 0,
        showSheetOverlay: typeof state.showSheetOverlay === 'boolean' ? state.showSheetOverlay : true,
        nestingMetrics: state.nestingMetrics !== undefined ? state.nestingMetrics : null,
        schemaVersion: 3,
      };
      delete next.items;
      delete next.sheetCount;
      delete next.viewport;
      return next;
    },
  },
];

export function migrateWorkspaceState<T extends Record<string, any>>(
  raw: T | null | undefined,
  targetVersion: number = CURRENT_WORKSPACE_SCHEMA_VERSION
): MigrationResult<Record<string, any>> {
  const base: Record<string, any> = raw && typeof raw === 'object' ? { ...raw } : { canvasItems: [] };
  const detectedVersion = Number.isFinite(Number(base.schemaVersion))
    ? Math.max(1, Math.floor(Number(base.schemaVersion)))
    : 1;

  let current = base;
  let version = detectedVersion;
  const appliedSteps: number[] = [];

  let guard = 0;
  while (version < targetVersion && guard++ < 20) {
    const step = WORKSPACE_MIGRATIONS.find((m) => m.fromVersion === version && m.toVersion <= targetVersion);
    if (!step) break;
    current = step.migrate(current);
    version = step.toVersion;
    appliedSteps.push(step.toVersion);
  }

  return {
    data: { ...current, schemaVersion: version },
    fromVersion: detectedVersion,
    toVersion: version,
    appliedSteps,
  };
}

export function migrateBackupPayload<T extends Record<string, any>>(
  raw: T | null | undefined
): MigrationResult<Record<string, any>> {
  const base: Record<string, any> = raw && typeof raw === 'object' ? { ...raw } : {};
  const rawVersion = base.version ?? base.backupSchemaVersion;
  const fromVersion = Number.isFinite(Number(rawVersion))
    ? Math.max(1, Math.floor(Number(rawVersion)))
    : 1;

  const hasWorkspaceField = 'workspace' in base;
  const migratedWorkspace =
    hasWorkspaceField && base.workspace && typeof base.workspace === 'object'
      ? migrateWorkspaceState(base.workspace as Record<string, any>, CURRENT_WORKSPACE_SCHEMA_VERSION)
      : null;

  const next: Record<string, any> = {
    ...base,
    format: base.format ?? 'AxisLab_FullBackup',
    version: CURRENT_BACKUP_SCHEMA_VERSION,
    app: base.app ?? 'Axis Lab Pro',
    exportedAt: typeof base.exportedAt === 'string' ? base.exportedAt : new Date().toISOString(),
    summary: base.summary,
    workspace: migratedWorkspace ? migratedWorkspace.data : hasWorkspaceField ? base.workspace ?? null : null,
    nestingConfig: base.nestingConfig !== undefined ? base.nestingConfig : null,
    materialPresets: base.materialPresets !== undefined ? base.materialPresets : null,
    shortcuts: base.shortcuts !== undefined ? base.shortcuts : null,
    strokePx: base.strokePx !== undefined ? base.strokePx : null,
    archiveItems: Array.isArray(base.archiveItems) ? base.archiveItems : [],
  };
  delete next.backupSchemaVersion;

  return {
    data: next,
    fromVersion,
    toVersion: CURRENT_BACKUP_SCHEMA_VERSION,
    appliedSteps: migratedWorkspace ? migratedWorkspace.appliedSteps : [],
  };
}
