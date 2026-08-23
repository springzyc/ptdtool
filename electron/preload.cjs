const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('bidgenDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  versions: Object.freeze({
    chrome: process.versions.chrome,
    electron: process.versions.electron,
  }),
}))
