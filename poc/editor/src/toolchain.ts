import type { VirtualFileSystem } from './vfs';

/** Where the terminal and the compilation will be connected. The editor knows
 * only this contract: neither the educational engine nor the virtual machine. */
export interface Toolchain {
  readonly name: string;
  /** Extensions that it accepts, without the dot. */
  readonly sources: readonly string[];
  build(request: BuildRequest): Promise<BuildResult>;
}

export interface BuildRequest {
  /** Read only for the tool: it returns its products instead of writing them. */
  readonly files: Pick<VirtualFileSystem, 'read' | 'list'>;
  readonly entry: string;
  readonly signal: AbortSignal;
  /** Text for the terminal, as it is produced. */
  output(text: string): void;
}

export interface Diagnostic {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export type BuildResult =
  | { readonly ok: true; readonly artifact: { readonly target: 'rv32i' | 'x86'; readonly bytes: Uint8Array }; readonly diagnostics: readonly Diagnostic[] }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] };
