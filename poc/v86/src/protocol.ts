export type Command =
  | { type: 'boot'; ramMiB: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'send'; text: string }
  | { type: 'save'; id: number }
  | { type: 'restore'; id: number; state: ArrayBuffer };

export type Report =
  | { type: 'serial'; text: string }
  | { type: 'status'; running: boolean; instructions: number }
  | { type: 'done'; id: number; state?: ArrayBuffer }
  | { type: 'error'; id?: number; message: string };
