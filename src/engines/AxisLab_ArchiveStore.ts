import { ParsedDxfPolyline } from './AxisLab_DxfImporter';
import {
  ImportedGeometryUnderstanding,
  UniversalFileFormat,
} from './AxisLab_UniversalImportEngine';

export interface ProgramArchiveItem {
  id: string;
  name: string;
  originalFileName: string;
  format: UniversalFileFormat | 'WORKSPACE';
  sourceKind: 'vector' | 'raster';
  /** Assigned sidebar category key (e.g. 'BoxesAndEngineering', 'ImageToVector', or 'CustomSavedMenu') */
  menuCategoryKey: string;
  /** When true, this archived design appears directly inside the program's sidebar Tools category menu */
  pinnedToProgramMenu: boolean;
  svg: string;
  dxf: string;
  polylines: ParsedDxfPolyline[];
  widthMm: number;
  heightMm: number;
  partsCount: number;
  cutCount: number;
  scoreCount: number;
  engraveCount: number;
  archetypeLabelAr: string;
  notes?: string;
  tags: string[];
  understanding?: ImportedGeometryUnderstanding;
  createdAt: number;
  updatedAt: number;
}

const IDB_DB_NAME = 'AxisLab_ProgramArchive_DB';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'archive_items';
const LS_FALLBACK_KEY = 'axislab_program_archive_fallback_v1';

export const CUSTOM_SAVED_MENU_KEY = 'CustomSavedMenu';

function openArchiveDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          const store = db.createObjectStore(IDB_STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('menuCategoryKey', 'menuCategoryKey', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalFallback(): ProgramArchiveItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(items: ProgramArchiveItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    // Store full payload when within quota, otherwise strip heavy DXF string for fallback index
    const serialized = JSON.stringify(items);
    if (serialized.length < 3_500_000) {
      localStorage.setItem(LS_FALLBACK_KEY, serialized);
    } else {
      const compact = items.map((it) => ({
        ...it,
        dxf: it.dxf.length > 60_000 ? '' : it.dxf,
      }));
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(compact));
    }
  } catch {
    // Ignore localStorage quota error when IndexedDB is primary
  }
}

export async function loadProgramArchiveItems(): Promise<ProgramArchiveItem[]> {
  const db = await openArchiveDb();
  if (!db) {
    return readLocalFallback().sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (Array.isArray(req.result) ? req.result : []) as ProgramArchiveItem[];
        rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        if (rows.length > 0) {
          resolve(rows);
        } else {
          resolve(readLocalFallback().sort((a, b) => b.updatedAt - a.updatedAt));
        }
      };
      req.onerror = () => {
        resolve(readLocalFallback().sort((a, b) => b.updatedAt - a.updatedAt));
      };
    } catch {
      resolve(readLocalFallback().sort((a, b) => b.updatedAt - a.updatedAt));
    }
  });
}

export async function saveProgramArchiveItem(
  item: ProgramArchiveItem
): Promise<ProgramArchiveItem[]> {
  const normalized: ProgramArchiveItem = {
    ...item,
    id: item.id || `arch-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    updatedAt: Date.now(),
    createdAt: item.createdAt || Date.now(),
    tags: Array.isArray(item.tags) ? item.tags : [],
  };

  const db = await openArchiveDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        tx.objectStore(IDB_STORE_NAME).put(normalized);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  const existingFallback = readLocalFallback().filter((x) => x.id !== normalized.id);
  const nextFallback = [normalized, ...existingFallback];
  writeLocalFallback(nextFallback);

  return loadProgramArchiveItems();
}

export async function deleteProgramArchiveItem(id: string): Promise<ProgramArchiveItem[]> {
  const db = await openArchiveDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        tx.objectStore(IDB_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  const nextFallback = readLocalFallback().filter((x) => x.id !== id);
  writeLocalFallback(nextFallback);

  return loadProgramArchiveItems();
}

export async function bulkImportProgramArchiveItems(
  incomingItems: ProgramArchiveItem[]
): Promise<ProgramArchiveItem[]> {
  let latest: ProgramArchiveItem[] = [];
  for (const raw of incomingItems) {
    if (!raw || typeof raw !== 'object' || !raw.svg) continue;
    latest = await saveProgramArchiveItem({
      id: raw.id || `arch-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name: String(raw.name || 'تصميم مستورد'),
      originalFileName: String(raw.originalFileName || 'imported.cad'),
      format: raw.format || 'CAD',
      sourceKind: raw.sourceKind === 'raster' ? 'raster' : 'vector',
      menuCategoryKey: String(raw.menuCategoryKey || CUSTOM_SAVED_MENU_KEY),
      pinnedToProgramMenu: Boolean(raw.pinnedToProgramMenu),
      svg: String(raw.svg),
      dxf: String(raw.dxf || ''),
      polylines: Array.isArray(raw.polylines) ? raw.polylines : [],
      widthMm: Math.max(4, Number(raw.widthMm) || 100),
      heightMm: Math.max(4, Number(raw.heightMm) || 100),
      partsCount: Math.max(1, Number(raw.partsCount) || 1),
      cutCount: Math.max(0, Number(raw.cutCount) || 0),
      scoreCount: Math.max(0, Number(raw.scoreCount) || 0),
      engraveCount: Math.max(0, Number(raw.engraveCount) || 0),
      archetypeLabelAr: String(raw.archetypeLabelAr || 'تصميم محفوظ'),
      notes: raw.notes ? String(raw.notes) : '',
      tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
      understanding: raw.understanding,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Date.now(),
    });
  }
  return latest.length > 0 ? latest : loadProgramArchiveItems();
}

export function serializeArchiveToBackupJson(items: ProgramArchiveItem[]): string {
  return JSON.stringify(
    {
      format: 'AxisLab_ProgramArchive',
      version: 1,
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2
  );
}
