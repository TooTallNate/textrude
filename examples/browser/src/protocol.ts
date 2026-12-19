import type { CookieStampOptions, Flush, LogEvent, Role, StampPartName, TextrudeOptions } from 'textrude';

/** Options passed straight through to `textrude()`. Fonts are sent separately, by key. */
export type RenderOptions = Omit<TextrudeOptions, 'font' | 'fallbackFonts' | 'onLog'>;

export type ExportFormat = '3mf' | 'svg' | 'png';

export interface ExportOptions {
  printer?: string;
  flip?: boolean;
  flush?: Flush;
}

/** One text on the plate. */
export interface TextRequest {
  text: string;
  /** Font key (see the "font" request). */
  font: string;
  fallbackFonts: string[];
  options: RenderOptions;
}

export interface RenderRequest {
  texts: TextRequest[];
  /** Space between texts (mm). */
  gap: number;
  /** Start a new row of texts past this width (mm), e.g. the bed width. */
  maxWidth?: number;
  /** Mirror the meshes, as they're printed face-down. */
  flip: boolean;
  /** The side that stays flat (default: the side on the bed). */
  flush?: Flush;
}

/** A cookie stamp (and cutter) from an SVG. */
export interface StampRequest {
  svg: string;
  /** Shown as the model's name. */
  name: string;
  options: Omit<CookieStampOptions, 'onLog'>;
  /** Show a stamp that prints face-down turned face up. */
  faceUp: boolean;
}

export type StampExportFormat = '3mf' | 'stl';

export interface StampExportOptions {
  printer?: string;
  /** One part (STL is always one part). */
  part?: StampPartName;
}

export type WorkerRequest =
  /** Make font data available under `key` (fonts with URL keys are fetched on demand). */
  | { type: 'font'; key: string; data: Uint8Array }
  | { type: 'font-preview'; id: number; key: string; text: string; emoji?: string }
  | ({ type: 'render'; id: number } & RenderRequest)
  | { type: 'export'; id: number; format: ExportFormat; options: ExportOptions }
  | ({ type: 'stamp'; id: number } & StampRequest)
  | { type: 'stamp-export'; id: number; format: StampExportFormat; options: StampExportOptions };

export interface ModelPart {
  id: string;
  color: string;
  filament: number;
  height: number;
  roles: Role[];
  /** x, y, z per vertex (mm), Z up. */
  positions: Float32Array;
  indices: Uint32Array;
}

export interface Model {
  /** The render request this model came from. */
  id: number;
  /** The rendered texts (escape sequences removed). */
  texts: string[];
  /** Every text's parts, in their places on the plate. */
  parts: ModelPart[];
  width: number;
  depth: number;
  height: number;
  /** Render time (ms). */
  time: number;
}

export type WorkerResponse =
  | { type: 'font-preview'; id: number; svg: string | null }
  | { type: 'rendered'; id: number; model: Model; logs: LogEvent[] }
  | { type: 'error'; id: number; message: string; logs: LogEvent[] }
  | { type: 'exported'; id: number; data: Uint8Array | string; logs: LogEvent[] }
  | { type: 'export-error'; id: number; message: string };
