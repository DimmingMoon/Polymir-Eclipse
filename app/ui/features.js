'use strict'
const spaces=[['layers','Личное'],['briefcase','Работа'],['gamepad-2','Отдых']]
let space=0,side=null,peekMode=false,guard=false,closed=[],visits=[],files=[],focusedMedia,ratio=.5
const localTabs=()=>tabs.filter(t=>t.space===space)
const tool=(a,n,s)=>'<button data-a="'+a+'">'+icon(n)+'<span>'+esc(s)+'</span></button>'
function popup(title,html,name='more'){
  closePanel();menu=name
  $('article').className='box'
  $('article').innerHTML='<div><h2>'+esc(title)+'</h2>'+btn('escape','x','Закрыть')+'</div>'+html
  $('#overlay').hidden=false;layout()
}
function applyLook(){
  for(const [key,val] of Object.entries({theme:'Затмение',corners:14,density:'Обычный',glass:'Средняя',history:true,haptic:true}))store[key]??=val
  applyZen()
  body.classList.toggle('marble',store.theme==='Мрамор')
  body.classList.toggle('amoled',store.theme==='AMOLED')
  if(!body.dataset.scene)$('#theme').textContent=store.wall?'МОИ ОБОИ':store.theme.toUpperCase()
  body.style.setProperty('--curve',store.corners+'px')
  body.style.setProperty('--scale',({'Компактный':38,'Обычный':44,'Крупный':51})[store.density]+'px')
  body.style.setProperty('--glass',({'Нет':'100%','Средняя':'92%','Высокая':'78%'})[store.glass])
  body.classList.toggle('wallpaper',!!store.wall)
  $('#home').style.backgroundImage=store.wall?'linear-gradient(#0005,#0006),url('+store.wall+')':''
}
function recordVisit(t){
  if(!publicUrl(t.url))return
  t.logged=t.url;rememberArtwork()
  if(!store.history)return
  visits=[{url:t.url,title:t.title||t.url,when:Date.now()},...visits.filter(x=>x.url!==t.url)].slice(0,600)
  while(visits.length){
    try{appStorage.visits=JSON.stringify(visits);break}catch{visits.pop()}
  }
}
function drawFiles(){
  if(!$('#transfers'))return
  const q=$('#filter').value.toLowerCase().trim()
  $('.shelfNav [aria-current=true] small').textContent=files.length
  $('#transfers').innerHTML=files.map((f,i)=>{
    if(!String(f.name).toLowerCase().includes(q))return ''
    const live=['progressing','paused'].includes(f.state)
    const status=({completed:'Готово',interrupted:'Прервано',cancelled:'Отменено',paused:'Пауза',progressing:'Загружается'})[f.state]
    return '<div class="entry">'+icon('file-down')+'<span>'+esc(f.name)+'<small>'+status+' · '+((f.bytes||0)/1048576).toFixed(2)+' МБ'+(live&&f.size>0?' из '+(f.size/1048576).toFixed(2)+' МБ · '+Math.floor(100*f.bytes/f.size)+'%':'')+'</small>'+(live?'<progress max="'+Math.max(f.size,1)+'" value="'+f.bytes+'"></progress>':'')+'</span>'+
      (live?((mobile?'':btn('pause:'+i,f.state==='paused'?'play':'pause','Пауза или продолжение'))+btn('cancel:'+i,'x','Отменить')):(f.path&&f.state==='completed'?(window.ignis?btn('openFile:'+i,'arrow-up-right','Открыть файл'):'')+btn('reveal:'+i,'folder-open','Показать в папке'):''))+'</div>'
  }).join('')||quiet('download',q?'Совпадений нет':'Загрузок пока нет',q?'Попробуйте другое название.':'Ход загрузки и готовые файлы появятся здесь.')
}
function island(){
  const f=files.find(x=>x.state==='progressing')
  const media=tabs.find(t=>t.playing||t.audio)||tabs.find(t=>t.id===focusedMedia)
  if(media)focusedMedia=media.id
  $('#island').innerHTML=(f?tool('downloads','download',f.size>0?Math.floor(f.bytes*100/f.size)+'%':'…'):'')+
    (!mobile&&media?btn('player',media.playing?'audio-lines':'music','Проигрыватель'):'')
}
function endFind(){
  if(!$('#findbar').hidden){send('findText',{text:''});$('#findbar').hidden=true;layout()}
}
function findBar(){
  if(!current.url)return toast('Откройте страницу')
  const bar=$('#findbar')
  bar.hidden=false
  bar.innerHTML=icon('search')+'<input id="needle" placeholder="Найти на странице" aria-label="Поиск по странице"><small id="found"></small>'+btn('priorHit','arrow-up','Предыдущее')+btn('nextHit','arrow-down','Следующее')+btn('endFind','x','Закрыть')
  const f=$('#needle');f.oninput=()=>{send('findText',{text:f.value});$('#found').textContent=''}
  f.onkeydown=e=>{if(e.key==='Enter')act(e.shiftKey?'priorHit':'nextHit')}
  send('focus');f.focus();layout()
}
function endSplit(){
  side=null;peekMode=false;$('#splitbar').hidden=true
}
function splitLayout(rect){
  if(!rect||!side||mobile||!current?.url)return {rect}
  if(body.classList.contains('htmlFullscreen'))return {rect,other:side.id}
  const width=Math.floor((rect.width-6)*ratio)
  return {rect:{...rect,width},other:side.id,otherRect:{...rect,x:rect.x+width+6,width:rect.width-width-6}}
}
function split(t,peek=false){
  if(!t||!current.url||t===current)return toast('Выберите другую вкладку с сайтом')
  if(t.sleep){t.sleep=false;send('go',{id:t.id,url:t.url,secret:t.secret})}
  side=t;peekMode=peek
  $('#splitbar').hidden=false
  $('#splitbar').innerHTML=icon('columns-2')+'<span id="otherTitle"></span><input type="range" min="25" max="75" value="'+ratio*100+'" aria-label="Ширина левой страницы">'+btn('swap','arrow-left-right','Поменять местами')+btn('endSplit','x',peek?'Закрыть просмотр':'Выйти из разделения')
  $('#otherTitle').textContent=(peek?'Просмотр · ':'Справа · ')+t.url
  $('#splitbar input').oninput=e=>{ratio=+e.target.value/100;layout()}
  layout()
}
function showTabs(){
  if(current.url&&!current.secret&&store.preview)send('preview')
  popup('Вкладки','<section class="tabTools"><label>'+icon('search')+
    '<input type="search" id="tabFilter" placeholder="Поиск по названию или адресу" aria-label="Поиск по вкладкам"></label>'+
    tool('new','plus','Новая вкладка')+'</section><section id="tabGrid"></section>','cards')
  $('article').classList.add('tabOverview')
  const count=localTabs().length
  $('article').classList.toggle('compact',count<=2||count===4)
  $('#tabFilter').oninput=()=>drawOverview()
  $('#tabFilter').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing)$('#tabGrid .pickTab')?.click()
  }
  drawOverview()
  if(!mobile)$('#tabFilter').focus()
}
function drawOverview(){
  const q=$('#tabFilter').value.trim().toLowerCase()
  const list=localTabs()
  $('.tabOverview h2').innerHTML='Вкладки <small>'+esc(spaces[space][1])+' · '+list.length+'</small>'
  $('#tabGrid').innerHTML=list.map(t=>{
    const title=t.secret?'Приватная вкладка':t.title||(t.url?new URL(t.url).hostname:'Новая вкладка')
    const host=t.secret?'Приватный режим':t.url?new URL(t.url).host:store.theme
    if(![title,host,t.secret?'':t.url].join(' ').toLowerCase().includes(q))return ''
    const badge=t.secret?icon('hat-glasses'):t.url?siteIcon(t.url,'globe',t):icon('house')
    const shot=!t.secret&&store.preview&&t.preview
    const visual=shot?'<img class="snapshot" alt="" src="'+esc(shot)+'">':'<i>'+badge+'</i>'
    return '<section class="tabTile" data-current="'+(t===current)+'">'+
      '<button class="pickTab" aria-current="'+(t===current)+'" data-a="select:'+t.id+'" title="'+esc(title)+'">'+
      '<span class="tabImage'+(!t.secret&&!t.url?' startImage':'')+'">'+visual+'</span>'+
      '<span class="tabInfo"><strong>'+esc(title)+'</strong><small>'+esc(host)+'</small></span></button>'+
      (t===current?'<span class="currentFlag">Активна</span>':'')+
      btn('close:'+t.id,'x','Закрыть вкладку «'+title+'»')+'</section>'
  }).join('')||'<p>В этом пространстве нет подходящих вкладок.</p>'
}
function optionsMenu(){
  const items=[['overview','grid-2x2','Вкладки'],['find','search','Найти на странице'],['translate','languages','Перевести на русский'],['reopen','corner-up-left','Вернуть вкладку'],
    ...(!mobile?[['split','columns-2','Два сайта рядом'],['cinema','clapperboard','Кинотеатр'],['player','music','Проигрыватель'],['nap','moon','Усыпить фоновые']]:[]),...shelves]
  if(window.ignis)return toolMenu(items)
  popup('Инструменты','<section class="actiongrid">'+items.map(x=>tool(...x)).join('')+'</section>')
}
function suspend(auto){
  let count=0
  for(const t of tabs){
    if(window.ignis&&activeDownload(t.id))continue
    if(t.id===sharingId||t.id===sharedSourceId||t===side||t===current||t.sleep||!t.url||t.secret||t.audio||t.playing||t.loading||auto&&Date.now()-t.used<1200000)continue
    send('drop',{id:t.id});t.sleep=true;t.preview=null;count++
  }
  renderTabs()
  if(!auto)toast('Усыплено вкладок · '+count)
}
async function picked(kind,data){
  try{
    if(kind==='wall'){
      const img=new Image()
      img.src='data:image/png;base64,'+data
      await img.decode()
      const c=document.createElement('canvas'),s=Math.min(1,1600/Math.max(img.width,img.height))
      c.width=img.width*s;c.height=img.height*s;c.getContext('2d').drawImage(img,0,0,c.width,c.height)
      store.wall=c.toDataURL('image/jpeg',.78);save();applyLook();closePanel();return
    }
    const node=new DOMParser().parseFromString(data,'text/html')
    const urls=new Set(store.marks.map(m=>m.url)),list=[]
    for(const a of node.querySelectorAll('a[href]')){
      const url=a.getAttribute('href')
      if(publicUrl(url)&&!urls.has(url)&&list.length<1000){
        list.push({url,title:(a.textContent.trim()||url).slice(0,160),id:uid()});urls.add(url)
      }
    }
    if(!list.length){library('import');return toast('Новых закладок нет')}
    library('import','<section class="review"><strong>Новых закладок · '+list.length+'</strong><p>Если включена синхронизация, закладки появятся и на другом устройстве.</p><section>'+list.map((m,i)=>'<label><input type="checkbox" checked value="'+i+'"><span>'+esc(m.title)+'<small>'+esc(new URL(m.url).host)+'</small></span></label>').join('')+'</section><button id="acceptImport">Добавить выбранные</button></section>')
    $('#acceptImport').onclick=()=>{
      const before=store.marks,seen=new Set(before.map(m=>m.url))
      const chosen=[...document.querySelectorAll('.review input:checked')].map(b=>list[+b.value]).filter(m=>!seen.has(m.url))
      if(!chosen.length)return toast('Выберите новые закладки')
      store.marks=before.concat(chosen)
      if(!save()){store.marks=before;return}
      library('marks');toast('Добавлено · '+chosen.length)
    }
  }catch{if(kind==='wall')delete store.wall;toast('Не удалось прочитать файл')}
}
function featureUpdate(d){
  if(d.manifest){acceptRelease(d);return true}
  if(d.releaseStatus){releaseStatus(d.releaseStatus);return true}
  if(vaultUpdate(d))return true
  if(d.picked){picked(d.picked,d.data);return true}
  if(d.scanResult){
    if($('#pairCode')&&/^([0-9.]+) [\w-]{22}$/.test(d.scanResult)){$('#pairCode').value=d.scanResult;toast('Код прочитан. Нажмите «Подключиться».')}
    else toast('Это не код Polymir')
    return true
  }
  if('guard' in d){guard=d.guard;if(menu==='settings'&&section==='protection')settings(section);return true}
  if(d.filterAt){store.filterAt=d.filterAt;save();toast('Фильтр обновлён');if(menu==='settings')settings(section)}
  if(d.transfer){
    const f=d.transfer,index=files.findIndex(x=>x.key===f.key)
    if(index<0)files.unshift(f);else files[index]=f
    files=files.slice(0,100)
    if(!mobile&&f.state!=='progressing')try{appStorage.files=JSON.stringify(files)}catch{toast('Журнал загрузок не сохранён')}
    drawFiles();island();if(window.ignis)transferChanged(f,index);return true
  }
  if('found' in d){if($('#found')&&current.id===d.id)$('#found').textContent=(d.found?d.index:0)+' / '+d.found;return true}
  const t=tabs.find(x=>x.id===d.id)
  if(d.urlAt){if(t&&!t.secret&&t.url===d.urlAt)t.progress=d.progress;return true}
  if(t&&side===t&&d.url&&$('#otherTitle'))$('#otherTitle').textContent='Справа · '+d.url
  return false
}
function featureAction(a,v,url){
  if(releaseAction(a))return true
  const i=+v
  if((a==='escape'||a==='back')&&!menu&&!locked&&!$('#findbar').hidden){endFind();return true}
  if(a==='escape'&&side&&!menu&&!body.classList.contains('zen')){act('endSplit');return true}
  if(menu==='vault'&&['settings','protection','section'].includes(a))closePanel()
  switch(a){
    case 'more':optionsMenu();break
    case 'overview':showTabs();break
    case 'spaces':if(window.ignis){spaceMenu();break}popup('Пространства',spaces.map(([n,s],j)=>tool('space:'+j,n,s+' · '+tabs.filter(t=>t.space===j).length)).join('')+'<p>Группы вкладок используют общие закладки и обычные сеансы сайтов.</p>');break
    case 'space':closePanel();space=i;{const t=localTabs().sort((x,y)=>y.used-x.used)[0];if(t)select(t);else add()}break
    case 'visit':closePanel();add(visits[i].url);break
    case 'erase':popup('Очистить историю?', '<p>Удалить историю и последний адрес на этом устройстве?</p>'+tool('eraseYes','trash-2','Удалить'));break
    case 'eraseYes':visits=[];closed=[];appStorage.removeItem('visits');delete store.last;save();render();appStorage.removeItem('siteIcons');artworkCache.clear();library('history');break
    case 'reopen':{closePanel();const t=closed.shift();if(t){space=t.space;add(t.url)}else toast('Нет закрытых вкладок');break}
    case 'downloadsDir':send(a);break
    case 'reveal':send(a,{path:files[i].path});break
    case 'pause':case 'cancel':send('transfer',{key:files[i].key,op:a==='pause'&&files[i].state==='paused'?'resume':a});if(mobile&&a==='cancel'){files.splice(i,1);drawFiles();island()}break
    case 'lookup':closePanel();add();go(engines[store.engine]+encodeURIComponent(url));break
    case 'translate':
      if(current.secret||!current.url)return toast('Откройте обычную страницу')
      popup('Перевести страницу?','<p>Google Переводчик получит адрес страницы '+esc(hostname())+'. Не отправляйте ссылки на личные документы.</p>'+tool('translateOK','languages','Открыть перевод'));break
    case 'translateOK':if(!current.secret&&current.url){closePanel();add('https://translate.google.com/translate?sl=auto&tl=ru&u='+encodeURIComponent(current.url))}break
    case 'find':closePanel();findBar();break
    case 'priorHit':case 'nextHit':send('findText',{text:$('#needle').value,next:true,prev:a==='priorHit'});break
    case 'endFind':endFind();break
    case 'split':{
      const options=localTabs().filter(t=>t!==current&&t.url&&!t.secret)
      if(current.secret||!current.url||!options.length)return toast('Откройте два обычных сайта в одном пространстве')
      popup('Открыть справа',options.map(t=>tool('pairTab:'+t.id,'columns-2',t.title||t.url)).join(''));break
    }
    case 'pairTab':closePanel();split(tabs.find(t=>t.id===i));break
    case 'peek':{
      if(!publicUrl(url)||!current.url||current.secret)break
      const t={id:++serial,url,title:new URL(url).hostname,space,used:Date.now(),secret:false,peek:true}
      tabs.push(t);send('go',{id:t.id,url});renderTabs();split(t,true);break
    }
    case 'endSplit':{const t=side,p=peekMode;endSplit();if(p&&t)remove(t);layout();break}
    case 'swap':{const t=side,old=current;select(t);split(old);break}
    case 'cinema':closePanel();if(current.url)send('cinema');else toast('Откройте страницу с видео');break
    case 'nap':popup('Усыпить фоновые вкладки?','<p>Несохранённые данные могут потеряться. При открытии сайт загрузится заново.</p>'+tool('sleepNow','moon','Усыпить'));break
    case 'sleepNow':closePanel();suspend(false);break
    case 'player':{
      const list=tabs.filter(t=>t.playing||t.audio||t.id===focusedMedia)
      popup('Проигрыватель',list.map(t=>'<div class="entry">'+btn('media:'+t.id,t.playing?'pause':'play','Воспроизведение')+'<span>'+esc(t.secret?'Приватная вкладка':t.title)+'</span>'+btn('sound:'+t.id,t.muted?'volume-x':'volume-2','Звук')+'</div>').join('')||'<p>Запустите музыку или видео на сайте.</p>','player');break
    }
    case 'media':case 'sound':send(a==='media'?'media':'mute',{id:i});setTimeout(()=>{if(menu==='player')act('player')},400);break
    case 'wall':if(store.wall){delete store.wall;save();applyLook();settings('look')}else send('file',{kind:'wall'});break
    case 'guard':send('guard',{enable:!guard});break
    case 'scan':send('scan');break
    case 'filterUpdate':send(a);toast('Получение списка…');break
    case 'vault':openVault();break
    default:return false
  }
  return true
}
function initFeatures(){
  visits=readLocal('visits',[]).filter(m=>publicUrl(m?.url))
  if(!mobile)files=readLocal('files',[]).filter(f=>f&&typeof f==='object').map(f=>f.state==='progressing'||f.state==='paused'?{...f,state:'interrupted'}:f)
  if(mobile)send('guardState')
  const refresh=()=>{
    if(store.autoFilter&&Date.now()-(store.filterAt||0)>86400000)send('filterUpdate')
    if(store.autoCheck&&Date.now()-(store.checked||0)>86400000)checkReleases()
  }
  refresh();setInterval(refresh,3600000)
  setInterval(()=>{if(store.sleep&&!mobile)suspend(true)},60000)
  setInterval(()=>{
    if(mobile&&menu==='downloads')send('listDownloads')
    if(!mobile&&connection.code&&current?.url&&!current.secret){send('position',{url:current.url});queuePublish()}
  },2500)
  let start
  $('header').addEventListener('touchstart',e=>{start=e.touches[0].clientX},{passive:true})
  $('header').addEventListener('touchend',e=>{const diff=e.changedTouches[0].clientX-start;if(Math.abs(diff)>72)act(diff>0?'prev':'next')},{passive:true})
  $('#home').onpointermove=e=>{
    if(!store.motion||mobile)return
    const r=e.currentTarget.getBoundingClientRect()
    $('#glow').style.transform='translate('+((e.clientX-r.left)/r.width-.5)*34+'px,'+((e.clientY-r.top)/r.height-.5)*25+'px)'
  }
}
