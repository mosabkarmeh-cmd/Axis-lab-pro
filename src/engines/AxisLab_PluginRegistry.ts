export interface ToolPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly category: string;
  readonly run: (params: Record<string, any>) => any;
}

export interface ExporterPlugin {
  readonly id: string;
  readonly label: string;
  readonly extension: string;
  readonly mimeType: string;
  readonly exportPayload: (scene: any, options?: Record<string, any>) => string | Uint8Array;
}

export interface MaterialPlugin {
  readonly id: string;
  readonly name: string;
  readonly thicknessMm: number;
  readonly kerfMm: number;
  readonly sheetWidthMm?: number;
  readonly sheetHeightMm?: number;
  readonly costPerSheet?: number;
}

export class AxisLabPluginRegistry {
  private readonly tools = new Map<string, ToolPlugin>();
  private readonly exporters = new Map<string, ExporterPlugin>();
  private readonly materials = new Map<string, MaterialPlugin>();

  registerTool(plugin: ToolPlugin): () => void {
    this.tools.set(plugin.id, plugin);
    return () => {
      if (this.tools.get(plugin.id) === plugin) this.tools.delete(plugin.id);
    };
  }

  registerExporter(plugin: ExporterPlugin): () => void {
    this.exporters.set(plugin.id, plugin);
    return () => {
      if (this.exporters.get(plugin.id) === plugin) this.exporters.delete(plugin.id);
    };
  }

  registerMaterial(plugin: MaterialPlugin): () => void {
    this.materials.set(plugin.id, plugin);
    return () => {
      if (this.materials.get(plugin.id) === plugin) this.materials.delete(plugin.id);
    };
  }

  getTool(id: string): ToolPlugin | undefined {
    return this.tools.get(id);
  }

  getExporter(id: string): ExporterPlugin | undefined {
    return this.exporters.get(id);
  }

  getMaterial(id: string): MaterialPlugin | undefined {
    return this.materials.get(id);
  }

  listTools(): ToolPlugin[] {
    return Array.from(this.tools.values());
  }

  listExporters(): ExporterPlugin[] {
    return Array.from(this.exporters.values());
  }

  listMaterials(): MaterialPlugin[] {
    return Array.from(this.materials.values());
  }

  clear(): void {
    this.tools.clear();
    this.exporters.clear();
    this.materials.clear();
  }
}

export const defaultPluginRegistry = new AxisLabPluginRegistry();
