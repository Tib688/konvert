const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Exposé sous "konvert" : un nom propre évite tout conflit avec les variables du renderer
contextBridge.exposeInMainWorld('konvert', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  chooseFolder: () => ipcRenderer.invoke('dialog:folder'),
  chooseFiles: () => ipcRenderer.invoke('dialog:files'),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  showItem: (p) => ipcRenderer.invoke('shell:showItem', p),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  openOutput: () => ipcRenderer.invoke('shell:openOutput'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  download: (opts) => ipcRenderer.invoke('download:start', opts),
  convert: (opts) => ipcRenderer.invoke('convert:start', opts),
  cancel: (id) => ipcRenderer.invoke('job:cancel', id),
  ytdlpStatus: () => ipcRenderer.invoke('ytdlp:status'),
  ytdlpUpdate: () => ipcRenderer.invoke('ytdlp:update'),
  onJob: (cb) => ipcRenderer.on('job', (_e, data) => cb(data)),
  onSetup: (cb) => ipcRenderer.on('setup', (_e, data) => cb(data)),
});
