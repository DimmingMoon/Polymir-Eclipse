const {app,BrowserWindow,WebContentsView,ipcMain,session}=require('electron')
const path=require('node:path'),fs=require('node:fs')
const smoke=process.argv.includes('--polymir-test')
if(smoke)process.on('uncaughtException',e=>{console.error(e);app.exit(1)})
if(smoke){
  const run=process.env.POLYMIR_TEST_RUN
  if(/^[a-f0-9]{32}$/.test(run)){
    const dir=path.join(app.getPath('temp'),'polymir-test-'+run)
    if(process.argv.includes('--phase=save'))fs.mkdirSync(dir)
    app.setPath('userData',dir)
  }else app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'polymir-')))
}
const views=new Map()
let win,active,chrome,sync,features
let fullscreenView
function screenState(){
  send({fullscreen:win.isFullScreen(),htmlFullscreen:!!fullscreenView})
}
function canFullscreen(c){
  return !!c&&safe(c.getURL())&&[...views.values()].some(v=>v.webContents===c&&v.getVisible())
}
function exitPageFullscreen(){
  // Keep the exit shortcut independent of page overrides.
  fullscreenView?.webContents.executeJavaScriptInIsolatedWorld(1001,[{code:'document.exitFullscreen()'}]).catch(()=>{})
}
function resetPageFullscreen(view){
  if(fullscreenView!==view)return
  fullscreenView=null
  if(!win.isDestroyed()){
    win.setFullScreen(false)
    screenState()
  }
}
const share=require('./share')({views,active:()=>active,send,smoke})
let prefs={block:true,except:[],zoom:100}
let ads=require('./browser').readFilter()
function protect(s){
  share.install(s)
  s.setPermissionRequestHandler((c,type,reply,d)=>{
    if(type==='fullscreen')return reply(canFullscreen(c))
    return share.permission(c,type,reply,d)
  })
  s.setPermissionCheckHandler((c,type)=>type==='fullscreen'&&canFullscreen(c))
  s.webRequest.onBeforeRequest((d,done)=>{
    if(!prefs.block||d.resourceType==='mainFrame')return done({})
    try{
      const top=d.webContents?.getURL()
      if(top&&prefs.except.includes(new URL(top).hostname))return done({})
      let host=new URL(d.url).hostname
      while(host.includes('.')){
        if(ads.has(host)){
          send({blocked:1})
          return done({cancel:true})
        }
        host=host.slice(host.indexOf('.')+1)
      }
    }catch{}
    done({})
  })
}
function safe(url){
  try{return ['http:','https:'].includes(new URL(url).protocol)}catch{return false}
}
function send(data){if(chrome&&!chrome.isDestroyed())chrome.send('update',data)}
function keys(event,i){
  if(i.type!=='keyDown')return
  const key=i.code?.startsWith('Key')?i.code.slice(3).toLowerCase():i.code==='Comma'?',':i.key.toLowerCase()
  if(key==='f11'&&i.isAutoRepeat){event.preventDefault();return}
  if(fullscreenView&&(key==='escape'||key==='f11')){
    event.preventDefault()
    exitPageFullscreen()
    return
  }
  const action=i.control?({t:i.shift?'reopen':'new',f:'find',h:'history',j:'downloads',n:i.shift?'private':null,',':'settings',w:'close',l:'address',k:'address',r:'reload',d:'bookmark',tab:i.shift?'prev':'next'})[key]:
    i.alt?({arrowleft:'back',arrowright:'forward'})[key]:({f5:'reload',f11:'zen',escape:'escape'})[key]
  if(action){event.preventDefault();send({action})}
}
function create(id,incognito){
  const partition=incognito?'private-'+require('node:crypto').randomUUID():'persist:web'
  if(incognito){
    const isolated=session.fromPartition(partition,{cache:false})
    protect(isolated)
    isolated.on('will-download',e=>{e.preventDefault();send({notice:'В приватных вкладках загрузки отключены'})})
  }
  const view=new WebContentsView({webPreferences:{partition,backgroundThrottling:!smoke,preload:path.join(__dirname,"capture-preload.js"),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}})
  view.secret=!!incognito
  views.set(id,view)
  view.setVisible(false)
  win.contentView.addChildView(view)
  const c=view.webContents
  c.on('enter-html-full-screen',()=>{
    fullscreenView=view
    screenState()
  })
  c.on('leave-html-full-screen',()=>{
    if(fullscreenView===view){fullscreenView=null;screenState()}
  })
  c.on('render-process-gone',()=>resetPageFullscreen(view))
  share.attach(c)
  if(!incognito)require('./favicon')(c,(iconUrl,favicon)=>{
    if(views.get(id)===view)send({id,iconUrl,favicon})
  })
  features.attach(c,id,incognito)
  c.on('did-navigate',()=>{view.cinema=null;send({id,cinema:false})})
  c.on('before-input-event',keys)
  // Wait for release so resizing the page does not move the click target.
  c.on('before-mouse-event',(_,mouse)=>{
    if(mouse.type==='mouseUp'&&view.getVisible())send({pageClick:true})
  })
  c.setWindowOpenHandler(({url})=>{
    if(safe(url))send({action:incognito?'privatePopup':'popup',url})
    return {action:'deny'}
  })
  c.on('will-navigate',(e,url)=>{if(!safe(url))e.preventDefault()})
  const status=()=>{
    if(c.isDestroyed()||views.get(id)!==view)return
    const url=c.getURL()
    if(safe(url))send({id,url,title:c.getTitle().slice(0,160),loading:c.isLoading(),audio:c.isCurrentlyAudible(),muted:c.isAudioMuted()})
  }
  for(const name of ['did-navigate','did-navigate-in-page','page-title-updated','did-stop-loading','did-start-loading','audio-state-changed'])c.on(name,status)
  let failed=false
  c.on('did-start-navigation',(_,url,inPlace,main)=>{
    if(main&&!inPlace&&views.get(id)===view){failed=false;send({id,error:''})}
  })
  c.on('did-fail-load',(_,code,msg,url,main)=>{
    if(main&&code!==-3&&views.get(id)===view){failed=true;send({id,error:msg,loading:false})}
  })
  c.on('render-process-gone',()=>{if(views.get(id)===view)send({id,error:'Вкладка остановлена',loading:false})})
  c.on('did-finish-load',()=>{
    if(failed||views.get(id)!==view)return
    c.setZoomFactor(prefs.zoom/100)
    send({id,error:''});status()
    setTimeout(()=>{if(views.get(id)===active&&active?.getVisible())command({type:'preview',id})},500)
  })
  return view
}
function command(msg){
  const {type,id,url,rect}=msg
  const view=views.get(id),c=view?.webContents
  if(type.startsWith('sync'))return sync(type,msg)
  switch(type){
    case 'stopShare':return share.stop(id)
    case 'quickAsset':return require('./quick-assets')(msg,send)
    case 'shareAnswer':return share.answer(msg)
    case 'prefs':
      prefs=msg.prefs
      for(const v of views.values())v.webContents.setZoomFactor(prefs.zoom/100)
      send({rules:ads.size,canPrivate:true})
      break
    case 'go':
      if(safe(url))(view||create(id,msg.secret)).webContents.loadURL(url).catch(()=>{})
      break
    case 'layout':
      if(fullscreenView){
        if(rect&&(fullscreenView===view||fullscreenView===views.get(msg.other))){
          for(const v of views.values())v.setVisible(v===fullscreenView)
          fullscreenView.setBounds(rect)
          break
        }
        exitPageFullscreen()
      }
      for(const [key,v] of views)if(key!==id&&(!rect||!msg.otherRect||key!==msg.other)&&v.getVisible())v.setVisible(false)
      if(active!==view){active?.setVisible(false);active=view}
      if(rect&&msg.otherRect&&views.has(msg.other)){
        const second=views.get(msg.other)
        second.setBounds(msg.otherRect);second.setVisible(true)
      }
      if(view&&rect){
        view.setBounds(rect);view.setVisible(true)
      }else if(view)view.setVisible(false)
      break
    case 'drop':
      if(!view)return
      resetPageFullscreen(view)
      if(view===active)active=null
      views.delete(id);win.contentView.removeChildView(view)
      if(view.secret){
        const s=c.session
        s.webRequest.onBeforeRequest(null)
        c.close()
        Promise.all([s.clearStorageData(),s.clearCache(),s.clearAuthCache(),s.closeAllConnections()]).catch(()=>{})
      }else c.close()
      break
    case 'back':if(c?.navigationHistory.canGoBack())c.navigationHistory.goBack();else send({action:'home'});break
    case 'forward':if(c?.navigationHistory.canGoForward())c.navigationHistory.goForward();break
    case 'reload':c?.reload();break
    case 'mute':if(c){c.setAudioMuted(!c.isAudioMuted());send({id,muted:c.isAudioMuted()})}break
    case 'preview':
      if(c&&!view.secret&&!c.isDestroyed())c.capturePage().then(im=>{
        if(views.get(id)===view&&!im.isEmpty())send({id,preview:im.resize({width:400}).toDataURL()})
      }).catch(()=>{})
      break
    case 'focus':chrome.focus();break
    case 'min':win.minimize();break
    case 'zen':win.setFullScreen(!win.isFullScreen());break
    case 'exitFullscreen':
      if(fullscreenView)exitPageFullscreen()
      if(win.isFullScreen())win.setFullScreen(false)
      break
    case 'max':win.isMaximized()?win.unmaximize():win.maximize();break
    case 'quit':win.close();break
    default:features.command(msg,c)
  }
}
app.whenReady().then(async()=>{
  const sites=session.fromPartition('persist:web')
  protect(sites)
  sync=require('./sync')(send)
  win=new BrowserWindow({icon:path.join(__dirname,'logo.ico'),width:1320,height:840,minWidth:800,minHeight:580,frame:false,show:!smoke,backgroundColor:'#080808',webPreferences:{backgroundThrottling:!smoke,preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  chrome=win.webContents
  win.on('enter-full-screen',screenState)
  win.on('leave-full-screen',screenState)
  features=require('./browser').setup({win,send,sites,views,safe,changeFilter:list=>ads=list})
  chrome.on('will-navigate',e=>e.preventDefault())
  chrome.setWindowOpenHandler(()=>({action:'deny'}))
  chrome.on('before-input-event',keys)
  ipcMain.on('command',(e,msg)=>{if(e.sender===chrome&&e.senderFrame===chrome.mainFrame)command(msg)})
  win.on('closed',()=>{for(const v of views.values())if(!v.webContents.isDestroyed())v.webContents.close();app.quit()})
  if(smoke)chrome.on('console-message',e=>console.log(e.message))
  await win.loadFile(path.join(__dirname,'ui/index.html'))
  if(smoke){
    app.on('will-quit',()=>console.log('Shutting down'))
    app.on('quit',()=>console.log('App quit'))
    require('./test')(win,views).then(async()=>{
      await sites.closeAllConnections()
      win.close()
    }).catch(e=>{console.error(e);app.exit(1)})
  }
})


