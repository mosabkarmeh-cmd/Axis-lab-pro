import React, { Suspense } from 'react';
import { CategoriesConfig } from '../../engines/AxisLab_CategoryRegistry_Final_3D';
import { CUSTOM_SAVED_MENU_KEY, type ProgramArchiveItem } from '../../engines/AxisLab_ArchiveStore';
import { MaterialLibraryPanel, type MaterialPreset } from '../MaterialLibraryPanel';
import type { WorkspaceSheetItem3D } from '../../engines/AxisLab_BoxToolConstants';
import type { NestingConfig } from '../../engines/AxisLab_NestingEngine';
import { BatchProcessorPanel, ProgramArchivePanel } from '../../app/lazyModals';
import type { CanvasItem, SidebarMode } from '../../app/types';

export interface ExplorerSidebarProps {
  sidebarMode: SidebarMode;
  setSidebarMode: (mode: SidebarMode) => void;
  toolSearchQuery: string;
  setToolSearchQuery: (q: string) => void;
  expandedCategoryKeys: Record<string, boolean>;
  setExpandedCategoryKeys: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  selectedCategoryKey: string;
  selectedToolKey: string;
  onSelectTool: (catKey: string, toolKey: string) => void;
  programArchiveItems: ProgramArchiveItem[];
  activeCanvasItem: CanvasItem | null;
  onOpenImportStudio: () => void;
  onSaveSelectedCanvasItemToArchive: () => void;
  onInsertArchiveItem: (item: ProgramArchiveItem, replace?: boolean) => void;
  onEditArchiveItemInStudio: (item: ProgramArchiveItem) => void;
  onToggleArchivePinToMenu: React.ComponentProps<typeof ProgramArchivePanel>['onTogglePinToMenu'];
  onChangeArchiveMenuCategory: React.ComponentProps<typeof ProgramArchivePanel>['onChangeMenuCategory'];
  onDeleteArchiveItem: (id: string) => void;
  onImportArchiveBackup: React.ComponentProps<typeof ProgramArchivePanel>['onImportArchiveBackup'];
  onPreviewArchiveItem3D: (item: WorkspaceSheetItem3D) => void;
  materialPresets: MaterialPreset[];
  activePresetId: string | null;
  activePreset: MaterialPreset | null | undefined;
  onApplyMaterialPreset: (preset: MaterialPreset) => void;
  onSaveMaterialPreset: (presetData: Omit<MaterialPreset, 'id'>, existingId?: string) => void;
  onDeleteMaterialPreset: (id: string) => void;
  onResetMaterialPresets: () => void;
  canvasItems: CanvasItem[];
  selectedItemIds: string[];
  paramValues: Record<string, any>;
  nestingConfig: NestingConfig;
  setNestingConfig: React.Dispatch<React.SetStateAction<NestingConfig>>;
  onCommitBatchToCanvas: React.ComponentProps<typeof BatchProcessorPanel>['onCommitBatchToCanvas'];
}

export const ExplorerSidebar = React.memo(function ExplorerSidebar(props: ExplorerSidebarProps) {
  const {
    sidebarMode,
    setSidebarMode,
    toolSearchQuery,
    setToolSearchQuery,
    expandedCategoryKeys,
    setExpandedCategoryKeys,
    selectedCategoryKey,
    selectedToolKey,
    onSelectTool,
    programArchiveItems,
    activeCanvasItem,
    onOpenImportStudio,
    onSaveSelectedCanvasItemToArchive,
    onInsertArchiveItem,
    onEditArchiveItemInStudio,
    onToggleArchivePinToMenu,
    onChangeArchiveMenuCategory,
    onDeleteArchiveItem,
    onImportArchiveBackup,
    onPreviewArchiveItem3D,
    materialPresets,
    activePresetId,
    activePreset,
    onApplyMaterialPreset,
    onSaveMaterialPreset,
    onDeleteMaterialPreset,
    onResetMaterialPresets,
    canvasItems,
    selectedItemIds,
    paramValues,
    nestingConfig,
    setNestingConfig,
    onCommitBatchToCanvas,
  } = props;

  return (
    <aside className="bg-[#0E131B] border-l border-[#212C3D] flex flex-col h-full overflow-hidden select-none">
      <div className="border-b border-[#212C3D] bg-[#0A0E15] grid grid-cols-4">
        <button
          type="button"
          onClick={() => setSidebarMode('tools')}
          className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            sidebarMode === 'tools'
              ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
              : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
          }`}
        >
          <i className={`fa-solid fa-cubes text-[10px] ${sidebarMode === 'tools' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
          <span>الأدوات</span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('archive')}
          className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            sidebarMode === 'archive'
              ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
              : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
          }`}
        >
          <i className={`fa-solid fa-box-archive text-[10px] ${sidebarMode === 'archive' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
          <span>الأرشيف</span>
          {programArchiveItems.length > 0 && (
            <span className="font-mono text-[9.5px] tabular-nums text-[#64748B]">
              {programArchiveItems.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('materials')}
          className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            sidebarMode === 'materials'
              ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
              : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
          }`}
        >
          <i className={`fa-solid fa-layer-group text-[10px] ${sidebarMode === 'materials' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
          <span>الخامات</span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('batch')}
          className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            sidebarMode === 'batch'
              ? 'border-[#D98A54] text-[#F1F5F9] bg-[#0E131B]'
              : 'border-transparent text-[#8E9CB2] hover:text-[#F1F5F9] hover:bg-[#111824]'
          }`}
        >
          <i className={`fa-solid fa-gears text-[10px] ${sidebarMode === 'batch' ? 'text-[#D98A54]' : 'text-[#64748B]'}`}></i>
          <span>الدفعات</span>
        </button>
      </div>

      {sidebarMode === 'tools' && (
        <div className="flex-1 overflow-y-auto">
          <div className="flex items-center gap-1.5 sticky top-0 z-10 bg-[#0E131B] px-2.5 py-2 border-b border-[#212C3D]">
            <div className="relative flex-1">
              <i className="fa-solid fa-magnifying-glass absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#64748B] pointer-events-none"></i>
              <input
                type="text"
                value={toolSearchQuery}
                onChange={(e) => setToolSearchQuery(e.target.value)}
                placeholder="بحث في المولدات والأدوات الهندسية..."
                className="w-full bg-[#0A0E15] border border-[#212C3D] focus:border-[#D98A54] rounded pr-7 pl-6 py-1.5 text-[11.5px] text-[#F1F5F9] placeholder-[#64748B] focus:outline-none transition-colors"
              />
              {toolSearchQuery && (
                <button
                  type="button"
                  onClick={() => setToolSearchQuery('')}
                  title="مسح البحث"
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-[#9BA8BC] hover:text-[#F1F5F9] cursor-pointer"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const allKeys = [...Object.keys(CategoriesConfig), CUSTOM_SAVED_MENU_KEY];
                const allExpanded = allKeys.every((k) => expandedCategoryKeys[k]);
                const nextState: Record<string, boolean> = {};
                allKeys.forEach((k) => {
                  nextState[k] = !allExpanded;
                });
                setExpandedCategoryKeys(nextState);
              }}
              title="فتح أو طي جميع الأقسام بنقرة واحدة"
              className="w-7 h-7 rounded bg-[#0A0E15] hover:bg-[#1B2433] border border-[#212C3D] text-[10px] text-[#9BA8BC] hover:text-[#D98A54] transition-colors cursor-pointer flex items-center justify-center shrink-0"
            >
              <i className="fa-solid fa-bars-staggered"></i>
            </button>
          </div>

          {(() => {
            const normalizedQuery = toolSearchQuery.trim().toLowerCase();
            const customPinned = programArchiveItems.filter(
              (it) =>
                it.pinnedToProgramMenu &&
                (it.menuCategoryKey === CUSTOM_SAVED_MENU_KEY || !CategoriesConfig[it.menuCategoryKey]) &&
                (!normalizedQuery ||
                  it.name.toLowerCase().includes(normalizedQuery) ||
                  it.format.toLowerCase().includes(normalizedQuery))
            );
            if (customPinned.length === 0) return null;
            const isExpanded = normalizedQuery ? true : expandedCategoryKeys[CUSTOM_SAVED_MENU_KEY] !== false;
            return (
              <div className="rounded-xl border border-[#D98A54]/50 bg-[#162030] overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedCategoryKeys((prev) => ({
                      ...prev,
                      [CUSTOM_SAVED_MENU_KEY]: prev[CUSTOM_SAVED_MENU_KEY] === false,
                    }))
                  }
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-[#111824] hover:bg-[#162030] text-xs font-bold text-[#F1F5F9] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <i className="fa-solid fa-bookmark text-[#D98A54] w-4 text-center shrink-0"></i>
                    <span className="truncate text-[#F1F5F9]">قائمة التصاميم المحفوظة</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono tabular-nums text-[#D98A54]">
                      {customPinned.length}
                    </span>
                    <i
                      className={`fa-solid fa-chevron-down text-[10px] text-[#8B9BB2] transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-[#D98A54]' : ''
                      }`}
                    ></i>
                  </div>
                </button>
                {isExpanded && (
                  <div className="p-1.5 space-y-1 border-t border-[#243044]">
                    {customPinned.map((arch) => (
                      <div
                        key={arch.id}
                        className="w-full px-2 py-1.5 rounded-lg bg-[#111824] hover:bg-[#1E2A3D] border border-[#243044] flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => onInsertArchiveItem(arch, false)}
                          title="إدراج التصميم المحفوظ في اللوح"
                          className="flex-1 min-w-0 text-right cursor-pointer"
                        >
                          <div className="text-xs font-bold text-[#F1F5F9] truncate">{arch.name}</div>
                          <div className="text-[10px] font-mono tabular-nums text-[#8B9BB2]">
                            {arch.format} · {Math.round(arch.widthMm)}×{Math.round(arch.heightMm)}mm
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditArchiveItemInStudio(arch)}
                          title="تعديل في الاستوديو"
                          className="w-6 h-6 rounded bg-[#0A0F17] hover:text-[#D98A54] text-[#8B9BB2] text-[10px] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <i className="fa-solid fa-pen"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {Object.entries(CategoriesConfig).map(([catKey, category]) => {
            const normalizedQuery = toolSearchQuery.trim().toLowerCase();
            const allToolsEntries = Object.entries(category.tools);
            const toolsEntries = normalizedQuery
              ? allToolsEntries.filter(
                  ([tKey, tObj]) =>
                    tObj.name.toLowerCase().includes(normalizedQuery) ||
                    tKey.toLowerCase().includes(normalizedQuery) ||
                    category.title.toLowerCase().includes(normalizedQuery)
                )
              : allToolsEntries;

            const pinnedInCat = programArchiveItems.filter(
              (it) =>
                it.pinnedToProgramMenu &&
                it.menuCategoryKey === catKey &&
                (!normalizedQuery ||
                  it.name.toLowerCase().includes(normalizedQuery) ||
                  it.format.toLowerCase().includes(normalizedQuery))
            );

            if (normalizedQuery && toolsEntries.length === 0 && pinnedInCat.length === 0) {
              return null;
            }

            const isCatExpanded = normalizedQuery ? true : Boolean(expandedCategoryKeys[catKey]);
            const isCatActive = selectedCategoryKey === catKey;

            return (
              <div
                key={catKey}
                className={`border-b border-[#212C3D] transition-colors ${
                  isCatActive ? 'bg-[#111722]' : 'bg-[#0E131B]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedCategoryKeys((prev) => ({
                      ...prev,
                      [catKey]: !prev[catKey],
                    }))
                  }
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[#141B26] text-[11.5px] font-semibold font-display transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <i
                      className={`fa-solid ${category.icon} ${
                        isCatActive ? 'text-[#D98A54]' : 'text-[#64748B]'
                      } w-4 text-center text-[11px] shrink-0`}
                    ></i>
                    <span className={`truncate ${isCatActive ? 'text-[#F1F5F9]' : 'text-[#B4C0D2]'}`}>
                      {category.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                      {toolsEntries.length + pinnedInCat.length}
                    </span>
                    <i
                      className={`fa-solid fa-chevron-down text-[9px] text-[#64748B] transition-transform duration-150 ${
                        isCatExpanded ? 'rotate-180 text-[#D98A54]' : ''
                      }`}
                    ></i>
                  </div>
                </button>

                {isCatExpanded && (
                  <div className="px-2 pb-2 pt-0.5 space-y-0.5 bg-[#0A0E15]/60">
                    {toolsEntries.map(([toolKey, tool]) => {
                      const isSelected = selectedCategoryKey === catKey && selectedToolKey === toolKey;
                      return (
                        <button
                          key={`${catKey}::${toolKey}`}
                          type="button"
                          title={tool.name}
                          onClick={() => onSelectTool(catKey, toolKey)}
                          className={`group w-full text-right px-2.5 py-1.5 rounded-md text-[11px] transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#D98A54]/14 text-[#F1F5F9] border border-[#D98A54]/60 font-semibold'
                              : 'text-[#9BA8BC] hover:bg-[#141B26] hover:text-[#F1F5F9] border border-transparent'
                          }`}
                        >
                          <span dir="auto" className="truncate min-w-0 flex-1 text-right">
                            {tool.name}
                          </span>
                          <span
                            className={`text-[9.5px] font-mono tabular-nums shrink-0 transition-opacity ${
                              isSelected
                                ? 'text-[#D98A54] opacity-100'
                                : 'text-[#64748B] opacity-40 group-hover:opacity-100'
                            }`}
                          >
                            {tool.params.length}P
                          </span>
                        </button>
                      );
                    })}

                    {pinnedInCat.map((arch) => (
                      <div
                        key={`pinned-${arch.id}`}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0E131B] hover:bg-[#141B26] border border-[#212C3D] flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => onInsertArchiveItem(arch, false)}
                          title="تصميم محفوظ في هذه القائمة — انقر للإدراج في اللوح"
                          className="flex-1 min-w-0 text-right flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="fa-solid fa-bookmark text-[10px] text-[#D98A54] shrink-0"></i>
                          <span className="text-[11.5px] font-semibold text-[#F1F5F9] truncate">
                            {arch.name}
                          </span>
                        </button>
                        <span className="text-[9.5px] font-mono tabular-nums text-[#64748B] shrink-0">
                          {arch.format}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sidebarMode === 'archive' && (
        <Suspense
          fallback={<div className="p-4 text-xs text-[#9BA8BC] text-center">جارٍ تحميل الأرشيف...</div>}
        >
          <ProgramArchivePanel
            items={programArchiveItems}
            hasSelectedCanvasItem={Boolean(activeCanvasItem)}
            onOpenImportStudio={onOpenImportStudio}
            onSaveSelectedCanvasItem={onSaveSelectedCanvasItemToArchive}
            onInsertArchiveItem={onInsertArchiveItem}
            onEditArchiveItem={onEditArchiveItemInStudio}
            onTogglePinToMenu={onToggleArchivePinToMenu}
            onChangeMenuCategory={onChangeArchiveMenuCategory}
            onDeleteArchiveItem={onDeleteArchiveItem}
            onImportArchiveBackup={onImportArchiveBackup}
            onPreviewArchiveItem3D={(archiveItem) =>
              onPreviewArchiveItem3D({
                id: archiveItem.id,
                name: archiveItem.name,
                svg: archiveItem.svg,
                x: 0,
                y: 0,
                widthMm: archiveItem.widthMm || 120,
                heightMm: archiveItem.heightMm || 120,
                rotation: 0,
                scaleX: 1,
                scaleY: 1,
                thicknessMm: activePreset?.thickness || 3,
                toolKey: archiveItem.format || 'ArchiveItem',
              })
            }
          />
        </Suspense>
      )}

      {sidebarMode === 'materials' && (
        <MaterialLibraryPanel
          presets={materialPresets}
          activePresetId={activePresetId}
          onApplyPreset={onApplyMaterialPreset}
          onSavePreset={onSaveMaterialPreset}
          onDeletePreset={onDeleteMaterialPreset}
          onResetPresets={onResetMaterialPresets}
        />
      )}

      {sidebarMode === 'batch' && (
        <Suspense
          fallback={<div className="p-4 text-xs text-[#9BA8BC] text-center">جارٍ تحميل المعالج الدفعي...</div>}
        >
          <BatchProcessorPanel
            materialPresets={materialPresets}
            activePresetId={activePresetId}
            onSelectPresetId={(id) => {
              const found = materialPresets.find((p) => p.id === id);
              if (found) onApplyMaterialPreset(found);
            }}
            canvasItems={canvasItems}
            selectedItemIds={selectedItemIds}
            currentToolKey={selectedToolKey}
            currentParamValues={paramValues}
            fastPackHeuristic={Boolean(nestingConfig.fastPackHeuristic)}
            onToggleFastPackHeuristic={(enabled) =>
              setNestingConfig((prev) => ({
                ...prev,
                fastPackHeuristic: enabled,
                fastNesting: enabled,
              }))
            }
            onCommitBatchToCanvas={onCommitBatchToCanvas}
          />
        </Suspense>
      )}
    </aside>
  );
});
