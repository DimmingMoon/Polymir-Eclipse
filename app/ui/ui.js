'use strict'
const appStorage=window.profileStorage||window.localStorage
const $=s=>document.querySelector(s),body=document.body,mobile=!!window.Android
const icon=n=>icons[n]||'<svg class="'+n+'" viewBox="0 0 25 24" stroke="currentColor" fill="none" stroke-linecap="round">'+paths[n]+'</svg>'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(a,n,label)=>'<button data-a="'+a+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(n)+'</button>'
const row=(a,n,s,url,t)=>'<button class="row" data-a="'+a+'" aria-label="'+esc(s)+'"><i>'+(url?siteIcon(url,n,t):icon(n))+'</i><span>'+esc(s)+'</span></button>'
function readLocal(key,fallback){
  try{
    const value=JSON.parse(appStorage.getItem(key))
    if(value&&typeof value==='object'&&Array.isArray(value)===Array.isArray(fallback))return value
  }catch{}
  return fallback
}
const store=readLocal('polymir',{})
for(const key of ['marks','caps','except','removed'])if(!Array.isArray(store[key]))store[key]=[]
store.marks=store.marks.filter(m=>publicUrl(m?.url))
store.caps=store.caps.filter(c=>Array.isArray(c?.urls)&&c.urls.every(publicUrl))
if(!publicUrl(store.last))delete store.last
if(typeof store.theme!=='string')delete store.theme
if(!Number.isFinite(store.zoom)||store.zoom<25||store.zoom>500)store.zoom=100
function save(){
  try{appStorage.polymir=JSON.stringify(store)}
  catch{toast('Не удалось сохранить изменения. Освободите место в профиле.');return false}
  queuePublish();rememberArtwork();return true
}
let tabs=[],current,serial=0,locked=false,toastTimer,artTimer,menu=''
const send=(type,extra={})=>{
  const msg={type,id:current?.id,privateTab:!!current?.secret,vault:menu==='vault',...extra}
  if(mobile)Android.send(JSON.stringify(msg))
  else desktop.send(msg)
}
body.classList.toggle('mobile',mobile)
$('#left').innerHTML=btn('drawer','panel-left','Вкладки')+btn('back','arrow-left','Назад')+(mobile?btn('new','plus','Новая вкладка'):btn('forward','arrow-right','Вперёд')+btn('reload','rotate-cw','Обновить'))
$('#right').innerHTML=btn('protection','shield-check','Защита')+btn('bookmark','bookmark','Закладка')+(mobile?btn('reload','rotate-cw','Обновить'):btn('zen','scan','Во весь экран · F11'))+btn('settings','settings-2','Настройки')
$('#window').innerHTML=btn('min','minus','Свернуть')+btn('max','square','Развернуть')+btn('quit','x','Закрыть')
$('#query span').innerHTML=icon('search')
$('#query button').innerHTML=icon('arrow-up-right')
$('#brand').innerHTML=icon('logo')+'POLYMIR'
$('#tools').innerHTML=row('private','hat-glasses','Приватная вкладка')+row('library','library','Библиотека')+row('settings','settings-2','Настройки')
$('#right').insertAdjacentHTML('beforeend',btn('more','ellipsis','Инструменты'))
function clock(){
  const now=new Date()
  $('#clock').textContent=now.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})
  const d=now.toLocaleDateString('ru',{weekday:'long',day:'numeric',month:'long'})
  $('#date').textContent=d[0].toUpperCase()+d.slice(1)
}
clock();setInterval(clock,10000)
function paint(){
  const canvas=$('canvas')
  if(canvas.clientWidth&&canvas.clientHeight)artwork(canvas,store.dim?.48:1)
}
function toast(s){
  clearTimeout(toastTimer)
  $('#toast').textContent=s;$('#toast').hidden=false
  toastTimer=setTimeout(()=>$('#toast').hidden=true,2400)
}
function layout(){
  const r=$('#surface').getBoundingClientRect()
  const fly=window.ignis&&$('article').classList.contains('fly')&&!$('#overlay').hidden
  const hidden=!current?.url||current.error||(menu&&!fly)||(mobile&&body.classList.contains('open'))
  const left=body.classList.contains('open')&&!mobile&&!body.classList.contains('zen')?Math.max(r.left,263):r.left
  const rect={x:Math.round(left),y:Math.round(r.top),width:Math.round(r.right-left),height:Math.round(r.height)}
  const bounds=splitLayout(hidden||rect.width<12||rect.height<1?null:rect)
  if(window.ignis && !$('#addressHints').hidden)bounds.cut=$('#addressHints').getBoundingClientRect().toJSON()
  if(fly)bounds.cut=$('article').getBoundingClientRect().toJSON()
  send('layout',bounds)
}
function drawer(on){
  if(window.ignis)return layout()
  if(on&&!mobile&&current?.url&&store.preview!==false)send('preview')
  body.classList.toggle('pin',!!store.pin&&!mobile)
  body.classList.toggle('open',on||!!store.pin&&!mobile)
  layout()
}
function preview(t){
  $('#peek').innerHTML=t?.preview&&!t.secret&&store.preview!==false?'<img alt="" src="'+t.preview+'"><span>'+esc(t.title||t.url)+'</span>':''
}
function renderTabs(){
  if(window.ignis)return topTabs()
  $('#head').innerHTML=row('drawer','logo','POLYMIR')+btn('pin',store.pin?'pin-off':'pin',store.pin?'Открепить':'Закрепить')
  const old=$('.tab.active')?.offsetTop
  $('#work').innerHTML=row('spaces',spaces[space][0],spaces[space][1])
  $('#tabs').innerHTML=localTabs().map(t=>'<div class="tab '+(current===t?'active':'')+'" data-id="'+t.id+'">'+row('select:'+t.id,t.secret?'hat-glasses':t.url?'globe':'house',t.secret?'Приватная вкладка':t.title||t.url||'Стартовая',!t.secret&&t.url,t)+(t.sleep?'<em class="asleep">'+icon('moon')+'</em>':'')+
    (t.audio||t.muted?btn('mute:'+t.id,t.muted?'volume-x':'volume-2','Звук'):'')+btn('close:'+t.id,'x','Закрыть вкладку')+'</div>').join('')+row('new','plus','Новая вкладка')
  const active=$('.tab.active')
  if(active&&old!=null&&old!==active.offsetTop&&store.motion)active.animate([{transform:'translateY('+(old-active.offsetTop)+'px)'},{transform:'translateY(0)'}],{duration:225,easing:'ease-out',pseudoElement:'::before'})
  island()
}
function render(){
  if(!current.url)refreshQuickIcons()
  rememberSession()
  renderTabs()
  body.classList.toggle('private',!!current.secret)
  if(!window.ignis)$('#left button').innerHTML=icon(current.secret?'hat-glasses':'panel-left')
  $('#brand').innerHTML=icon(current.secret?'hat-glasses':'logo')+(current.secret?'ПРИВАТНО':'POLYMIR')
  $('#search').placeholder=current.secret?'Приватный поиск':'Поиск или адрес'
  $('#url').placeholder=current.secret?'Приватная вкладка':'Поиск или адрес'
  updateShield()
  queuePublish()
  hideHints()
  $('#url').value=current.url
  $('#home').hidden=!!current.url
  $('#error').hidden=!current.error
  if(current.error)$('#error').innerHTML='<h2>Не удалось открыть страницу</h2><p>'+esc(current.error)+'</p>'+btn('reload','rotate-cw','Повторить')
  if(!current.url){
    $('#search').value=''
    $('#recent').innerHTML=!current.secret&&store.recent!==false&&store.last?'<button data-a="resume">'+icon('history')+'<span>Продолжить · '+esc(new URL(store.last).hostname)+'</span>'+icon('arrow-up-right')+'</button>':''
    requestAnimationFrame(paint)
  }
  preview(current);layout()
}
function select(t){
  if(!t)return
  if(current!==t){endSplit();endFind()}
  if(current)current.used=Date.now()
  if(current?.url&&t!==current&&store.preview!==false)send('preview')
  space=t.space;current=t;t.used=Date.now()
  if(t.sleep){t.sleep=false;go(t.url)}else render()
  $('.tab.active')?.scrollIntoView({block:'nearest'})
}
function add(url='',secret=false){
  if(secret&&!canPrivate)return toast('Обновите Android System WebView для приватных вкладок')
  const t={id:++serial,url:'',title:'',secret,space}
  tabs.push(t);select(t)
  if(url)go(url)
}
function remove(t){
  const index=tabs.indexOf(t)
  if(index<0)return
  const position=t===current&&locked&&!mobile?localTabs().indexOf(t):-1
  if(!t.secret&&t.url){closed.unshift({url:t.url,space:t.space});closed.length=Math.min(30,closed.length)}
  if(t===side||t===current)endSplit()
  send('drop',{id:t.id});tabs.splice(index,1)
  queuePublish()
  if(t===current){
    current=null
    const remaining=localTabs()
    if(remaining.length)select(remaining[position]||remaining.at(-1))
    else add()
  }
  else{rememberSession();renderTabs()}
}
function go(value){
  endFind()
  const text=value.trim()
  if(!text)return
  let url
  try{
    const raw=/^https?:\/\//i.test(text)?text:/^(localhost|[^\s/]+\.[^\s/]+)(:\d+)?([/?#]|$)/i.test(text)&&!text.includes('://')?'https://'+text:(engines[store.engine]||engines.Google)+encodeURIComponent(text)
    url=new URL(raw)
    if(url.username||url.password)throw Error()
  }catch{return toast('Проверьте адрес')}
  Object.assign(current,{url:url.href,title:url.hostname,loading:true,error:'',preview:null,progress:0})
  send('go',{url:url.href,secret:current.secret});render()
}
function closePanel(){
  dismissShare()
  if(menu==='vault')lockVault()
  menu='';$('#overlay').hidden=true;$('article').className='';$('article').replaceChildren();locked=false;drawer(false)
}
function panel(name){
  if(name==='caps'||name==='marks')library(name)
  else settings('general')
}
function act(key,url){
  const [a,v]=key.split(':'),i=Number(v),t=tabs.find(x=>x.id===i)||current
  if(a==='escape'&&quickDrag){finishQuickDrag(false);return}
  if(menu==='cards'&&a==='close'){
    if(t.id===i||!v)remove(t)
    drawOverview()
    return
  }
  if(window.ignis&&desktopAction(a,v))return
  if(quickAction(a,v)||libraryAction(a,v)||featureAction(a,v,url))return
  if(settingAction(a,v))return
  if(a==='drawer'){locked=!locked;drawer(locked);return}
  if(a==='pin'){store.pin=!store.pin;save();locked=false;drawer(false);renderTabs();return}
  if(a==='escape'){
    if(menu||locked){closePanel();return}
    if(!mobile)send('exitFullscreen')
    return
  }
  if(a==='back'&&(menu||locked)){closePanel();return}
  if(!(a==='close'&&locked&&!menu&&!mobile))closePanel()
  switch(a){
    case 'back':if(!current.url&&localTabs().length>1)remove(current);else send('back');break
    case 'home':endSplit();endFind();send('drop');Object.assign(current,{title:'',url:'',preview:null,error:'',loading:false,playing:false,logged:null,audio:false,muted:false});render();break
    case 'reload':current.error='';$('#error').hidden=true;layout();send(a);break
    case 'new':add();$('#search').focus();break
    case 'private':add('',true);$('#search').focus();break
    case 'privatePopup':add(url,true);break
    case 'popup':add(url);break
    case 'select':select(t);break
    case 'close':remove(t);break
    case 'next':case 'prev':{const group=localTabs();select(group[(group.indexOf(current)+(a==='next'?1:-1)+group.length)%group.length]);break}
    case 'address':
      if(body.classList.contains('zen')){
        send('exitFullscreen')
        body.classList.remove('zen')
      }
      send('focus');$('#url').focus();$('#url').select();break
    case 'submit':go($('#search').value);break
    case 'resume':go(store.last);break
    case 'link':if(quickLinks()[i])go(quickLinks()[i].url);break
    case 'clear':delete store.last;save();$('#recent').innerHTML='';break
    case 'zen':send('zen');break
    case 'light':store.dim=!store.dim;save();paint();break
    case 'settings':case 'marks':case 'caps':panel(a);break
    case 'bookmark':
      if(current.secret)return toast('Приватные страницы не сохраняются')
      if(!current.url)return panel('marks')
      if(!store.marks.some(m=>m.url===current.url))store.marks.push({id:uid(),title:current.title||current.url,url:current.url})
      save();toast('В закладках');break
    case 'mark':go(store.marks[i].url);break
    case 'delete':store.removed.push(store.marks[i].id);store.marks.splice(i,1);save();panel('marks');break
    case 'pack':{
      const urls=localTabs().filter(x=>!x.secret).map(x=>x.url).filter(Boolean)
      if(!urls.length)return toast('Нет обычных вкладок с сайтами')
      store.caps.unshift({name:new URL(urls[0]).hostname+' · '+new Date().toLocaleDateString('ru'),urls})
      save();localTabs().filter(x=>!x.secret).forEach(x=>send('drop',{id:x.id}));tabs=tabs.filter(x=>x.secret||x.space!==space);current=null;add();toast('Капсула сохранена');break
    }
    case 'restore':store.caps[i].urls.forEach(u=>add(u));break
    default:send(a,{id:t.id})
  }
}
window.update=d=>{
  if(!d||typeof d!=='object'||shareUpdate(d))return
  if(window.ignis&&extensionUpdate(d))return
  if(window.smoke&&'passwordCheck' in d){window.promptCheck=d.passwordCheck;return}
  if('suggest' in d){receiveHints(d);return}
  if(d.pageClick)hideHints()
  if(window.ignis&&d.pageClick&&$('article.fly'))return closePanel()
  if(window.ignis&&d.endSharing){if(sharingId===d.endSharing)shareUpdate({sharing:null});return}
  if(d.pageClick){dismissDrawer();return}
  if('fullscreen' in d){
    body.classList.toggle('zen',d.fullscreen||d.htmlFullscreen)
    body.classList.toggle('htmlFullscreen',d.htmlFullscreen)
    layout();return
  }
  if('quickAsset' in d)return quickResponse(d)
  if('favicon' in d)return receiveIcon(d)
  if(featureUpdate(d))return
  if(settingUpdate(d))return
  if(d.action)return act(d.action,d.url)
  if(d.download)return toast(d.download)
  const t=tabs.find(x=>x.id===d.id)
  if(!t||!t.url||t.sleep)return
  if(window.ignis&&d.preview){shrinkPreview(t,d.preview);return}
  if(d.url&&d.url!==t.url)t.preview=null
  Object.assign(t,d)
  if(!t.secret&&(d.url||d.title))rememberSession()
  if(d.url&&!t.secret&&!t.loading&&!t.error&&t.logged!==d.url)recordVisit(t)
  if(d.playing===true&&store.autoCinema&&!mobile&&!t.cinema)send('cinema',{id:t.id})
  if(d.url&&!d.loading&&t.resume&&t.url===t.resume.url){
    const r=t.resume;t.resume=null
    setTimeout(()=>send('resumePosition',{id:t.id,url:r.url,value:r.progress}),650)
  }
  if(window.ignis&&d.url&&!d.loading&&!t.secret)tabIcon(t)
  if(d.preview){if(menu==='cards')drawOverview();if(t===current)preview(t);return}
  if(current===t){
    if(d.url&&document.activeElement!==$('#url'))$('#url').value=d.url
    if(d.url&&!t.secret&&!t.loading&&!t.error&&store.recent!==false&&store.last!==d.url){store.last=d.url;save()}
    if('error' in d)render()
  }
  renderTabs();updateShield();queuePublish()
}
function dismissDrawer(){
  if(!mobile&&locked&&!store.pin&&!menu){
    locked=false
    drawer(false)
  }
}
document.addEventListener('click',e=>{
  if(!e.target.closest('nav,[data-a="drawer"]'))dismissDrawer()
},true)
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]')
  if(b&&mobile&&store.haptic)send('haptic')
  if(b)act(b.dataset.a)
  else if(!window.ignis&&!mobile&&!store.pin&&!e.target.closest('.tab')&&e.target.closest('nav'))act('drawer')
  else if(e.target===$('#overlay')||(!e.target.closest('nav')&&locked&&!menu))closePanel()
})
for(const field of [$('#url'),$('#search')]){
  field.onfocus=()=>field.select()
  field.onkeydown=e=>{if(e.key==='Enter'){field.blur();closePanel();go(field.value)}}
}
$('#url').onblur=()=>setTimeout(()=>{if(document.activeElement!==$('#url'))$('#url').value=current.url},50)
$('#tabs').onpointerover=e=>{
  if(!body.classList.contains('open'))return
  const t=tabs.find(x=>x.id===Number(e.target.closest('.tab')?.dataset.id))
  if(t)preview(t)
}
new ResizeObserver(()=>{layout();clearTimeout(artTimer);artTimer=setTimeout(paint,140)}).observe($('#surface'))
initZen()
if(window.ignis)initDesktop()
if(!mobile)desktop.listen(window.update)
initSettings();initFeatures();restoreArtwork();drawQuick();restoreSession();drawer(false)
