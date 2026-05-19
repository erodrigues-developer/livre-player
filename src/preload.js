const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('iptvApi', {
  fetchJson: (url) => ipcRenderer.invoke('api:fetch-json', url),
  fetchJsonSafe: (url) => ipcRenderer.invoke('api:fetch-json-safe', url),
  proxyUrl: (url) => ipcRenderer.invoke('api:proxy-url', url)
});
