import React, { useEffect, useState } from 'react';
import {
  SavedProjectRecord,
  SheetTemplateRecord,
  deleteCustomSheetTemplate,
  deleteSavedProject,
  duplicateSavedProject,
  getActiveProjectId,
  loadSavedProjects,
  loadSheetTemplates,
  renameSavedProject,
  saveCustomSheetTemplate,
  upsertSavedProject,
} from '../engines/AxisLab_ProjectsStore';

interface ProjectsAndTemplatesModalProps {
  open: boolean;
  onClose: () => void;
  currentSheetConfig: {
    sheetWidth: number;
    sheetHeight: number;
    sheetMargin: number;
    partSpacing: number;
  };
  getCurrentWorkspacePayload: () => Record<string, unknown>;
  onLoadProject: (project: SavedProjectRecord) => void;
  onCreateBlankProject: () => void;
  onApplySheetTemplate: (tpl: SheetTemplateRecord) => void;
  onNotify: (msg: string, variant?: 'info' | 'error') => void;
}

export const ProjectsAndTemplatesModal: React.FC<ProjectsAndTemplatesModalProps> = ({
  open,
  onClose,
  currentSheetConfig,
  getCurrentWorkspacePayload,
  onLoadProject,
  onCreateBlankProject,
  onApplySheetTemplate,
  onNotify,
}) => {
  const [tab, setTab] = useState<'projects' | 'templates'>('projects');
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [templates, setTemplates] = useState<SheetTemplateRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [newTemplateName, setNewTemplateName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');

  useEffect(() => {
    if (!open) return;
    setProjects(loadSavedProjects());
    setTemplates(loadSheetTemplates());
    setActiveId(getActiveProjectId());
  }, [open]);

  if (!open) return null;

  const handleSaveCurrentProject = (asNew = false) => {
    const payload = getCurrentWorkspacePayload();
    const existingActive = !asNew ? projects.find((p) => p.id === activeId) : undefined;
    const name =
      newProjectName.trim() ||
      existingActive?.name ||
      `مشروع ${new Date().toLocaleDateString('ar')}`;
    const { projects: next, saved } = upsertSavedProject({
      id: asNew ? undefined : existingActive?.id,
      name,
      sheetWidthMm: currentSheetConfig.sheetWidth,
      sheetHeightMm: currentSheetConfig.sheetHeight,
      workspacePayload: payload,
    });
    setProjects(next);
    setActiveId(saved.id);
    setNewProjectName('');
    onNotify(`تم حفظ المشروع "${saved.name}" (${saved.itemCount} قطعة).`, 'info');
  };

  const handleSaveTemplate = () => {
    const name =
      newTemplateName.trim() ||
      `لوح ${currentSheetConfig.sheetWidth}×${currentSheetConfig.sheetHeight} مم`;
    const next = saveCustomSheetTemplate({
      name,
      sheetWidth: currentSheetConfig.sheetWidth,
      sheetHeight: currentSheetConfig.sheetHeight,
      sheetMargin: currentSheetConfig.sheetMargin,
      partSpacing: currentSheetConfig.partSpacing,
    });
    setTemplates(next);
    setNewTemplateName('');
    onNotify(`تم حفظ قالب اللوح "${name}".`, 'info');
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[115] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="المشاريع وقوالب الألواح"
    >
      <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-xl bg-[#0E131B] border border-[#212C3D] shadow-2xl overflow-hidden text-right">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#212C3D] bg-[#0A0E15]">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-folder-open text-[#D98A54] text-sm" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#F1F5F9]">المشاريع وقوالب الألواح</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-7 h-7 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#212C3D] text-[#8B9BB2] hover:text-[#F1F5F9] flex items-center justify-center text-xs cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="flex border-b border-[#212C3D] bg-[#0B1018] px-4 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('projects')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'projects'
                ? 'border-[#D98A54] text-[#F3A87A]'
                : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
            }`}
          >
            المشاريع المحفوظة ({projects.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'templates'
                ? 'border-[#D98A54] text-[#F3A87A]'
                : 'border-transparent text-[#8B9BB2] hover:text-[#F1F5F9]'
            }`}
          >
            قوالب الألواح ({templates.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'projects' ? (
            <>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="اسم المشروع الجديد (مثال: طلبية علب رمضان)"
                  className="flex-1 min-w-[180px] rounded-lg bg-[#0A0E15] border border-[#2B374B] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#D98A54]"
                />
                <button
                  type="button"
                  onClick={() => handleSaveCurrentProject(true)}
                  className="px-3 py-2 rounded-lg bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  حفظ كمشروع
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCreateBlankProject();
                    setActiveId(null);
                    onClose();
                  }}
                  className="px-3 py-2 rounded-lg bg-[#141B26] hover:bg-[#1B2433] border border-[#2B374B] text-[#E2E8F0] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  لوح فارغ
                </button>
              </div>

              {projects.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2B374B] bg-[#0A0E15]/60 p-6 text-center text-xs text-[#8B9BB2]">
                  لا توجد مشاريع محفوظة بعد. احفظ لوحك الحالي لتبديل العمل بسهولة بين طلبيات الورشة.
                </div>
              ) : (
                <div className="space-y-2">
                  {projects.map((proj) => {
                    const isActive = proj.id === activeId;
                    return (
                      <div
                        key={proj.id}
                        className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          isActive
                            ? 'bg-[#D98A54]/10 border-[#D98A54]/60'
                            : 'bg-[#0A0E15] border-[#212C3D] hover:border-[#324158]'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          {renamingId === proj.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={renamingValue}
                                onChange={(e) => setRenamingValue(e.target.value)}
                                className="flex-1 rounded bg-[#141B26] border border-[#D98A54] px-2 py-0.5 text-xs text-[#F1F5F9]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setProjects(renameSavedProject(proj.id, renamingValue));
                                  setRenamingId(null);
                                }}
                                className="px-2 py-0.5 rounded bg-[#D98A54] text-[#070A0F] text-[10px] font-bold cursor-pointer"
                              >
                                حفظ
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#F1F5F9] truncate">{proj.name}</span>
                              {isActive && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#D98A54]/20 text-[#F3A87A] shrink-0">
                                  نشط
                                </span>
                              )}
                            </div>
                          )}
                          <div className="text-[10px] font-mono text-[#8B9BB2]">
                            {proj.itemCount} قطعة • {proj.sheetWidthMm}×{proj.sheetHeightMm}mm •{' '}
                            {new Date(proj.updatedAt).toLocaleDateString('ar')}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadProject(proj);
                              setActiveId(proj.id);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-[#1B2433] hover:bg-[#D98A54] hover:text-[#070A0F] text-[11px] font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
                          >
                            فتح
                          </button>
                          <button
                            type="button"
                            title="إعادة تسمية"
                            onClick={() => {
                              setRenamingId(proj.id);
                              setRenamingValue(proj.name);
                            }}
                            className="w-7 h-7 rounded bg-[#141B26] hover:bg-[#1E293B] border border-[#212C3D] text-[#9BA8BC] text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-pen" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="تكرار"
                            onClick={() => setProjects(duplicateSavedProject(proj.id))}
                            className="w-7 h-7 rounded bg-[#141B26] hover:bg-[#1E293B] border border-[#212C3D] text-[#9BA8BC] text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-copy" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="حذف"
                            onClick={() => setProjects(deleteSavedProject(proj.id))}
                            className="w-7 h-7 rounded bg-[#141B26] hover:bg-[#FF4D57]/20 border border-[#212C3D] text-[#FF8A91] text-[10px] cursor-pointer"
                          >
                            <i className="fa-solid fa-trash" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder={`حفظ المقاس الحالي (${currentSheetConfig.sheetWidth}×${currentSheetConfig.sheetHeight} مم)`}
                  className="flex-1 min-w-[200px] rounded-lg bg-[#0A0E15] border border-[#2B374B] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#D98A54]"
                />
                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  className="px-3 py-2 rounded-lg bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  حفظ كقالب لوح
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-lg bg-[#0A0E15] border border-[#212C3D] hover:border-[#D98A54]/60 p-3 flex flex-col justify-between gap-2.5 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F1F5F9]">{tpl.name}</span>
                        {!tpl.builtIn && (
                          <button
                            type="button"
                            title="حذف القالب"
                            onClick={() => setTemplates(deleteCustomSheetTemplate(tpl.id))}
                            className="text-[10px] text-[#FF8A91] hover:text-[#FF4D57] cursor-pointer"
                          >
                            <i className="fa-solid fa-trash" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[#8B9BB2]">
                        هامش: {tpl.sheetMargin}mm • تباعد: {tpl.partSpacing}mm
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onApplySheetTemplate(tpl);
                        onNotify(`تم تطبيق قالب اللوح "${tpl.name}".`, 'info');
                        onClose();
                      }}
                      className="w-full py-1.5 rounded bg-[#162030] hover:bg-[#D98A54] hover:text-[#070A0F] border border-[#2B374B] text-[11px] font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
                    >
                      تطبيق على اللوح
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
