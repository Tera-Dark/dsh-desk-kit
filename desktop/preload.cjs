'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('__DK_DESKTOP__', {
  dragStart: () => ipcRenderer.send('dk:ball-drag-start'),
  dragEnd: () => ipcRenderer.send('dk:ball-drag-end'),
  ballMenu: () => ipcRenderer.send('dk:ball-menu'),
  openPrompts: () => ipcRenderer.send('dk:ball-prompts'),
  setMode: (mode) => ipcRenderer.send('dk:mode-set', String(mode || 'daily')),
  togglePanel: () => ipcRenderer.send('dk:panel-toggle'),
  hidePanel: () => ipcRenderer.send('dk:panel-hide'),
  togglePin: () => ipcRenderer.invoke('dk:panel-pin-toggle'),
  toggleExpand: (force) => ipcRenderer.invoke('dk:panel-expand-toggle', force),
  openExternal: (url) => ipcRenderer.send('dk:open-external', String(url || '')),
  fileDialogState: (busy) => ipcRenderer.send('dk:file-dialog', !!busy),
  onBallState: (fn) => {
    const h = (_e, data) => fn(data)
    ipcRenderer.on('dk:ball-state', h)
    return () => ipcRenderer.removeListener('dk:ball-state', h)
  },
  onPanelFocus: (fn) => {
    const h = (_e, data) => fn(data)
    ipcRenderer.on('dk:panel-focus', h)
    return () => ipcRenderer.removeListener('dk:panel-focus', h)
  },
  onTheme: (fn) => {
    const h = (_e, data) => fn(data)
    ipcRenderer.on('dk:theme', h)
    return () => ipcRenderer.removeListener('dk:theme', h)
  },
  onAlerts: (fn) => {
    const h = (_e, data) => fn(data)
    ipcRenderer.on('dk:alerts', h)
    return () => ipcRenderer.removeListener('dk:alerts', h)
  },
})
