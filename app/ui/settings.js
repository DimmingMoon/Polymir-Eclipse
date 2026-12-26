'use strict'
const engines={
  Google:'https://www.google.com/search?q=',
  Яндекс:'https://ya.ru/search/?text=',
  DuckDuckGo:'https://duckduckgo.com/?q=',
  Bing:'https://www.bing.com/search?q='
}
const groups={
  general:['sliders-horizontal','Основные'],
  look:['palette','Оформление'],
  ...(window.ignis?{extensions:['puzzle','Расширения']}:{}),
  protection:['shield-check','Защита'],
  sync:['monitor-smartphone','Синхронизация'],
  about:['circle-alert','О браузере']
}
let section='general',canPrivate=false,blocked=0,rules=0,connection={},remote=[],lastExchange=0,publisher,initialSync=true
function uid(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
}
function hostname(){
  try{return new URL(current.url).hostname}catch{return ''}
}
function updateShield(){
  const b=$('[data-a="protection"]')
  const on=store.block&&!store.except.includes(hostname())
  b.innerHTML=icon(on?'shield-check':'shield-off')
  b.title=on?'Защита включена':'Защита выключена'
}
function preferences(){
  send('prefs',{prefs:{passwordPrompts:store.passwordPrompts,block:store.block,except:store.except,zoom:store.zoom}})
  $('#clock').hidden=$('#date').hidden=!store.time
  $('#links').hidden=!store.quick
  $('#orbit').style.visibility=store.motion?'visible':'hidden'
  body.classList.toggle('still',!store.motion)
  updateShield()
  applyLook()
}
function initSettings(){
  if(!store.theme || store.theme==='Затмение'&&!store.zenVersion)store.theme='Zen Dark'
  store.zenVersion=1
  const defaults={passwordPrompts:true,live:true,restoreTabs:true,engine:'Google',zoom:100,time:true,quick:true,motion:true,recent:true,preview:true,block:true,except:[],removed:[],pin:false,dim:false}
  for(const [k,v] of Object.entries(defaults))store[k]??=v
  for(const m of store.marks)m.id??=uid()
  save();preferences();send('syncInit')
  if(mobile)setInterval(()=>{if(connection.connected&&!document.hidden)exchange()},15000)
}
function publicUrl(value){
  try{
    const u=new URL(value)
    return typeof value==='string'&&value.length<=8192&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password
  }catch{return false}
}
function snapshot(){
  return {marks:store.marks.filter(m=>publicUrl(m.url)),removed:store.removed,
    tabs:tabs.filter(t=>!t.secret&&publicUrl(t.url)).map(t=>({title:t.title.slice(0,160),url:t.url,progress:t.progress||0}))}
}
function queuePublish(){
  if(mobile)return
  clearTimeout(publisher)
  publisher=setTimeout(()=>send('syncData',{snapshot:snapshot()}),100)
}
function exchange(code){
  send('syncStart',{code,snapshot:snapshot()})
}
function merge(s){
  const validID=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)
  const valid=m=>m&&typeof m.title==='string'&&publicUrl(m.url)
  if(!s||![s.marks,s.tabs,s.removed].every(Array.isArray))return
  const removed=new Set([...store.removed,...s.removed.filter(validID)])
  const merged=new Map()
  for(const m of [...store.marks,...s.marks]){
    if(!valid(m)||!validID(m.id)||removed.has(m.id))continue
    const other=merged.get(m.url)
    if(other){
      if(other.id===m.id)continue
      removed.add(other.id<m.id?m.id:other.id)
      if(other.id<m.id)continue
    }
    merged.set(m.url,{id:m.id,url:m.url,title:m.title.slice(0,160)})
  }
  store.removed=[...removed];store.marks=[...merged.values()]
  remote=s.tabs.filter(valid).slice(0,200).map(m=>({url:m.url,title:m.title.slice(0,160),progress:Math.min(1,Math.max(0,Number(m.progress)||0))}))
  lastExchange=Date.now();save()
  if(menu==='settings'&&section==='sync')settings('sync')
  if(menu==='marks')panel('marks')
}
function settingUpdate(d){
  if(d.notice){toast(d.notice);return true}
  if(d.sync){
    connection=d.sync
    if(mobile&&initialSync&&connection.connected)exchange()
    initialSync=false
    if(menu==='settings'&&section==='sync')settings('sync')
    return true
  }
  if(d.peer){merge(d.peer);return true}
  if('rules' in d||d.blocked){
    rules=d.rules??rules;blocked+=d.blocked||0;canPrivate=d.canPrivate??canPrivate
    if($('#count'))$('#count').textContent=blocked.toLocaleString('ru')
    return true
  }
  return false
}
const commandButton=(a,label,n='chevron-right')=>'<button class="command" data-a="'+a+'">'+icon(n)+esc(label)+'</button>'
const settingRow=(title,sub,content)=>'<section class="opt"><section><strong>'+esc(title)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</section>'+content+'</section>'
const toggle=(key,title,sub='')=>settingRow(title,sub,'<button class="toggle" role="switch" aria-label="'+esc(title)+'" aria-checked="'+!!store[key]+'" data-a="toggle:'+key+'"></button>')
const choose=(key,title,values,sub='')=>settingRow(title,sub,'<select aria-label="'+esc(title)+'" data-pref="'+key+'">'+values.map(x=>'<option value="'+esc(x)+'" '+(store[key]===x?'selected':'')+'>'+esc(x)+(key==='zoom'?' %':'')+'</option>').join('')+'</select>')
const group=(label,content)=>'<h3>'+label+'</h3><section class="options">'+content+'</section>'
function syncPage(){
  let html='',paired=mobile?connection.connected:connection.code
  const badge=connection.error?'Ошибка подключения':lastExchange?'Последний обмен в '+new Date(lastExchange).toLocaleTimeString('ru'):paired?'Ожидание устройства':'Не подключено'
  html+='<section class="syncBanner">'+icon('monitor-smartphone')+'<section><strong>'+badge+'</strong><small>Закладки и обычные вкладки · одна локальная сеть</small></section></section>'
  if(connection.error)html+='<p class="warning">'+esc(connection.error)+'</p>'
  if(!paired){
    html+='<p>При подключении объединятся закладки, включая последующие удаления. Адреса и названия обычных вкладок станут видны на втором устройстве. Пароли, cookies и приватные вкладки не передаются.</p>'
    if(mobile){
      html+=commandButton('scan','Сканировать QR','scan-line')+'<label>Код с ПК<input id="pairCode" type="password" placeholder="Адрес ПК и ключ через пробел" autocomplete="off" spellcheck="false"></label>'+commandButton('pair','Подключиться','link')
    }else{
      const hosts=connection.hosts||[]
      html+='<label>Адрес ПК в сети телефона<select id="pairHost">'+hosts.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label>'
      html+=hosts.length?commandButton('pair','Создать код','link'):'<p>Подключите ПК к локальной сети.</p>'
    }
  }else{
    if(!mobile){
      const qr=qrcode(0,'M');qr.addData(connection.code);qr.make()
      html+='<section class="qr">'+qr.createSvgTag(5,20)+'</section>'
      html+='<p>Откройте на телефоне «Настройки → Синхронизация». Введите адрес и ключ через пробел. Код даёт доступ к данным, храните его в секрете.</p><details><summary>Показать код</summary><code>'+esc(connection.code)+'</code></details>'
    }else html+=commandButton('pair','Синхронизировать сейчас','refresh-cw')
    html+=commandButton('unpair','Отключить','unlink')
    html+=group(mobile?'Вкладки на ПК':'Вкладки на телефоне',remote.length?remote.map((m,i)=>'<button class="peer" data-a="remote:'+i+'">'+icon('globe')+'<span>'+esc(m.title||m.url)+'<small>'+esc(new URL(m.url).host)+'</small></span>'+icon('arrow-up-right')+'</button>').join(''):'<p>Здесь появятся страницы второго устройства.</p>')
  }
  return html+'<small>Обмен каждые 15 секунд, пока оба приложения открыты. Отключение сохраняет уже полученные закладки.</small>'
}
function content(){
  switch(section){
    case 'general':return '<section class="shortcuts">'+commandButton('new','Вкладка','plus')+commandButton('private','Приватная','hat-glasses')+commandButton(mobile?'forward':'zen',mobile?'Вперёд':'Во весь экран',mobile?'arrow-right':'scan')+'</section>'+
      group('Поиск и страницы',choose('engine','Поисковая система',Object.keys(engines),'Для адресной строки и стартового экрана')+choose('zoom',mobile?'Размер текста сайтов':'Масштаб страниц',[75,90,100,110,125,150]))+
      group('При запуске',toggle('restoreTabs','Восстанавливать вкладки','Открывать вкладки прошлого сеанса во всех пространствах, кроме приватных вкладок'))+
      group('Стартовая страница',toggle('time','Часы и дата')+toggle('quick','Быстрые ссылки')+settingRow('Сайты на старте','',commandButton('quickManage','Настроить','settings-2'))+toggle('recent','Продолжить просмотр','При отключении последний адрес удаляется'))+
      group('Инструменты',settingRow('Все функции','История, файлы и пароли',commandButton('more','Открыть','library'))+
      toggle('history','Сохранять историю')+(mobile?toggle('haptic','Тактильный отклик'):toggle('autoCinema','Кинотеатр при воспроизведении видео')+toggle('sleep','Усыплять неактивные вкладки','Через 20 минут. При пробуждении страница загружается заново. Несохранённые данные могут потеряться.')))
    case 'look':return themeChoices()+
      group('Тема',choose('theme','Палитра',[...zenThemes,...classicThemes])+choose('corners','Скругление',[6,14,24])+choose('density','Размер элементов',['Компактный','Обычный','Крупный'])+choose('glass','Прозрачность панелей',['Нет','Средняя','Высокая'])+settingRow('Фон','Фото с устройства',commandButton('wall',store.wall?'Сбросить':'Выбрать','image'))+toggle('dim','Приглушить свет')+toggle('live','Живые обои','Туман, блики на воде и лепестки в темах Zen')+toggle('motion','Анимации','Переходы и движение на главной')+(window.ignis?toggle('onlineHints','Подсказки Google','Отправлять текст поиска в Google при вводе вне приватных вкладок'):''))+
      (mobile?'':group('Панель вкладок',(window.ignis?'':toggle('pin','Закрепить панель'))+toggle('preview','Миниатюры страниц')))
    case 'extensions':return extensionsPanel()
    case 'protection':{
      const host=hostname()
      return '<section class="syncBanner">'+icon('shield-check')+'<section><strong><span id="count">'+blocked.toLocaleString('ru')+'</span> заблокировано</strong><small>Запросы с запуска · '+rules.toLocaleString('ru')+' доменов в фильтре</small></section></section>'+
        group('Реклама и отслеживание',toggle('block','Блокировать запросы','HaGeZi Light · изменения действуют для новых запросов')+
          (host&&!current.secret?settingRow(host,'Исключение для этого сайта',commandButton('except',store.except.includes(host)?'Убрать':'Разрешить','shield-off')):'')+
          store.except.filter(x=>x!==host||current.secret).map(x=>settingRow(x,'Исключение',btn('allowRemove:'+store.except.indexOf(x),'x','Убрать исключение'))).join(''))+
        group('Приватный режим',settingRow('Отдельная вкладка',canPrivate?'Без общей сессии, миниатюр и синхронизации. При закрытии запускается очистка данных.':'Обновите Android System WebView.',commandButton('private','Открыть','hat-glasses')))+
        group('Пароли',(mobile||window.ignis?toggle('passwordPrompts','Предлагать сохранение паролей',mobile?'Для обычных вкладок используется служба автозаполнения Android. Выберите её в настройках телефона.':'WebView2 предложит сохранить или обновить логин и пароль. Отключение не удалит сохранённые данные и не выключит их подстановку.'):'')+
        settingRow('Сейф Polymir','Отдельное хранилище для записей, добавленных вручную.',commandButton('vault','Открыть','key-round')))+
        group('Дополнительно',
        (mobile?settingRow('Блокировка приватных вкладок','Биометрия или код устройства после сворачивания',commandButton('guard',guard?'Выключить':'Включить','fingerprint')):'')+
        toggle('autoFilter','Автообновление фильтра','Раз в сутки с GitHub')+settingRow('Список HaGeZi',store.filterAt?new Date(store.filterAt).toLocaleString('ru'):'Встроенная версия',commandButton('filterUpdate','Обновить','refresh-cw')))+
        '<p>Сайты и провайдер видят сетевые запросы. Фильтр не удаляет рекламу, встроенную в содержимое страницы или видео.</p>'
    }
    case 'sync':return syncPage()
    case 'about':return '<section class="syncBanner">'+icon('logo')+'<section><strong>Polymir Eclipse</strong><small>'+(window.ignis?'2.0.2 · Windows x64 · Rust + WebView2':mobile?'2.0.2 · Android WebView':'1.0.6 · Windows x64 · Electron 45.8.2')+'</small></section></section>'+
      group('Библиотека',settingRow('Закладки',String(store.marks.length),commandButton('marks','Открыть','bookmark'))+settingRow('Капсулы',String(store.caps.length),commandButton('caps','Открыть','archive')))+
      updatesPanel()+'<p>Иконки Lucide. Список доменов HaGeZi Multi LIGHT, GPL v3.</p>'
  }
}
function settings(page){
  const y=menu==='settings'&&section===page?$('.optionsBody')?.scrollTop||0:0
  menu='settings';section=page;locked=false;drawer(false)
  const a=$('article')
  a.className='preferences'
  const short={extensions:'Модули',general:'Общие',look:'Вид',protection:'Защита',sync:'Связь',about:'Инфо'}
  a.innerHTML='<aside><h2>'+icon('logo')+'Настройки</h2>'+Object.entries(groups).map(([k,[n,t]])=>'<button class="'+(k===section?'chosen':'')+'" data-a="section:'+k+'">'+icon(n)+(innerWidth<=780?short[k]:t)+'</button>').join('')+'<small>POLYMIR　 /　 '+(window.ignis?'2.0.2':mobile?'2.0.2':'1.0.6')+'</small></aside>'+
    '<section class="optionsBody"><h2>'+groups[section][1]+'</h2>'+content()+'</section>'+btn('escape','x','Закрыть')
  $('#overlay').hidden=false
  $('.optionsBody').scrollTop=y
  $('aside .chosen').scrollIntoView({block:'nearest',inline:'nearest'})
}
function settingAction(a,v){
  if(a==='section'&&v==='extensions'&&window.ignis)loadExtensions()
  if(a==='scene'){
    const select=$('[data-pref=theme]')
    if(select&&zenThemes[+v]){
      select.value=zenThemes[+v]
      select.dispatchEvent(new Event('change',{bubbles:true}))
      $('[data-a="scene:'+v+'"]')?.focus({preventScroll:true})
    }
    return true
  }
  if(a==='settings'||a==='section'||a==='protection'){settings(a==='section'?v:a==='settings'?'general':'protection');return true}
  if(a==='pair'){
    if(mobile){
      const code=$('#pairCode')?.value.trim()
      if(!connection.connected&&!code){toast('Введите код с компьютера');return true}
      exchange(code);toast('Подключение…')
    }else send('syncStart',{host:$('#pairHost').value})
    return true
  }
  if(a==='unpair'){lastExchange=0;remote=[];send('syncStop');return true}
  if(a==='remote'){const m=remote[+v];closePanel();if(publicUrl(m?.url)){add(m.url);current.resume=m}return true}
  if(['toggle','except','allowRemove'].includes(a)){
    if(a==='toggle')store[v]=!store[v]
    if(a==='except'){
      const h=hostname()
      store.except=store.except.includes(h)?store.except.filter(x=>x!==h):[...store.except,h]
    }
    if(a==='allowRemove')store.except.splice(+v,1)
    if(!store.recent)delete store.last
    if(!store.preview)tabs.forEach(t=>delete t.preview)
    save();preferences();render();settings(section);return true
  }
  return false
}
document.addEventListener('change',e=>{
  const key=e.target.dataset.pref
  if(!key)return
  store[key]=key==='zoom'?Number(e.target.value):e.target.value
  save();preferences()
  if(key==='theme')settings('look')
})

