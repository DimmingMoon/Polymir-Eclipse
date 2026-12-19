'use strict'
// No Electron API or stream is exposed to the page. Only the owning document
// can stop its own display tracks. Permission and source selection stay native.
const {contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.executeInMainWorld({func:()=>{
  if(!navigator.mediaDevices?.getDisplayMedia)return
  const devices=MediaDevices.prototype,display=devices.getDisplayMedia
  const tracks=MediaStreamTrack.prototype
  const stop=tracks.stop,clone=tracks.clone,copy=MediaStream.prototype.clone
  const get=MediaStream.prototype.getTracks,dispatch=EventTarget.prototype.dispatchEvent
  const state=Object.getOwnPropertyDescriptor(tracks,'readyState').get
  const apply=Reflect.apply,Ended=Event
  let pending=false,live=[],cancel=false
  function end(){
    const all=live
    live=[]
    for(const t of all){
      if(apply(state,t,[])==='ended')continue
      apply(stop,t,[])
      apply(dispatch,t,[new Ended('ended')])
    }
  }
  function status(halt){
    if(halt){cancel=pending;end()}
    if(pending)return 'pending'
    if(!live.some(t=>t.kind==='video'&&apply(state,t,[])==='live'))end()
    return live.length?'live':'idle'
  }
  Object.defineProperty(window,'__polymirDisplayState',{value:status})
  devices.getDisplayMedia=async function(...args){
    if(status(false)!=='idle')throw new DOMException('Already sharing','InvalidStateError')
    pending=true;cancel=false
    try{
      const stream=await apply(display,this,args)
      live=apply(get,stream,[])
      if(cancel){end();throw new DOMException('Cancelled','AbortError')}
      return stream
    }finally{pending=false}
  }
  tracks.clone=function(){
    const t=apply(clone,this,[])
    if(live.includes(this))live.push(t)
    return t
  }
  MediaStream.prototype.clone=function(){
    const stream=apply(copy,this,[])
    const originals=apply(get,this,[])
    apply(get,stream,[]).forEach((t,i)=>{if(live.includes(originals[i]))live.push(t)})
    return stream
  }
}})
