import React, { useState } from 'react';

export type MaterialCategory = 'Acrylic' | 'Plywood' | 'MDF';

export interface MaterialPreset {
  id: string;
  name: string;
  category: MaterialCategory;
  thickness: number;
  kerf: number;
  power: number; // High Laser Power (%) for CUT process
  speed: number; // Speed (mm/s) for CUT process
  engravePower?: number; // Low Laser Power (%) for ENGRAVE process
  engraveSpeed?: number; // Speed (mm/s) for ENGRAVE process
  scorePower?: number; // Medium-Low Laser Power (%) for SCORE process
  scoreSpeed?: number; // Speed (mm/s) for SCORE process
  cutLayerName?: string; // User-defined DXF layer name for high-power cutting (default: 'CUT')
  engraveLayerName?: string; // User-defined DXF layer name for low-power engraving (default: 'ENGRAVE')
  scoreLayerName?: string; // User-defined DXF layer name for vector scoring (default: 'SCORE')
  guideLayerName?: string; // User-defined DXF layer name for reference guides (default: 'GUIDE')
}

export function resolvePresetLayerConfig(preset?: MaterialPreset | null) {
  return {
    cutLayerName: (preset?.cutLayerName || 'CUT').trim() || 'CUT',
    engraveLayerName: (preset?.engraveLayerName || 'ENGRAVE').trim() || 'ENGRAVE',
    scoreLayerName: (preset?.scoreLayerName || 'SCORE').trim() || 'SCORE',
    guideLayerName: (preset?.guideLayerName || 'GUIDE').trim() || 'GUIDE',
    cutPower: preset?.power ?? 75,
    cutSpeed: preset?.speed ?? 15,
    engravePower: preset?.engravePower ?? Math.max(12, Math.round((preset?.power ?? 75) * 0.3)),
    engraveSpeed: preset?.engraveSpeed ?? 180,
    scorePower: preset?.scorePower ?? Math.max(18, Math.round((preset?.power ?? 75) * 0.45)),
    scoreSpeed: preset?.scoreSpeed ?? 85,
  };
}

export const DEFAULT_MATERIAL_PRESETS: MaterialPreset[] = [
  {
    id: 'acrylic-3mm',
    name: 'أكريليك صب شفاف 3 مم',
    category: 'Acrylic',
    thickness: 3,
    kerf: 0.12,
    power: 65,
    speed: 18,
    engravePower: 18,
    engraveSpeed: 220,
    scorePower: 28,
    scoreSpeed: 95,
    cutLayerName: 'CUT',
    engraveLayerName: 'ENGRAVE',
    scoreLayerName: 'SCORE',
    guideLayerName: 'GUIDE',
  },
  {
    id: 'acrylic-5mm',
    name: 'أكريليك ملون 5 مم',
    category: 'Acrylic',
    thickness: 5,
    kerf: 0.15,
    power: 80,
    speed: 11,
    engravePower: 22,
    engraveSpeed: 200,
    scorePower: 32,
    scoreSpeed: 85,
    cutLayerName: 'CUT_HIGH',
    engraveLayerName: 'ENGRAVE_LOW',
    scoreLayerName: 'SCORE_MARK',
    guideLayerName: 'GUIDE',
  },
  {
    id: 'plywood-3mm',
    name: 'بليوود بتولا ليزر 3 مم',
    category: 'Plywood',
    thickness: 3,
    kerf: 0.15,
    power: 70,
    speed: 20,
    engravePower: 20,
    engraveSpeed: 200,
    scorePower: 30,
    scoreSpeed: 100,
    cutLayerName: 'CUT',
    engraveLayerName: 'ENGRAVE',
    scoreLayerName: 'SCORE',
    guideLayerName: 'GUIDE',
  },
  {
    id: 'plywood-6mm',
    name: 'بليوود صناعي 6 مم',
    category: 'Plywood',
    thickness: 6,
    kerf: 0.2,
    power: 90,
    speed: 9,
    engravePower: 25,
    engraveSpeed: 180,
    scorePower: 38,
    scoreSpeed: 80,
    cutLayerName: 'CUT_PLY6',
    engraveLayerName: 'ENGRAVE_PLY6',
    scoreLayerName: 'SCORE_PLY6',
    guideLayerName: 'GUIDE',
  },
  {
    id: 'mdf-3mm',
    name: 'خشب MDF عالي الكثافة 3 مم',
    category: 'MDF',
    thickness: 3,
    kerf: 0.16,
    power: 75,
    speed: 16,
    engravePower: 22,
    engraveSpeed: 190,
    scorePower: 34,
    scoreSpeed: 90,
    cutLayerName: 'CUT',
    engraveLayerName: 'ENGRAVE',
    scoreLayerName: 'SCORE',
    guideLayerName: 'GUIDE',
  },
  {
    id: 'mdf-4mm',
    name: 'خشب MDF ممتاز 4 مم',
    category: 'MDF',
    thickness: 4,
    kerf: 0.18,
    power: 85,
    speed: 12,
    engravePower: 25,
    engraveSpeed: 175,
    scorePower: 36,
    scoreSpeed: 85,
    cutLayerName: 'CUT_MDF4',
    engraveLayerName: 'ENGRAVE_MDF4',
    scoreLayerName: 'SCORE_MDF4',
    guideLayerName: 'GUIDE',
  },
];

interface MaterialLibraryPanelProps {
  presets: MaterialPreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: MaterialPreset) => void;
  onSavePreset: (preset: Omit<MaterialPreset, 'id'>, existingId?: string) => void;
  onDeletePreset: (id: string) => void;
  onResetPresets: () => void;
}

export const MaterialLibraryPanel: React.FC<MaterialLibraryPanelProps> = ({
  presets,
  activePresetId,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onResetPresets,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | MaterialCategory>('ALL');
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState<string>('');
  const [category, setCategory] = useState<MaterialCategory>('Acrylic');
  const [thickness, setThickness] = useState<number>(3);
  const [kerf, setKerf] = useState<number>(0.15);
  const [power, setPower] = useState<number>(75);
  const [speed, setSpeed] = useState<number>(15);
  const [engravePower, setEngravePower] = useState<number>(20);
  const [engraveSpeed, setEngraveSpeed] = useState<number>(200);
  const [scorePower, setScorePower] = useState<number>(32);
  const [scoreSpeed, setScoreSpeed] = useState<number>(90);
  const [cutLayerName, setCutLayerName] = useState<string>('CUT');
  const [engraveLayerName, setEngraveLayerName] = useState<string>('ENGRAVE');
  const [scoreLayerName, setScoreLayerName] = useState<string>('SCORE');
  const [guideLayerName, setGuideLayerName] = useState<string>('GUIDE');

  const filteredPresets =
    selectedCategory === 'ALL'
      ? presets
      : presets.filter((p) => p.category === selectedCategory);

  const startNewForm = () => {
    setEditingId(null);
    setName('');
    setCategory(selectedCategory === 'ALL' ? 'Acrylic' : selectedCategory);
    setThickness(3);
    setKerf(0.15);
    setPower(75);
    setSpeed(15);
    setEngravePower(20);
    setEngraveSpeed(200);
    setScorePower(32);
    setScoreSpeed(90);
    setCutLayerName('CUT');
    setEngraveLayerName('ENGRAVE');
    setScoreLayerName('SCORE');
    setGuideLayerName('GUIDE');
    setIsAdding(true);
  };

  const startEditForm = (preset: MaterialPreset, e: React.MouseEvent) => {
    e.stopPropagation();
    const resolved = resolvePresetLayerConfig(preset);
    setEditingId(preset.id);
    setName(preset.name);
    setCategory(preset.category);
    setThickness(preset.thickness);
    setKerf(preset.kerf);
    setPower(preset.power);
    setSpeed(preset.speed);
    setEngravePower(resolved.engravePower);
    setEngraveSpeed(resolved.engraveSpeed);
    setScorePower(resolved.scorePower);
    setScoreSpeed(resolved.scoreSpeed);
    setCutLayerName(resolved.cutLayerName);
    setEngraveLayerName(resolved.engraveLayerName);
    setScoreLayerName(resolved.scoreLayerName);
    setGuideLayerName(resolved.guideLayerName);
    setIsAdding(true);
  };

  const applySmartLayerNaming = () => {
    const tag = category.toUpperCase().slice(0, 3) + Math.round(thickness);
    setCutLayerName(`CUT_${tag}_P${Math.round(power)}`);
    setEngraveLayerName(`ENGRAVE_${tag}_P${Math.round(engravePower)}`);
    setScoreLayerName(`SCORE_${tag}_P${Math.round(scorePower)}`);
    setGuideLayerName('GUIDE');
  };

  const resetStandardLayerNaming = () => {
    setCutLayerName('CUT');
    setEngraveLayerName('ENGRAVE');
    setScoreLayerName('SCORE');
    setGuideLayerName('GUIDE');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSavePreset(
      {
        name: name.trim(),
        category,
        thickness: Number(thickness),
        kerf: Number(kerf),
        power: Number(power),
        speed: Number(speed),
        engravePower: Number(engravePower),
        engraveSpeed: Number(engraveSpeed),
        scorePower: Number(scorePower),
        scoreSpeed: Number(scoreSpeed),
        cutLayerName: cutLayerName.trim() || 'CUT',
        engraveLayerName: engraveLayerName.trim() || 'ENGRAVE',
        scoreLayerName: scoreLayerName.trim() || 'SCORE',
        guideLayerName: guideLayerName.trim() || 'GUIDE',
      },
      editingId || undefined
    );
    setIsAdding(false);
    setEditingId(null);
  };

  const getCategoryTextColor = (cat: MaterialCategory) => {
    switch (cat) {
      case 'Acrylic':
        return 'text-[#38BDF8]';
      case 'Plywood':
        return 'text-[#D98A54]';
      case 'MDF':
        return 'text-emerald-400';
    }
  };

  const getCategoryLabel = (cat: MaterialCategory) => {
    switch (cat) {
      case 'Acrylic':
        return 'أكريليك · Acrylic';
      case 'Plywood':
        return 'بليوود · Plywood';
      case 'MDF':
        return 'إم دي إف · MDF';
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden select-none bg-[#0E131B]">
      {/* Category Filter Strip */}
      <div className="px-2.5 py-2 border-b border-[#212C3D] bg-[#0A0E15] flex items-center gap-1">
        {(['ALL', 'Acrylic', 'Plywood', 'MDF'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`flex-1 py-1.5 px-2 rounded text-[10.5px] font-semibold transition-colors cursor-pointer ${
              selectedCategory === cat
                ? 'bg-[#D98A54] text-[#070A0F] font-bold'
                : 'bg-[#141B26] text-[#94A3B8] hover:text-[#E2E8F0] border border-[#212C3D]'
            }`}
          >
            {cat === 'ALL' ? 'الكل' : cat}
          </button>
        ))}
      </div>

      {/* Add / Edit Material Preset Form */}
      {isAdding ? (
        <form onSubmit={handleSubmit} className="p-3 bg-[#0A0E15] border-b border-[#212C3D] space-y-2.5 overflow-y-auto max-h-[430px]">
          <div className="flex items-center justify-between pb-1.5 border-b border-[#212C3D]/70">
            <span className="text-[11px] font-bold text-[#D98A54]">
              {editingId ? 'تعديل معايرة الخامة وطبقات DXF' : 'إضافة خامة ليزر وطبقات DXF'}
            </span>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setEditingId(null);
              }}
              className="text-[11px] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
            >
              إلغاء
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-[10.5px] text-[#94A3B8] block">اسم الخامة</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: أكريليك ذهبي مرايا 3 مم"
              className="w-full bg-[#141B26] border border-[#212C3D] rounded px-2.5 py-1.5 text-xs text-[#E2E8F0] placeholder-[#64748B] focus:outline-none focus:border-[#D98A54]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-[10.5px] text-[#94A3B8] block">النوع</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MaterialCategory)}
                className="w-full bg-[#141B26] border border-[#212C3D] rounded px-2 py-1.5 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#D98A54]"
              >
                <option value="Acrylic">Acrylic</option>
                <option value="Plywood">Plywood</option>
                <option value="MDF">MDF</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] text-[#94A3B8] block">السماكة (mm)</label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                max="25"
                value={thickness}
                onChange={(e) => setThickness(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#141B26] border border-[#212C3D] rounded px-2 py-1.5 text-xs font-mono tabular-nums text-[#D98A54] focus:outline-none focus:border-[#D98A54]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] text-[#94A3B8] block">Kerf (mm)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={kerf}
                onChange={(e) => setKerf(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#141B26] border border-[#212C3D] rounded px-2 py-1.5 text-xs font-mono tabular-nums text-[#38BDF8] focus:outline-none focus:border-[#D98A54]"
              />
            </div>
          </div>

          {/* High Power CUT vs Low Power ENGRAVE Settings */}
          <div className="p-2.5 rounded-md bg-[#0E131B] border border-[#212C3D] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#E2E8F0]">
                عمليات الليزر وطبقات DXF
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={applySmartLayerNaming}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#141B26] text-[#38BDF8] border border-[#212C3D] hover:border-[#38BDF8]/50 cursor-pointer"
                  title="تسمية الطبقات تلقائياً باسم الخامة ونسبة القوة"
                >
                  تسمية ذكية
                </button>
                <button
                  type="button"
                  onClick={resetStandardLayerNaming}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#141B26] text-[#94A3B8] border border-[#212C3D] hover:text-[#E2E8F0] cursor-pointer"
                  title="استعادة الأسماء القياسية CUT / ENGRAVE / SCORE"
                >
                  قياسي
                </button>
              </div>
            </div>

            {/* Process 1: CUT (Laser Power High) */}
            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-6">
                <label className="text-[9.5px] text-rose-400 font-semibold block mb-0.5">
                  طبقة القص (CUT)
                </label>
                <input
                  type="text"
                  value={cutLayerName}
                  onChange={(e) => setCutLayerName(e.target.value)}
                  placeholder="CUT"
                  dir="ltr"
                  className="w-full bg-[#141B26] border border-[#212C3D] focus:border-rose-400 rounded px-2 py-1 text-[11px] font-mono text-rose-300 focus:outline-none"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[9px] text-[#64748B] block mb-0.5">القوة %</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={power}
                  onChange={(e) => setPower(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#141B26] border border-[#212C3D] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-rose-400 focus:outline-none focus:border-[#D98A54]"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[9px] text-[#64748B] block mb-0.5">السرعة</label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={speed}
                  onChange={(e) => setSpeed(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#141B26] border border-[#212C3D] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-[#38BDF8] focus:outline-none focus:border-[#D98A54]"
                />
              </div>
            </div>

            {/* Process 2: ENGRAVE (Laser Power Low) */}
            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-6">
                <label className="text-[9.5px] text-[#D98A54] font-semibold block mb-0.5">
                  طبقة الحفر (ENGRAVE)
                </label>
                <input
                  type="text"
                  value={engraveLayerName}
                  onChange={(e) => setEngraveLayerName(e.target.value)}
                  placeholder="ENGRAVE"
                  dir="ltr"
                  className="w-full bg-[#141B26] border border-[#212C3D] focus:border-[#D98A54] rounded px-2 py-1 text-[11px] font-mono text-[#D98A54] focus:outline-none"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[9px] text-[#64748B] block mb-0.5">القوة %</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={engravePower}
                  onChange={(e) => setEngravePower(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#141B26] border border-[#212C3D] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-[#D98A54] focus:outline-none focus:border-[#D98A54]"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[9px] text-[#64748B] block mb-0.5">السرعة</label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={engraveSpeed}
                  onChange={(e) => setEngraveSpeed(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#141B26] border border-[#212C3D] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-[#38BDF8] focus:outline-none focus:border-[#D98A54]"
                />
              </div>
            </div>

            {/* Process 3: SCORE (Laser Power Medium-Low) & GUIDE */}
            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-5">
                <label className="text-[9.5px] text-[#38BDF8] font-semibold block mb-0.5">
                  طبقة الترقيم (SCORE)
                </label>
                <input
                  type="text"
                  value={scoreLayerName}
                  onChange={(e) => setScoreLayerName(e.target.value)}
                  placeholder="SCORE"
                  dir="ltr"
                  className="w-full bg-[#141B26] border border-[#212C3D] focus:border-[#38BDF8] rounded px-2 py-1 text-[11px] font-mono text-[#38BDF8] focus:outline-none"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[9px] text-[#64748B] block mb-0.5">القوة %</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={scorePower}
                  onChange={(e) => setScorePower(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#141B26] border border-[#212C3D] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-[#38BDF8] focus:outline-none focus:border-[#D98A54]"
                />
              </div>
              <div className="col-span-4">
                <label className="text-[9.5px] text-emerald-400 font-semibold block mb-0.5">
                  الإرشاد (GUIDE)
                </label>
                <input
                  type="text"
                  value={guideLayerName}
                  onChange={(e) => setGuideLayerName(e.target.value)}
                  placeholder="GUIDE"
                  dir="ltr"
                  className="w-full bg-[#141B26] border border-[#212C3D] focus:border-emerald-400 rounded px-2 py-1 text-[11px] font-mono text-emerald-300 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[#D98A54] hover:bg-[#E39A67] text-[#070A0F] font-bold text-xs rounded-md transition-colors cursor-pointer"
          >
            {editingId ? 'حفظ المعايرة وتطبيق الخامة' : 'حفظ الخامة في المكتبة'}
          </button>
        </form>
      ) : (
        <div className="px-2.5 py-2 border-b border-[#212C3D] flex items-center justify-between gap-1.5 bg-[#0A0E15]">
          <button
            type="button"
            onClick={startNewForm}
            className="flex-1 py-1.5 px-3 bg-[#141B26] hover:bg-[#1B2433] border border-[#212C3D] hover:border-[#D98A54]/60 text-[#E2E8F0] text-[11px] font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-plus text-[#D98A54] text-[10px]"></i>
            <span>إضافة خامة جديدة</span>
          </button>
          <button
            type="button"
            onClick={onResetPresets}
            title="استعادة الخامات القياسية"
            className="py-1.5 px-2.5 bg-[#141B26] hover:bg-[#1B2433] text-[#94A3B8] hover:text-[#E2E8F0] text-xs rounded-md border border-[#212C3D] cursor-pointer transition-colors"
          >
            <i className="fa-solid fa-rotate text-[11px]"></i>
          </button>
        </div>
      )}

      {/* Material Presets List — Hairline Separated Engineering Spec Sheet */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#212C3D]">
        {filteredPresets.map((preset) => {
          const isActive = preset.id === activePresetId;
          const layers = resolvePresetLayerConfig(preset);
          return (
            <div
              key={preset.id}
              onClick={() => onApplyPreset(preset)}
              className={`px-3 py-2.5 transition-colors cursor-pointer border-r-2 ${
                isActive
                  ? 'bg-[#D98A54]/10 border-r-[#D98A54]'
                  : 'bg-transparent border-r-transparent hover:bg-[#141B26]/70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isActive && <i className="fa-solid fa-check text-[#D98A54] text-[10px] shrink-0"></i>}
                    <h3 className={`text-[12px] font-semibold truncate ${isActive ? 'text-[#E2E8F0]' : 'text-[#CBD5E1]'}`}>
                      {preset.name}
                    </h3>
                  </div>
                  <div className={`mt-0.5 text-[10px] font-mono ${getCategoryTextColor(preset.category)}`}>
                    {getCategoryLabel(preset.category)}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => startEditForm(preset, e)}
                    className="p-1 text-[#64748B] hover:text-[#E2E8F0] text-[11px] cursor-pointer transition-colors"
                    title="تعديل الخامة وأسماء طبقات DXF"
                  >
                    <i className="fa-solid fa-pen-to-square"></i>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePreset(preset.id);
                    }}
                    className="p-1 text-[#64748B] hover:text-rose-400 text-[11px] cursor-pointer transition-colors"
                    title="حذف الخامة"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              </div>

              {/* Technical Parameters Grid — Tabular Hairline Strip */}
              <div className="grid grid-cols-4 mt-2 pt-2 border-t border-[#212C3D]/70 divide-x divide-x-reverse divide-[#212C3D]/70 text-center font-mono tabular-nums">
                <div className="px-1">
                  <span className="block text-[9px] text-[#64748B] font-sans">السماكة</span>
                  <span className="text-[11px] font-semibold text-[#D98A54]">{preset.thickness}mm</span>
                </div>
                <div className="px-1">
                  <span className="block text-[9px] text-[#64748B] font-sans">Kerf</span>
                  <span className="text-[11px] font-semibold text-[#38BDF8]">{preset.kerf}mm</span>
                </div>
                <div className="px-1">
                  <span className="block text-[9px] text-[#64748B] font-sans">قص</span>
                  <span className="text-[11px] font-semibold text-rose-400">{layers.cutPower}%</span>
                </div>
                <div className="px-1">
                  <span className="block text-[9px] text-[#64748B] font-sans">حفر</span>
                  <span className="text-[11px] font-semibold text-[#E2E8F0]">{layers.engravePower}%</span>
                </div>
              </div>

              {/* DXF Process Layer Summary — Unboxed Monospace Line */}
              <div className="mt-1.5 pt-1.5 border-t border-[#212C3D]/50 flex items-center justify-between gap-2 font-mono tabular-nums text-[9.5px] text-[#64748B]" dir="ltr">
                <span className="text-rose-400/90 truncate">CUT:{layers.cutLayerName}</span>
                <span className="text-[#D98A54]/90 truncate">ENG:{layers.engraveLayerName}</span>
                <span className="text-[#38BDF8]/90 truncate">SCR:{layers.scoreLayerName}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
