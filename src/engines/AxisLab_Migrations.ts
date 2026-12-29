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

const WORKSPACE_MIGRATIONS: MigrationStep<Record<string, any>>[] = [
  {
    fromVersion: 1,
    toVersion: 2,
    description: 'Normalize item sheetIndex, rotation, and scale fields',
    migrate: (state) => {
      const items = Array.isArray(state.items)
        ? state.items.map((it: any) => ({
            ...it,
            sheetIndex: Number.isFinite(Number(it?.sheetIndex)) ? Math.max(0, Math.floor(Number(it.sheetIndex))) : 0,
            rotation: Number.isFinite(Number(it?.rotation)) ? Number(it.rotation) : 0,
            scaleX: Number.isFinite(Number(it?.scaleX)) ? Number(it.scaleX) : 1,
            scaleY: Number.isFinite(Number(it?.scaleY)) ? Number(it.scaleY) : 1,
          }))
        : [];
      return {
        ...state,
        items,
        schemaVersion: 2,
      };
    },
  },
  {
    fromVersion: 2,
    toVersion: 3,
    description: 'Add multi-sheet metadata, sheet gap default (100mm), and nestingMetrics container',
    migrate: (state) => {
      const sheetGapMm = Number.isFinite(Number(state.sheetGapMm)) ? Number(state.sheetGapMm) : 100;
      const sheetCount = Math.max(
        1,
        Number.isFinite(Number(state.sheetCount))
          ? Math.floor(Number(state.sheetCount))
          : Array.isArray(state.items)
            ? state.items.reduce((m: number, it: any) => Math.max(m, (Number(it?.sheetIndex) || 0) + 1), 1)
            : 1
      );
      return {
        ...state,
        sheetGapMm,
        sheetCount,
        nestingMetrics: state.nestingMetrics ?? null,
        viewport: state.viewport ?? { zoom: 1, panX: 0, panY: 0 },
        schemaVersion: 3,
      };
    },
  },
];

export function migrateWorkspaceState<T extends Record<string, any>>(
  raw: T | null | undefined,
  targetVersion: number = CURRENT_WORKSPACE_SCHEMA_VERSION
): MigrationResult<Record<string, any>> {
  const base: Record<string, any> = raw && typeof raw === 'object' ? { ...raw } : { items: [] };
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
  const fromVersion = Number.isFinite(Number(base.backupSchemaVersion))
    ? Math.max(1, Math.floor(Number(base.backupSchemaVersion)))
    : 1;
  const workspaceResult = migrateWorkspaceState(base.workspace ?? base, CURRENT_WORKSPACE_SCHEMA_VERSION);
  return {
    data: {
      ...base,
      backupSchemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      workspace: workspaceResult.data,
    },
    fromVersion,
    toVersion: CURRENT_BACKUP_SCHEMA_VERSION,
    appliedSteps: workspaceResult.appliedSteps,
  };
}
