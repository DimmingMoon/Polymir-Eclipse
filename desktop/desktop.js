'use strict'
icons.logo=window.ignis
icons.puzzle='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M3 4h6a3 3 0 1 1 6 0h5v5a3 3 0 1 1 0 6v6h-6a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-6z"/></svg>'
// Store durable browser state in SQLite. Artwork stays in the WebView cache.
const persistent=new Set(['polymir','visits','files','siteIcons','polymir.openTabs.v1'])
if(!window.smoke){
 const previous=localStorage.getItem('siteIcons')
 if(previous){
  try{
   const icons=JSON.stringify([...JSON.parse(initialData.siteIcons||'[]'),...JSON.parse(previous)])
   initialData.siteIcons=icons
   desktop.send({type:'saveData',key:'siteIcons',data:icons})
   localStorage.removeItem('siteIcons')
  }catch{}
 }
}
const profile={
 getItem(key){return persistent.has(key)?initialData[key]??null:localStorage.getItem(key)},
 setItem(key,data){
  if(!persistent.has(key))return localStorage.setItem(key,data)
  if(initialData[key]===data)return
  initialData[key]=data;desktop.send({type:'saveData',key,data})
 },
 removeItem(key){if(persistent.has(key))this.setItem(key,null);else localStorage.removeItem(key)}
}
window.profileStorage=new Proxy(profile,{set(obj,k,v){obj.setItem(k,v);return true}})
function topTabs(){
 $('#head').innerHTML=btn('overview','logo','Все вкладки').replaceAll('sun','navSun').replaceAll('flare','navFlare')
 $('#work').innerHTML=btn('spaces',spaces[space][0],spaces[space][1])
 const strip=$('#tabs'),last=strip.querySelector('.active')?.dataset.id
 strip.innerHTML=localTabs().map(t=>{
  const label=t.secret?'Приватная вкладка':t.title||t.url||'Новая вкладка'
  return '<div class="tab '+(current===t?'active ':'')+(t.loading?'loading':'')+'" data-id="'+t.id+'" title="'+esc(label)+'">'+
   row('select:'+t.id,t.secret?'hat-glasses':t.sleep?'moon':t.url?'globe':'house',label,!t.secret&&!t.sleep&&t.url,t)+
   (t.audio||t.muted?btn('mute:'+t.id,t.muted?'volume-x':'volume-2','Звук'):'')+btn('close:'+t.id,'x','Закрыть вкладку')+'</div>'
 }).join('')
 if(last!==String(current?.id))strip.querySelector('.active')?.scrollIntoView({inline:'nearest',block:'nearest'})
 island()
}
function initDesktop(){
 store.pin=false
 icons.logo=window.ignis
 $('#left [data-a="drawer"]').remove()
 $('#right').insertAdjacentHTML('afterbegin',btn('recentFiles','download','Последние загрузки'))
 $('#tools').innerHTML=btn('new','plus','Новая вкладка · Ctrl+T')+btn('private','hat-glasses','Приватная вкладка · Ctrl+Shift+N')
 $('nav').append($('#window'))
 $('#tabs').onwheel=e=>{if(e.deltaY){e.preventDefault();$('#tabs').scrollLeft+=e.deltaY}}
 $('nav').onmousedown=e=>{if(e.button===0&&!e.target.closest('button,.tab'))send(e.detail===2?'max':'drag')}
 $('nav').onauxclick=e=>{const t=e.target.closest('.tab');if(t&&e.button===1)act('close:'+t.dataset.id)}
 new ResizeObserver(()=>{if($('article.fly'))layout()}).observe($('article'))
 if(window.smoke)setTimeout(runSmoke,300)
}
const iconsPending=new Set()
async function tabIcon(t){
 const origin=new URL(t.url).origin
 if(artworkCache.has(origin)||iconsPending.has(origin))return
 iconsPending.add(origin)
 try{const favicon=await discoverIcon(origin);if(favicon)receiveIcon({id:t.id,iconUrl:origin,favicon})}catch{}
 finally{iconsPending.delete(origin)}
}
function flyout(name,title,content){
 closePanel();menu=name;send('focus')
 const a=$('article');a.className='fly '+name
 a.innerHTML='<div class="flyHead"><h2>'+title+'</h2>'+btn('escape','x','Закрыть')+'</div>'+content
 $('#overlay').hidden=false;layout()
}
function toolMenu(items){
 const keys={overview:'',find:'Ctrl F',reopen:'Ctrl Shift T',history:'Ctrl H',downloads:'Ctrl J',settings:'Ctrl ,'}
 const group=(title,list)=>'<section><h3>'+title+'</h3>'+list.map(([a,n,l])=>'<button data-a="'+a+'">'+icon(n)+'<span>'+esc(l)+'</span>'+(keys[a]?'<kbd>'+keys[a]+'</kbd>':'')+'</button>').join('')+'</section>'
 flyout('commands','Инструменты',group('Страница и вкладки',items.slice(0,5))+group('Медиа и память',items.slice(5,8))+group('Библиотека',items.slice(8))+group('Браузер',[['section:extensions','puzzle','Расширения'],['settings','settings-2','Настройки']]))
}
const speeds=new Map()
function activeDownload(id){return files.some(f=>f.tab===id&&['paused','progressing'].includes(f.state))}
function transferChanged(f,index){
 const now=performance.now(),prev=speeds.get(f.key)
 if(!prev||now-prev.time>=400||f.state!=='progressing'){
  speeds.set(f.key,{time:now,bytes:f.bytes,rate:prev&&f.state==='progressing'?(f.bytes-prev.bytes)*1000/Math.max(1,now-prev.time):0})
 }
 if(index<0&&!menu&&!body.classList.contains('zen'))recentFiles()
 else if(menu==='recentFiles')drawRecent()
}
const formatBytes=n=>n<1048576?Math.ceil(n/1024)+' КБ':(n/1048576).toFixed(1)+' МБ'
function recentFiles(){
 flyout('recentFiles','Загрузки','<section id="recentList"></section><footer>'+tool('downloads','history','Все загрузки')+btn('downloadsDir','folder-open','Папка загрузок')+'</footer>')
 drawRecent()
}
function drawRecent(){
 $('#recentList').innerHTML=files.slice(0,5).map((f,i)=>{
  const live=['progressing','paused'].includes(f.state),paused=f.state==='paused',done=f.state==='completed'
  const rate=speeds.get(f.key)?.rate||0
  const eta=rate>0&&f.size>f.bytes?Math.ceil((f.size-f.bytes)/rate):0
  const status=({completed:'Готово',interrupted:'Прервано',cancelled:'Отменено',paused:'Пауза',progressing:'Загрузка'})[f.state]
  return '<div class="fileRow">'+icon(done?'file-down':'download')+'<section><button title="'+esc(f.name)+'" '+(done?'data-a="openFile:'+i+'"':'disabled')+'>'+esc(f.name)+'</button><small>'+status+' · '+formatBytes(f.bytes)+(live&&f.size?' из '+formatBytes(f.size):'')+'</small>'+
   (live?'<progress max="'+Math.max(f.size,1)+'" '+(f.size?'value="'+f.bytes+'"':'')+'></progress>'+(rate>0?'<small>'+formatBytes(rate)+'/с'+(eta?' · ещё '+eta+' с':'')+'</small>':''):'')+'</section>'+
   (live?btn('pause:'+i,paused?'play':'pause',paused?'Продолжить':'Пауза')+btn('cancel:'+i,'x','Отменить'):done?btn('openFile:'+i,'arrow-up-right','Открыть файл')+btn('reveal:'+i,'folder-open','Показать в папке'):'')+'</div>'
 }).join('')||'<p>Загрузок пока нет</p>'
 layout()
}
function desktopAction(a,v){
 if(a.startsWith('ext-')){extensionAction(a,v);return true}
 if(a==='recentFiles'){recentFiles();return true}
 if(a==='openFile'||a==='reveal'){const f=files[+v];if(f?.state==='completed')send(a,{key:f.key});return true}
 return false
}
if(window.smoke)window.addEventListener('error',e=>desktop.send({type:'smoke',ok:false,error:e.message,line:e.lineno,src:e.filename}))
async function runSmoke(){
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 const checks=[]
 async function check(name,condition){
  for(let i=0;i<60;i++){if(condition()){checks.push(name);return}await wait(100)}
  throw Error(name)
 }
 try{
  await check('prefs',()=>canPrivate&&rules>30000)
  await check('default Zen Dark',()=>body.dataset.scene==='dark'&&body.classList.contains('live'))
  for(const name of ['light','sakura','dark']){
    settings('look')
    const theme=$('[data-pref=theme]')
    theme.value='Zen '+name[0].toUpperCase()+name.slice(1)
    $('.themeChoices button[data-a="scene:'+zenThemes.indexOf(theme.value)+'"]').click()
    await check('palette '+name,()=>$('.themeChoices [aria-pressed=true] span').textContent===store.theme)
    if(name==='sakura'){
      await wait(300);send('capture',{name:'look'});await wait(300)
    }
    library('history')
    await check('library '+name,()=>getComputedStyle($('.shelfMain')).color===getComputedStyle($('#home')).color)
    if(name==='light'){
      await wait(850);send('capture',{name:'library'});await wait(850)
    }
    closePanel()
    const img=new Image()
    img.src='zen-'+name+'.png'
    await img.decode()
    await check(name,()=>body.dataset.scene===name&&JSON.parse(appStorage.getItem('polymir')).theme===store.theme)
    const input=$('#search')
    input.focus();input.value='you';input.dispatchEvent(new Event('input'))
    await check('hints '+name,()=>$('#matches').children.length===3)
    await wait(450);send('capture',{name});await wait(300)
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}))
    await check('selection '+name,()=>!!$('#matches [aria-selected=true]'))
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    input.blur();input.value=''
  }
  settings('look')
  act('toggle:live')
  await check('static wallpaper',()=>!body.classList.contains('live'))
  act('toggle:live')
  closePanel()
  act('section:extensions')
  await check('extensions panel',()=>!!$('.extensionTools')&&!extensionBusy&&extensionRows.length===0)
  act('ext-zip')
  await check('extension installed',()=>!extensionBusy&&extensionRows.some(e=>e.name==='Polymir Test'&&e.enabled))
  const eid=extensionRows.find(e=>e.name==='Polymir Test').id
  await wait(300);send('capture',{name:'extensions'});await wait(400)
  closePanel()
  go(testHost+'extension')
  await check('extension runs on site',()=>current.title==='Extension active')
  add(testHost+'extension',true)
  await check('private site loaded',()=>current.title==='Polymir test'&&!current.loading)
  await wait(400)
  await check('extension excluded from private tab',()=>current.secret&&current.title==='Polymir test')
  act('close')
  act('section:extensions')
  await check('extension listed',()=>!extensionBusy)
  act('ext-toggle:'+eid)
  await check('extension disabled',()=>!extensionBusy&&extensionRows.some(e=>e.id===eid&&!e.enabled))
  act('ext-toggle:'+eid)
  await check('extension enabled',()=>!extensionBusy&&extensionRows.some(e=>e.id===eid&&e.enabled))
  act('ext-remove:'+eid);act('ext-confirm:'+eid)
  await check('extension removed',()=>!extensionBusy&&!extensionRows.some(e=>e.id===eid))
  act('ext-folder')
  await check('extension from folder',()=>!extensionBusy&&extensionRows.length===1&&extensionRows[0].version==='1.0')
  const folderId=extensionRows[0].id
  act('ext-remove:'+folderId);act('ext-confirm:'+folderId)
  await check('extension cleanup',()=>!extensionBusy&&extensionRows.length===0)
  closePanel();act('home')
  act('spaces')
  await check('spaces',()=>!!$('article.spaces [aria-current=true]'))
  closePanel()
  act('new');act('more')
  await check('toolbar',()=>tabs.length===2&&!!$('article.commands')&&$('nav').clientWidth>700)
  await wait(300);send('capture',{name:'menu'});await wait(300)
  closePanel();go(testHost)
  await check('navigation',()=>current.title==='Polymir test'&&!current.loading)
  for(const enabled of [true,false,true]){
    if(enabled!==store.passwordPrompts){
      settings('protection')
      $('[data-a="toggle:passwordPrompts"]').click()
      closePanel()
    }
    window.promptCheck=null
    send('checkPasswordSetting')
    await check('password prompts '+enabled,()=>window.promptCheck===enabled)
  }
  const address=$('#url')
  address.focus();address.value='fig';address.dispatchEvent(new Event('input'))
  await check('address hints',()=>!$('#addressHints').hidden&&$('#addressHints').textContent.includes('Figma'))
  address.blur()
  await check('address dismiss',()=>$('#addressHints').hidden)
  act('bookmark');act('find');send('findText',{text:'browser'})
  await check('find',()=>$('#found').textContent.includes('1'))
  act('endFind');const first=current
  add(testHost+'other');await check('tab',()=>current.title==='Polymir test')
  settings('look');act('scene:2');closePanel()
  add('',true)
  first.preview=null
  first.imageOrigin=new URL(first.url).origin
  first.siteImage='data:image/svg+xml,'+encodeURIComponent(icons.logo)
  act('overview')
  await check('compact icon',()=>$('#tabGrid img.siteIcon')?.width===30)
  await check('private overview',()=>!$('.tabTile[data-current=true] img'))
  $('#toast').hidden=true
  await wait(550);send('capture',{name:'tabs'});await wait(550)
  const filter=$('#tabFilter')
  filter.value='приват';filter.dispatchEvent(new Event('input'))
  await check('filter tabs',()=>document.querySelectorAll('.tabTile').length===1)
  $('.tabTile button:last-child').click()
  await check('close in overview',()=>menu==='cards'&&!current.secret&&!$('.tabTile'))
  closePanel()
  settings('look');act('scene:0');closePanel()
  split(first);await check('split',()=>side===first)
  act('endSplit');act('close');act('reopen')
  await check('restore',()=>current.title==='Polymir test')
  add(testHost+'private',true)
  await check('private',()=>current.title==='Isolated'&&!JSON.stringify(visits).includes('/private'))
  window.promptCheck=null
  send('checkPasswordSetting')
  await check('no private password prompts',()=>window.promptCheck===false)
  add(testHost+'private2',true)
  await check('isolation',()=>current.title==='Isolated'&&!appStorage.getItem(sessionKey).includes('/private'))
  act('close');act('close')
  send('go',{url:testHost+'file'})
  await check('download',()=>files.some(f=>f.state==='completed'&&f.bytes===65536))
  await check('flyout',()=>menu==='recentFiles'&&!!$('#recentList [data-a="openFile:0"]')&&!!$('#recentList [data-a="reveal:0"]'))
  await wait(300);send('capture',{name:'files'});await wait(400)
  if(window.inspectUI)await wait(13000)
  closePanel()
  send('go',{url:testHost+'slow'})
  await check('live',()=>files.length===2&&files[0].state==='progressing'&&menu==='recentFiles')
  act('pause:0');await check('pause',()=>files[0].state==='paused')
  act('pause:0');await check('resume',()=>files[0].state==='progressing')
  await check('finish',()=>files[0].state==='completed'&&files[0].bytes===524288)
  closePanel()
  send('go',{url:testHost+'slow2'})
  await check('second',()=>files.length===3&&files[0].state==='progressing')
  act('cancel:0');await check('cancel',()=>files[0].state==='cancelled')
  closePanel();act('downloads')
  await check('library',()=>!!$('#transfers [data-a="openFile:1"]'))
  closePanel();act('vault')
  await check('vault',()=>!!$('article input[type=password]'))
  closePanel()
  suspend(false)
  await check('sleep',()=>first.sleep)
  select(first)
  await check('wake',()=>!current.sleep&&current.title==='Polymir test')
  await check('session',()=>JSON.parse(appStorage.getItem(sessionKey)).pages.length===3)
  send('smoke',{ok:true,checks})
 }catch(e){send('smoke',{ok:false,error:e.stack,extensionNotice,checks,title:current?.title,url:current?.url,menu,files})}
}

async function shrinkPreview(t,data){
 if(t.secret||t.sleep||!store.preview)return
 const url=t.url
 try{
  const img=new Image()
  img.src=data
  await img.decode()
  if(t.url!==url||t.sleep||!store.preview)return
  const canvas=document.createElement('canvas')
  canvas.width=400
  canvas.height=Math.min(300,Math.round(400*img.height/img.width))
  canvas.getContext('2d').drawImage(img,0,0,400,400*img.height/img.width)
  // A capture during navigation can contain only the blank WebView background.
  const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
  let varied=0
  for(let i=0;i<pixels.length;i+=40){
    if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>36&&++varied>20)break
  }
  if(varied<=20)return
  t.preview=canvas.toDataURL('image/jpeg',.82)
  if(menu==='cards')drawOverview()
 }catch{}
}

// Extensions belong to the normal site profile, never to the shell.
let extensionRows=[],extensionBusy=false,extensionNotice='',deletingExtension=''
function refreshExtensions(){
 if(menu==='settings'&&section==='extensions')settings('extensions')
}
function loadExtensions(){
 if(extensionBusy)return
 extensionNotice=''
 deletingExtension=''
 extensionBusy=true
 send('extensionList')
}
function extensionUpdate(d){
 if('extensionStatus' in d){
  extensionNotice=d.extensionStatus
  send('extensionList')
  if(extensionNotice&&(section!=='extensions'||menu!=='settings'))toast(extensionNotice)
 }else if('extensions' in d||'extensionError' in d){
  extensionBusy=false
  if(d.extensionError)extensionNotice=d.extensionError
  if(Array.isArray(d.extensions))extensionRows=d.extensions
 }else return false
 refreshExtensions()
 return true
}
function extensionAction(action,v){
 if(extensionBusy||menu!=='settings'||section!=='extensions')return
 const item=extensionRows.find(x=>x.id===v)
 extensionNotice=''
 if(action==='ext-zip'||action==='ext-folder'){
  extensionBusy=true
  send('extensionPick',{archive:action==='ext-zip'})
 }else if(action==='ext-remove'&&item){
  deletingExtension=item.id;refreshExtensions();return
 }else if(item&&(action==='ext-toggle'||action==='ext-confirm'&&deletingExtension===item.id)){
  extensionBusy=true
  send('extensionChange',{extensionId:item.id,remove:action==='ext-confirm',enabled:!item.enabled})
 }
 deletingExtension=''
 refreshExtensions()
}
function extensionsPanel(){
 const list=extensionRows.map(item=>{
  const id=esc(item.id)
  if(item.id===deletingExtension)return settingRow('Удалить «'+item.name+'»?','Расширение перестанет работать во всех обычных вкладках.',
    commandButton('ext-cancel','Отмена','x')+commandButton('ext-confirm:'+id,'Удалить','trash-2'))
  return settingRow(item.name,[item.version,item.enabled?'Включено':'Выключено'].filter(Boolean).join(' · '),
    '<button role="switch" class="toggle" aria-checked="'+item.enabled+'" data-a="ext-toggle:'+id+'" aria-label="'+esc(item.name)+'"></button>'+
    btn('ext-remove:'+id,'trash-2','Удалить '+item.name))
 }).join('')
 return '<section class="syncBanner">'+icon('puzzle')+'<section><strong>Расширения Chromium</strong><small>Выберите ZIP или папку с manifest.json. Поддерживается Manifest V3. Расширения доступны только в обычных вкладках.</small></section></section>'+
 '<fieldset class="extensionTools" '+(extensionBusy?'disabled':'')+'><section class="shortcuts">'+commandButton('ext-zip','Установить из ZIP','archive')+commandButton('ext-folder','Выбрать папку','folder-open')+'</section>'+
 '<p role="status">'+esc(extensionBusy?'Подождите…':extensionNotice||'Устанавливайте расширения только из источников, которым доверяете.')+'</p>'+
 group('Установленные · '+extensionRows.length,list||'<p>Здесь появятся установленные расширения.</p>')+
 '</fieldset><p>Некоторые функции расширений, включая всплывающие окна кнопок, могут быть недоступны в WebView2.</p>'
}
