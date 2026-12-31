/** Message names shared by the main process and the preload script. */
export const CHANNELS = {
  load: 'document:load',
  save: 'document:save',
  saveAs: 'document:save-as',
  exportAs: 'document:export',
  openDropped: 'document:open-dropped',
  print: 'document:print',
  openLink: 'document:open-link',
  go: 'document:go',
  leave: 'document:leave',
  setDirty: 'document:set-dirty',
  keepRecoveryCopy: 'document:keep-recovery-copy',
  close: 'window:close',
  document: 'document:replaced',
  conflict: 'document:conflict',
  command: 'command',
} as const
