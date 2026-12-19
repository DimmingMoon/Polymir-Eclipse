'use strict'
// Only the trusted shell stores this device's open tabs. Never serialize a whole tab.
const sessionKey='polymir.openTabs.v1'
let previousSession='',sessionWarning=false,lastRegular
function rememberSession(){
  if(!current)return
  try{
    if(!store.restoreTabs){
      localStorage.removeItem(sessionKey)
      previousSession=''
      return
    }
    const normal=tabs.filter(t=>!t.secret&&(t.url===''||publicUrl(t.url)))
    if(normal.includes(current))lastRegular=current
    if(!normal.includes(lastRegular))lastRegular=normal.reduce((a,t)=>!a||t.used>a.used?t:a,null)
    const value=normal.length?JSON.stringify({
      active:normal.indexOf(lastRegular),
      pages:normal.map(t=>({url:t.url,title:String(t.title||'').slice(0,160),space:t.space,used:t.used||0}))
    }):''
    if(value===previousSession)return
    if(!value)localStorage.removeItem(sessionKey)
    else localStorage.setItem(sessionKey,value)
    previousSession=value
    sessionWarning=false
  }catch{
    // Do not reopen an obsolete set after tabs were closed.
    try{localStorage.removeItem(sessionKey)}catch{}
    previousSession=''
    if(!sessionWarning)toast('Не удалось сохранить вкладки. Освободите место в профиле.')
    sessionWarning=true
  }
}
function restoreSession(){
  const state=store.restoreTabs?readLocal(sessionKey,{}):{}
  if(Array.isArray(state.pages)){
    let selected
    state.pages.forEach((p,index)=>{
      if(!p||!Number.isInteger(p.space)||!spaces[p.space]||p.url!==''&&!publicUrl(p.url))return
      const t={id:++serial,space:p.space,url:p.url,secret:false,sleep:!!p.url,
        title:typeof p.title==='string'?p.title.slice(0,160):'',
        used:Number.isFinite(p.used)?Math.min(Date.now(),p.used):0}
      tabs.push(t)
      if(index===state.active)selected=t
    })
    if(tabs.length)return select(selected||tabs[0])
  }
  add()
}
window.addEventListener('pagehide',rememberSession)
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberSession()})
