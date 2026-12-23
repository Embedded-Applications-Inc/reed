/** Message names shared by the main process and the preload script. */
export const CHANNELS = {
  load: 'document:load',
  save: 'document:save',
  saveAs: 'document:save-as',
  openDropped: 'document:open-dropped',
  setDirty: 'document:set-dirty',
  keepRecoveryCopy: 'document:keep-recovery-copy',
  close: 'window:close',
  document: 'document:replaced',
  command: 'command',
} as const
