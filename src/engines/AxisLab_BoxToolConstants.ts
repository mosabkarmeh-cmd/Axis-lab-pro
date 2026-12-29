export interface WorkspaceSheetItem3D {
  id: string;
  name: string;
  svg: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  thicknessMm: number;
  toolKey?: string;
}

export const ASSEMBLED_BOX_TOOL_KEYS = new Set<string>([
  'FingerJointBox',
  'PartitionGridBox',
  'UnfoldedLabeledBox',
  'BoxDividers',
  'ElectronicsVentEnclosure',
  'SlidingLidDrawerBox',
  'CantileverToolTray',
  'RemovableRimLidCover',
  'HingedLivingHingeBox',
  'MultiDrawerCabinet',
  'PolygonalGiftBox',
  'SlantedDisplayBin',
  'TissueDispenserBox',
  'BottleGiftBox',
  'DeskPenCaddyBox',
  'BookKeepsakeBox',
  'PyramidGiftBox',
  'SnapFitRelayEnclosure',
  'TwoPartJewelryVaultBox',
  'AngledInstrumentConsole',
  'CableOrganizerDockBox',
]);

export function isSpecializedAssembledBoxTool(toolKey?: string): boolean {
  return Boolean(toolKey && ASSEMBLED_BOX_TOOL_KEYS.has(toolKey));
}
