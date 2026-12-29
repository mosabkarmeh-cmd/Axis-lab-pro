import React from 'react';

export const BatchProcessorPanel = React.lazy(() =>
  import('../components/BatchProcessorPanel').then((m) => ({ default: m.BatchProcessorPanel }))
);
export const ImageProcessingLabModal = React.lazy(() =>
  import('../components/ImageProcessingLabModal').then((m) => ({ default: m.ImageProcessingLabModal }))
);
export const BoxIsometric3DModal = React.lazy(() =>
  import('../components/BoxIsometric3DModal').then((m) => ({ default: m.BoxIsometric3DModal }))
);
export const BoxAssemblyGuideModal = React.lazy(() =>
  import('../components/BoxAssemblyGuideModal').then((m) => ({ default: m.BoxAssemblyGuideModal }))
);
export const UniversalImportStudioModal = React.lazy(() =>
  import('../components/UniversalImportStudioModal').then((m) => ({ default: m.UniversalImportStudioModal }))
);
export const ProgramArchivePanel = React.lazy(() =>
  import('../components/ProgramArchivePanel').then((m) => ({ default: m.ProgramArchivePanel }))
);
export const ProductionQuoteModal = React.lazy(() =>
  import('../components/ProductionQuoteModal').then((m) => ({ default: m.ProductionQuoteModal }))
);
export const ShortcutsModal = React.lazy(() =>
  import('../components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
export const ProjectsAndTemplatesModal = React.lazy(() =>
  import('../components/ProjectsAndTemplatesModal').then((m) => ({
    default: m.ProjectsAndTemplatesModal,
  }))
);
export const FullBackupModal = React.lazy(() =>
  import('../components/FullBackupModal').then((m) => ({ default: m.FullBackupModal }))
);
export const AutoNestProgressBar = React.lazy(() =>
  import('../components/AutoNestProgressBar').then((m) => ({ default: m.AutoNestProgressBar }))
);
export const ToolpathVisualizerHud = React.lazy(() =>
  import('../components/ToolpathVisualizerOverlay').then((m) => ({
    default: m.ToolpathVisualizerHud,
  }))
);
export const ToolpathLaserSimulationCanvasOverlay = React.lazy(() =>
  import('../components/ToolpathVisualizerOverlay').then((m) => ({
    default: m.ToolpathLaserSimulationCanvasOverlay,
  }))
);
export const GeometryCognitionCanvasOverlay = React.lazy(() =>
  import('../components/GeometryCognitionOverlay').then((m) => ({
    default: m.GeometryCognitionCanvasOverlay,
  }))
);
export const GeometryCognitionHudPanel = React.lazy(() =>
  import('../components/GeometryCognitionOverlay').then((m) => ({
    default: m.GeometryCognitionHudPanel,
  }))
);
export const CommandPaletteModal = React.lazy(() =>
  import('../components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
