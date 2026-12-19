const {ipcRenderer,contextBridge}=require('electron')
contextBridge.exposeInMainWorld('desktop',{
  send:message=>ipcRenderer.send('command',message),
  listen:fn=>ipcRenderer.on('update',(_,data)=>fn(data))
})
