'use strict'
const artworkCache=new Map()
function validIcon(data){
  return typeof data==='string'&&data.length<=16000&&/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(data)
}
function restoreArtwork(){
  for(const entry of readLocal('siteIcons',[])){
    if(Array.isArray(entry)&&publicUrl(entry[0])&&validIcon(entry[1]))artworkCache.set(entry[0],entry[1])
  }
}
let artworkTimer
function rememberArtwork(){
  clearTimeout(artworkTimer)
  artworkTimer=setTimeout(()=>{
    const saved=new Set([...visits,...store.marks].map(x=>new URL(x.url).origin))
    for(const link of quickLinks())saved.add(new URL(link.url).origin)
    for(const c of store.caps)for(const url of c.urls)saved.add(new URL(url).origin)
    const icons=[...artworkCache].filter(([key])=>saved.has(key)).slice(-90)
    try{
      while(JSON.stringify(icons).length>230000)icons.shift()
      if(icons.length)localStorage.siteIcons=JSON.stringify(icons)
      else localStorage.removeItem('siteIcons')
    }catch{localStorage.removeItem('siteIcons')}
  },450)
}
const shelves=[
  ['history','history','История'],['downloads','download','Загрузки'],['marks','bookmark','Закладки'],
  ['caps','archive','Капсулы'],['vault','key-round','Сейф паролей'],['import','upload','Импорт закладок']
]
function siteIcon(url,fallback='globe',tab){
  const origin=new URL(url).origin
  const img=tab?.imageOrigin===origin?tab.siteImage:artworkCache.get(origin)
  return img?'<img class="siteIcon" alt="" src="'+img+'">':icon(fallback)
}
function receiveIcon({id,iconUrl,favicon}){
  const t=tabs.find(x=>x.id===id)
  if(!t||t.secret||!publicUrl(t.url)||!publicUrl(iconUrl)||new URL(t.url).origin!==new URL(iconUrl).origin||
     !validIcon(favicon))return
  const origin=new URL(iconUrl).origin
  if(t.imageOrigin===origin&&t.siteImage===favicon)return
  t.imageOrigin=origin;t.siteImage=favicon
  artworkCache.set(origin,favicon);rememberArtwork()
  if(quickLinks().some(link=>new URL(link.url).origin===origin))paintQuickIcons()
  if(artworkCache.size>250)artworkCache.delete(artworkCache.keys().next().value)
  renderTabs()
  if(['history','marks'].includes(menu))drawShelf()
}
const quiet=(name,title,copy)=>'<section class="quiet">'+icon(name)+'<strong>'+esc(title)+'</strong><p>'+esc(copy)+'</p></section>'
function library(name,content){
  const counts=[visits.length,files.length,store.marks.length,store.caps.length]
  const sectionName=shelves.find(x=>x[0]===name)[2]
  closePanel();menu=name
  const shell=$('article')
  shell.className='box library'
  const controls={
    history:tool('reopen','corner-up-left','Вернуть вкладку')+btn('erase','trash-2','Очистить историю'),
    downloads:tool('downloadsDir','folder-open','Папка загрузок'),
    marks:tool('import','upload','Импорт'),
    caps:tool('pack','archive','Собрать вкладки')
  }
  shell.innerHTML='<section class="shelfNav"><strong>'+icon('library')+'Библиотека</strong><section>'+
    shelves.map(([key,n,text],i)=>'<button data-a="'+key+'" aria-current="'+(key===name)+'">'+icon(n)+'<span>'+text+'</span>'+(counts[i]!=null?'<small>'+counts[i]+'</small>':'')+'</button>').join('')+
    '</section></section><section class="shelfMain"><section class="shelfHead"><h2>'+sectionName+'</h2>'+btn('escape','x','Закрыть')+'</section>'+
    (controls[name]?'<section class="shelfTools"><label>'+icon('search')+'<input id="filter" type="search" aria-label="Поиск" placeholder="Поиск"></label>'+controls[name]+'</section>':'')+
    '<section id="shelfBody">'+(content||'')+'</section></section>'
  $('#overlay').hidden=false
  $('.shelfNav [aria-current=true]').scrollIntoView({block:'nearest',inline:'nearest'})
  if(controls[name]){
    document.querySelectorAll('.shelfTools button span').forEach(el=>{el.parentElement.title=el.textContent;el.parentElement.setAttribute('aria-label',el.textContent)})
    if(name==='downloads'){
      $('#shelfBody').innerHTML='<section id="transfers"></section>'
      if(mobile)send('listDownloads')
    }
    $('#filter').oninput=drawShelf
    drawShelf()
    if(!mobile)$('#filter').focus()
  }
  if(name==='import'&&!content)$('#shelfBody').innerHTML='<section class="importBox">'+quiet('upload','Перенесите закладки','Экспортируйте закладки другого браузера в HTML. Перед добавлением можно проверить список. Повторы будут пропущены.')+tool('pickMarks','folder-open','Выбрать HTML-файл')+'</section>'
  layout()
}
function drawShelf(){
  if(!$('#shelfBody')||!$('#filter'))return
  if(menu==='downloads')return drawFiles()
  const q=$('#filter').value.toLowerCase().trim()
  const history=menu==='history',caps=menu==='caps'
  const records=history?visits:caps?store.caps:store.marks
  let day='',html=''
  const today=new Date().toLocaleDateString('ru')
  const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1)
  records.forEach((m,i)=>{
    const label=String(caps?m.name:m.title||m.url)
    if(!(label+' '+(caps?m.urls.join(' '):m.url)).toLowerCase().includes(q))return
    const time=new Date(m.when)
    if(history&&time.toLocaleDateString('ru')!==day){
      day=time.toLocaleDateString('ru')
      html+='<h3>'+(day===today?'Сегодня':day===yesterday.toLocaleDateString('ru')?'Вчера':day)+'</h3>'
    }
    if(caps){
      html+='<section class="capsule"><section class="shelfLine">'+icon('archive')+'<input class="capName" data-cap="'+i+'" maxlength="100" aria-label="Название капсулы" value="'+esc(label)+'">'+btn('restore:'+i,'external-link','Открыть все вкладки')+btn('forget:'+i,'trash-2','Удалить капсулу')+'</section><details><summary>Вкладок · '+m.urls.length+'</summary>'+m.urls.map(u=>'<button data-page="'+esc(u)+'">'+siteIcon(u)+'<span>'+esc(u)+'</span></button>').join('')+'</details></section>'
      return
    }
    html+='<section class="shelfLine"><button class="openItem" data-a="'+(history?'visit':'mark')+':'+i+'" title="'+esc(m.url)+'">'+siteIcon(m.url)+'<span>'+esc(label)+'<small>'+esc(new URL(m.url).host)+'</small></span></button>'+
      (history?'<time>'+time.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})+'</time>':btn('editMark:'+i,'settings-2','Изменить закладку'))+
      btn((history?'removeVisit':'delete')+':'+i,'x','Удалить')+'</section>'
  })
  $('#shelfBody').innerHTML=html||(q?quiet('search','Совпадений нет','Попробуйте другое название или адрес.'):
    history?quiet('history','История пуста',store.history?'Здесь появятся посещённые страницы.':'Сохранение истории выключено в настройках.'):
    caps?quiet('archive','Сохраните группу вкладок','«Собрать вкладки» закроет обычные вкладки пространства и сохранит их адреса.'):
    quiet('bookmark','Добавьте первую закладку','Нажмите на значок закладки в адресной строке или импортируйте HTML-файл.'))
  document.querySelectorAll('[data-cap]').forEach(field=>{
    field.onchange=()=>{const c=store.caps[+field.dataset.cap];c.name=field.value.trim()||c.name;field.value=c.name;save()}
    field.onkeydown=e=>{if(e.key==='Enter')field.blur()}
  })
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{closePanel();add(b.dataset.page)})
}
function libraryAction(a,v){
  const i=+v
  switch(a){
    case 'library':case 'history':library('history');break
    case 'downloads':case 'marks':case 'caps':case 'import':library(a);break
    case 'pickMarks':send('file',{kind:'marks'});break
    case 'removeVisit':{
      const [m]=visits.splice(i,1)
      if(!m)break
      if(store.last===m.url){delete store.last;save();$('#recent').innerHTML=''}
      localStorage.visits=JSON.stringify(visits);rememberArtwork()
      $('.shelfNav [aria-current=true] small').textContent=visits.length
      drawShelf();break
    }
    case 'editMark':{
      const m=store.marks[i]
      popup('Изменить закладку','<input id="markName" aria-label="Название" maxlength="160" value="'+esc(m.title)+'"><input id="markLink" aria-label="Адрес" value="'+esc(m.url)+'"><button id="saveMark">Сохранить</button>')
      $('#saveMark').onclick=()=>{
        const url=$('#markLink').value.trim(),title=$('#markName').value.trim()||url
        if(!publicUrl(url))return toast('Укажите адрес с https:// или http://')
        if(store.marks.some(x=>x!==m&&x.url===url))return toast('Этот адрес уже есть')
        if(!store.marks.includes(m))return library('marks')
        store.removed.push(m.id);Object.assign(m,{url,title,id:uid()});save();library('marks')
      }
      break
    }
    case 'forget':{
      const c=store.caps[i]
      popup('Удалить капсулу?','<p>'+esc(c.name)+'</p>'+tool('confirmForget:'+i,'trash-2','Удалить')+tool('caps','arrow-left','Отмена'));break
    }
    case 'confirmForget':store.caps.splice(i,1);save();library('caps');break
    default:return false
  }
  return true
}
