export interface SavedProjectRecord {
  id: string;
  name: string;
  itemCount: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  updatedAt: number;
  createdAt: number;
  workspacePayload: Record<string, unknown>;
}

export interface SheetTemplateRecord {
  id: string;
  name: string;
  sheetWidth: number;
  sheetHeight: number;
  sheetMargin: number;
  partSpacing: number;
  builtIn?: boolean;
}

const PROJECTS_KEY = 'axislab_projects_registry_v1';
const ACTIVE_PROJECT_KEY = 'axislab_active_project_id_v1';
const SHEET_TEMPLATES_KEY = 'axislab_sheet_templates_v1';

export const BUILTIN_SHEET_TEMPLATES: SheetTemplateRecord[] = [
  {
    id: 'tpl-1200x800',
    name: 'قياسي ورش (1200×800 مم)',
    sheetWidth: 1200,
    sheetHeight: 800,
    sheetMargin: 5,
    partSpacing: 4,
    builtIn: true,
  },
  {
    id: 'tpl-900x600',
    name: 'متوسط CO2 (900×600 مم)',
    sheetWidth: 900,
    sheetHeight: 600,
    sheetMargin: 5,
    partSpacing: 4,
    builtIn: true,
  },
  {
    id: 'tpl-600x400',
    name: 'مدمج سريع (600×400 مم)',
    sheetWidth: 600,
    sheetHeight: 400,
    sheetMargin: 4,
    partSpacing: 3,
    builtIn: true,
  },
  {
    id: 'tpl-1300x900',
    name: 'صناعي كبير (1300×900 مم)',
    sheetWidth: 1300,
    sheetHeight: 900,
    sheetMargin: 6,
    partSpacing: 5,
    builtIn: true,
  },
  {
    id: 'tpl-400x300',
    name: 'ديود مكتبي (400×300 مم)',
    sheetWidth: 400,
    sheetHeight: 300,
    sheetMargin: 3,
    partSpacing: 2.5,
    builtIn: true,
  },
];

function readJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedProjects(): SavedProjectRecord[] {
  const list = readJson<unknown>(PROJECTS_KEY, []);
  if (!Array.isArray(list)) return [];
  return (list as SavedProjectRecord[])
    .filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getActiveProjectId(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (id) localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    else localStorage.removeItem(ACTIVE_PROJECT_KEY);
  } catch {
    // Ignore
  }
}

export function upsertSavedProject(input: {
  id?: string;
  name: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  workspacePayload: Record<string, unknown>;
}): { projects: SavedProjectRecord[]; saved: SavedProjectRecord } {
  const existing = loadSavedProjects();
  const now = Date.now();
  const rawItems = Array.isArray((input.workspacePayload as { canvasItems?: unknown[] }).canvasItems)
    ? (input.workspacePayload as { canvasItems: unknown[] }).canvasItems
    : [];
  const compactItems = rawItems.map((it: any) => ({
    ...it,
    svg: typeof it?.svg === 'string' && it.svg.length < 36000 ? it.svg : '',
    dxf: '',
  }));
  const compactPayload = {
    ...input.workspacePayload,
    canvasItems: compactItems,
    updatedAt: now,
  };

  const targetId = input.id || `proj-${now}-${Math.floor(Math.random() * 1000)}`;
  const prev = existing.find((p) => p.id === targetId);
  const record: SavedProjectRecord = {
    id: targetId,
    name: input.name.trim() || 'مشروع بدون اسم',
    itemCount: compactItems.length,
    sheetWidthMm: Number(input.sheetWidthMm) || 1200,
    sheetHeightMm: Number(input.sheetHeightMm) || 800,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
    workspacePayload: compactPayload,
  };

  const next = [record, ...existing.filter((p) => p.id !== targetId)].slice(0, 25);
  writeJson(PROJECTS_KEY, next);
  setActiveProjectId(record.id);
  return { projects: next, saved: record };
}

export function renameSavedProject(id: string, nextName: string): SavedProjectRecord[] {
  const clean = nextName.trim();
  if (!clean) return loadSavedProjects();
  const next = loadSavedProjects().map((p) =>
    p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p
  );
  writeJson(PROJECTS_KEY, next);
  return next;
}

export function duplicateSavedProject(id: string): SavedProjectRecord[] {
  const list = loadSavedProjects();
  const target = list.find((p) => p.id === id);
  if (!target) return list;
  const now = Date.now();
  const copy: SavedProjectRecord = {
    ...target,
    id: `proj-${now}-${Math.floor(Math.random() * 1000)}`,
    name: `${target.name} (نسخة)`,
    createdAt: now,
    updatedAt: now,
  };
  const next = [copy, ...list].slice(0, 25);
  writeJson(PROJECTS_KEY, next);
  return next;
}

export function deleteSavedProject(id: string): SavedProjectRecord[] {
  const next = loadSavedProjects().filter((p) => p.id !== id);
  writeJson(PROJECTS_KEY, next);
  if (getActiveProjectId() === id) {
    setActiveProjectId(null);
  }
  return next;
}

export function loadSheetTemplates(): SheetTemplateRecord[] {
  const customRaw = readJson<unknown>(SHEET_TEMPLATES_KEY, []);
  const custom = Array.isArray(customRaw)
    ? (customRaw as SheetTemplateRecord[]).filter(
        (t) =>
          t &&
          typeof t === 'object' &&
          typeof t.id === 'string' &&
          Number(t.sheetWidth) >= 100 &&
          Number(t.sheetHeight) >= 100
      )
    : [];
  return [...BUILTIN_SHEET_TEMPLATES, ...custom];
}

export function saveCustomSheetTemplate(tpl: {
  name: string;
  sheetWidth: number;
  sheetHeight: number;
  sheetMargin: number;
  partSpacing: number;
}): SheetTemplateRecord[] {
  const customRaw = readJson<unknown>(SHEET_TEMPLATES_KEY, []);
  const existingCustom = Array.isArray(customRaw) ? (customRaw as SheetTemplateRecord[]) : [];
  const nextItem: SheetTemplateRecord = {
    id: `tpl-custom-${Date.now()}`,
    name: tpl.name.trim() || `${tpl.sheetWidth}×${tpl.sheetHeight} مم`,
    sheetWidth: Math.max(100, Math.min(4000, Math.round(Number(tpl.sheetWidth) || 1200))),
    sheetHeight: Math.max(100, Math.min(3000, Math.round(Number(tpl.sheetHeight) || 800))),
    sheetMargin: Math.max(0, Math.min(50, Number(tpl.sheetMargin) || 5)),
    partSpacing: Math.max(0, Math.min(50, Number(tpl.partSpacing) || 4)),
    builtIn: false,
  };
  writeJson(SHEET_TEMPLATES_KEY, [nextItem, ...existingCustom].slice(0, 20));
  return loadSheetTemplates();
}

export function deleteCustomSheetTemplate(id: string): SheetTemplateRecord[] {
  const customRaw = readJson<unknown>(SHEET_TEMPLATES_KEY, []);
  const existingCustom = Array.isArray(customRaw) ? (customRaw as SheetTemplateRecord[]) : [];
  writeJson(
    SHEET_TEMPLATES_KEY,
    existingCustom.filter((t) => t.id !== id)
  );
  return loadSheetTemplates();
}
