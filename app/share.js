const {desktopCapturer}=require('electron')
const {randomUUID}=require('crypto')

module.exports=function sharing({views,active,send,smoke}){
  let pending,grant,authorization
  async function permission(c,type,reply,d){
    const view=active()
    if(type!=='display-capture'||!d.isMainFrame||!view?.getVisible()||view.webContents!==c||
        pending||grant||authorization||!d.mediaTypes?.includes('video'))return reply(false)
    const url=new URL(c.getURL())
    if((url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))||
       new URL(d.securityOrigin).origin!==url.origin)return reply(false)
    const frame=c.mainFrame
    // Do not approve legacy source constraints which skip the picker.
    try{
      if(await c.executeJavaScript("window.__polymirDisplayState?.(false)")!=='pending'||
         pending||grant||authorization||c.isDestroyed()||frame!==c.mainFrame||view!==active()||!view.getVisible())return reply(false)
    }catch{return reply(false)}
    const id=[...views].find(([,v])=>v===view)[0]
    const p=pending={token:randomUUID(),contents:c,id,origin:url.origin,permission:true,reply,
      valid:()=>active()===view&&!c.isDestroyed()&&frame===c.mainFrame&&new URL(c.getURL()).origin===url.origin}
    p.timer=setTimeout(()=>finish(p),60000)
    send({pickShare:{token:p.token,origin:p.origin}})
  }
  function finish(p,selection,audio=false){
    if(!p||pending!==p)return
    pending=null
    clearTimeout(p.timer)
    send({dismissShare:p.token})
    if(p.permission){
      if(selection!==-1||!p.valid())return p.reply(false)
      authorization=p
      p.reply(true)
      return
    }
    try{
      if(Number.isInteger(selection)&&p.valid()){
        const source=p.sources[selection]
        const video=source?.resolve()
        if(video){
          const sound=audio===true&&p.audio
          const streams={video}
          if(sound){
            streams.audio=source.tab?video:'loopback'
            if(source.tab)streams.enableLocalEcho=true
          }
          const g=grant={contents:p.contents,id:p.id,source:source.tab}
          send({sharing:{id:p.id,origin:p.origin,audio:sound,sourceId:source.tabId}})
          try{p.reply(streams)}catch{clear(p.contents);return}
          g.timer=setInterval(()=>check(g,false),450)
          return
        }
      }
    }catch{clear(p.contents)}
    p.reply(null)
  }
  async function check(g,halt){
    if(grant!==g||g.busy&&!halt)return
    g.busy=true
    try{
      const state=await g.contents.executeJavaScript('window.__polymirDisplayState?.('+Boolean(halt||g.source?.isDestroyed())+')')
      if(grant!==g)return
      if(state==='idle')clear(g.contents)
      else if(halt&&state!=='pending')throw Error()
    }catch{
      if(halt&&grant===g)send({notice:'Остановка не подтверждена. Перезагрузите вкладку сайта.'})
    }finally{g.busy=false}
  }
  function stop(id){
    if(grant?.id===id)check(grant,true)
  }
  function clear(c){
    if(pending?.contents===c)finish(pending)
    if(authorization?.contents===c){authorization=null;send({sharing:null})}
    if(grant?.contents===c){
      clearInterval(grant.timer)
      grant=null
      send({sharing:null})
    }
  }
  function attach(c){
    c.on('did-navigate',()=>clear(c))
    for(const event of ['destroyed','render-process-gone'])c.on(event,()=>clear(c))
  }
  function install(s){
    s.setDisplayMediaRequestHandler(async(req,reply)=>{
      const view=active(),c=view?.webContents
      if(!authorization||authorization.contents!==c)return reply(null)
      authorization=null
      send({sharing:null})
      if(pending||grant||!view?.getVisible()||!req.userGesture||!req.videoRequested||
         c.isDestroyed()||req.frame!==c.mainFrame)return reply(null)
      const url=new URL(c.getURL())
      if((url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))||
         new URL(req.securityOrigin).origin!==url.origin)return reply(null)
      const frame=req.frame
      const p=pending={token:randomUUID(),contents:c,origin:url.origin,reply,audio:req.audioRequested,sources:[],
        valid:()=>active()===view&&!c.isDestroyed()&&frame===c.mainFrame&&new URL(c.getURL()).origin===url.origin}
      p.timer=setTimeout(()=>finish(p),60000)
      try{
        for(const [id,v] of views){
          if(v===view)p.id=id
          const t=v.webContents
          if((v.secret||view.secret)&&v!==view||t.isDestroyed()||!/^https?:/.test(t.getURL()))continue
          const target=t.mainFrame,origin=new URL(t.getURL()).origin
          p.sources.push({kind:'Вкладка',tabId:id,tab:t,label:origin+' · '+t.getTitle().slice(0,100),
            resolve:()=>views.get(id)===v&&!t.isDestroyed()&&t.mainFrame===target&&target})
        }
        if(!smoke){
          const sources=await desktopCapturer.getSources({types:['window','screen'],thumbnailSize:{width:0,height:0}}).catch(()=>[])
          for(const s of sources)p.sources.push({kind:s.id.startsWith('screen:')?'Экран':'Окно',label:s.name.slice(0,150),resolve:()=>s})
        }
        if(pending!==p)return
        if(!p.valid()||!view.getVisible())return finish(p)
        send({pickShare:{token:p.token,origin:p.origin,audio:p.audio,sources:p.sources.map(({kind,label})=>({kind,label}))}})
      }catch{finish(p)}
    })
  }
  function answer(msg){
    if(pending&&msg.token===pending.token)finish(pending,msg.selection,msg.audio)
  }
  return {install,attach,answer,permission,stop}
}
