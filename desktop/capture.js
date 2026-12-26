(()=>{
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
      ipc.postMessage(stream.getAudioTracks().length?'sharingAudio':'sharing')
      const timer=setInterval(()=>{
        if(status(false)==='idle'){clearInterval(timer);ipc.postMessage('stopped')}
      },500)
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
})()
