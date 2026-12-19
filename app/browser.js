const {app,Menu,clipboard,dialog,shell,safeStorage}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const filterURL='https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt'
const filterPath=()=>path.join(app.getPath('userData'),'filter.txt')
function rules(text){
  const set=new Set(text.split(/\r?\n/).filter(s=>/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(s)))
  if(set.size<30000||!set.has('googlesyndication.com'))throw Error('Filter invalid')
  return set
}
function readFilter(){
  try{return rules(fs.readFileSync(filterPath(),'utf8'))}
  catch{return rules(fs.readFileSync(path.join(__dirname,'ui/ads.txt'),'utf8'))}
}
function setup({win,send,sites,views,safe,changeFilter}){
  const downloads=new Map()
  const dir=app.getPath('userData'),vault=path.join(dir,'vault-v1.bin')
  let busy=false,vaultQueue=Promise.resolve()
  function vaultOperation(operation){
    vaultQueue=vaultQueue.then(operation).catch(()=>send({notice:'Не удалось прочитать или сохранить сейф на диске.'}))
    return vaultQueue
  }
  async function refresh(){
    if(busy)return
    busy=true
    try{
      const res=await fetch(filterURL,{redirect:'error',signal:AbortSignal.timeout(18000)})
      if(!res.ok)throw Error()
      const text=await res.text(),next=rules(text)
      fs.writeFileSync(filterPath()+'.new',text)
      fs.renameSync(filterPath()+'.new',filterPath())
      changeFilter(next);send({filterAt:Date.now(),rules:next.size})
    }catch{send({notice:'Фильтр не обновлён. Используется предыдущий список.'})}
    finally{busy=false}
  }
  sites.on('will-download',(_,item)=>{
    const key=require('node:crypto').randomUUID()
    downloads.set(key,item)
    const push=state=>send({transfer:{key,name:item.getFilename(),size:item.getTotalBytes(),bytes:item.getReceivedBytes(),state,path:item.getSavePath()}})
    push('progressing')
    item.on('updated',(_,state)=>push(item.isPaused()?'paused':state))
    item.once('done',(_,s)=>{push(s);downloads.delete(key)})
  })
  function attach(c,id,secret){
    c.on('found-in-page',(_,result)=>send({found:result.matches,index:result.activeMatchOrdinal,id}))
    c.on('context-menu',(_,p)=>{
      const template=[]
      if(safe(p.linkURL)){
        template.push({label:'Открыть в новой вкладке',click:()=>send({action:secret?'privatePopup':'popup',url:p.linkURL})})
        if(!secret)template.push({label:'Быстрый просмотр',click:()=>send({action:'peek',url:p.linkURL})})
        template.push({label:'Копировать ссылку',click:()=>clipboard.writeText(p.linkURL)},{type:'separator'})
      }
      if(p.isEditable)template.push({label:'Вырезать',click:()=>c.cut()},{label:'Вставить',click:()=>c.paste()})
      if(p.editFlags.canCopy)template.push({label:'Копировать',click:()=>c.copy()})
      if(p.selectionText&&!secret)template.push({label:'Найти выделенное',click:()=>send({action:'lookup',url:p.selectionText.slice(0,800)})})
      if(p.mediaType==='image'&&safe(p.srcURL))template.push({label:'Открыть изображение',click:()=>send({action:secret?'privatePopup':'popup',url:p.srcURL})})
      template.push({label:'Выделить всё',click:()=>c.selectAll()},{type:'separator'},
        {label:'Назад',enabled:c.navigationHistory.canGoBack(),click:()=>c.navigationHistory.goBack()},
        {label:'Обновить',click:()=>c.reload()},
        {label:'Найти на странице',click:()=>send({action:'find'})})
      Menu.buildFromTemplate(template).popup({window:win})
    })
    c.on('media-started-playing',()=>send({id,playing:true}))
    c.on('media-paused',()=>send({id,playing:false}))
  }
  async function command(m,c){
    const {id,type}=m
    try{
      switch(type){
        case 'manifest':case 'getRelease':{
          const meta=type==='manifest',url=meta?m.url:m.file.url
          const cap=meta?65536:m.file.size
          if(!url.startsWith('https://')||cap>450000000)throw Error()
          const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(meta?12000:180000)})
          if(!response.ok)throw Error()
          const pieces=[];let total=0
          for await(const piece of response.body){
            total+=piece.length
            if(total>cap)throw Error()
            pieces.push(piece)
          }
          const bytes=Buffer.concat(pieces)
          if(meta){send({channel:url,manifest:bytes.toString('utf8')||'{}'});break}
          if(bytes.length!==cap||require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==m.file.sha256)throw Error()
          const save=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),m.file.file)})
          if(!save.canceled)await fs.promises.writeFile(save.filePath,bytes)
          send({releaseStatus:save.canceled?'Загрузка отменена':'Пакет проверен. Закройте браузер и запустите установщик.'});break
        }
        case 'vaultRead':return vaultOperation(async()=>{
          const blob=fs.existsSync(vault)?(await safeStorage.decryptStringAsync(fs.readFileSync(vault))).result:''
          send({vaultBlob:blob})
        })
        case 'vaultWrite':return vaultOperation(async()=>{
          fs.writeFileSync(vault+'.tmp',await safeStorage.encryptStringAsync(m.blob))
          fs.renameSync(vault+'.tmp',vault)
          send({vaultSaved:true})
        })
        case 'filterUpdate':await refresh();break
        case 'transfer':{
          const item=downloads.get(m.key)
          if(!item)break
          if(m.op==='cancel')item.cancel()
          if(m.op==='pause')item.pause()
          if(m.op==='resume'&&item.canResume())item.resume()
          break
        }
        case 'reveal':if(path.isAbsolute(m.path)&&!m.path.startsWith('\\\\'))shell.showItemInFolder(m.path);break
        case 'downloadsDir':await shell.openPath(app.getPath('downloads'));break
        case 'file':{
          const wall=m.kind==='wall'
          const result=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:wall?'Обои':'Закладки',extensions:wall?['jpg','jpeg','png','webp']:['html','htm']}]})
          if(result.canceled)return
          const file=result.filePaths[0]
          if(fs.statSync(file).size>10e6)return send({notice:'Выберите файл меньше 10 МБ'})
          send({picked:m.kind,data:fs.readFileSync(file,wall?'base64':'utf8')})
          break
        }
        case 'findText':
          if(m.text)c?.findInPage(m.text,{findNext:!!m.next,forward:!m.prev})
          else c?.stopFindInPage('clearSelection')
          break
        case 'media':
          await c?.executeJavaScriptInIsolatedWorld(1001,[{code:"(()=>{const a=[...document.querySelectorAll('audio,video')],v=a.find(x=>!x.paused)||a[0];if(v){if(v.paused)v.play();else v.pause()}})()"}],true)
          break
        case 'cinema':{
          const v=views.get(id)
          if(!v)return
          if(v.cinema){await c.removeInsertedCSS(v.cinema);v.cinema=null}
          else v.cinema=await c.insertCSS('body:has(video) *:not(:has(video)):not(video):not(video *){opacity:.13!important}body:has(video){background:black!important}body:has(video) *:hover{opacity:1!important}')
          send({id,cinema:!!v.cinema});break
        }
        case 'position':
          if(c&&!views.get(id).secret&&c.getURL()===m.url){
            const progress=await c.executeJavaScriptInIsolatedWorld(1001,[{code:'scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)'}])
            if(c.getURL()===m.url)send({id,progress,urlAt:m.url})
          }break
        case 'resumePosition':
          if(c&&c.getURL()===m.url&&Number.isFinite(m.value))await c.executeJavaScriptInIsolatedWorld(1001,[{code:'scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*'+Math.min(1,Math.max(0,m.value))+')'}])
          break
      }
    }catch{send(type==='manifest'||type==='getRelease'?{releaseStatus:'Не удалось получить или проверить обновление.'}:{notice:'Операция недоступна. Проверьте страницу или файл.'})}
  }
  return {attach,command}
}
module.exports={setup,readFilter}
