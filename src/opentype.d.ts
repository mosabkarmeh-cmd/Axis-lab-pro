declare module 'opentype.js' {
  namespace opentype {
    export interface PathCommand {
      type: 'M' | 'L' | 'C' | 'Q' | 'Z';
      x?: number;
      y?: number;
      x1?: number;
      y1?: number;
      x2?: number;
      y2?: number;
    }

    export class Path {
      commands: PathCommand[];
      fill: string | null;
      stroke: string | null;
      strokeWidth: number;
      toPathData(decimalPlaces?: number): string;
      toSVG(decimalPlaces?: number): string;
      getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
    }

    export class Font {
      names: Record<string, any>;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      getPath(
        text: string,
        x?: number,
        y?: number,
        fontSize?: number,
        options?: Record<string, any>
      ): Path;
      getAdvanceWidth(
        text: string,
        fontSize?: number,
        options?: Record<string, any>
      ): number;
    }

    export function parse(buffer: ArrayBuffer): Font;
    export function load(
      url: string,
      callback: (err: any, font?: Font) => void
    ): void;
    export function loadSync(url: string): Font;
  }

  export = opentype;
}
