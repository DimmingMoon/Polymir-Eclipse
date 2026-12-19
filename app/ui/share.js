let shareToken,sharingId,sharedSourceId
function dismissShare(){
  if(shareToken)send('shareAnswer',{token:shareToken})
  shareToken=null
}
function shareUpdate(d){
  if(d.pickShare){
    const {token,origin,sources,audio}=d.pickShare
    if(!sources){
      popup('Разрешить доступ к экрану?', '<p><strong>'+esc(origin)+'</strong> запрашивает демонстрацию.</p><p>Проверьте адрес сайта. На следующем шаге выберите источник и настройте звук.</p><section id="shareActions"><button data-a="escape">Отмена</button><button id="allowShare">Разрешить один раз</button></section>', 'share')
      shareToken=token
      $('#allowShare').onclick=()=>{
        if(token!==shareToken)return
        shareToken=null
        closePanel()
        send('shareAnswer',{token,selection:-1})
      }
      $('#shareActions button').focus()
      return true
    }
    popup('Демонстрация экрана','<p>Сайт <strong>'+esc(origin)+'</strong> запрашивает демонстрацию.</p>'+
      '<section id="sources">'+sources.map(({kind,label},i)=>'<button data-source="'+i+'" aria-pressed="false"><small>'+kind+'</small><bdi>'+esc(label)+'</bdi></button>').join('')+
      '</section><label id="soundRow" hidden><input type="checkbox" id="shareAudio"><span></span></label><p id="soundInfo"></p>'+
      '<section id="shareActions"><button data-a="escape">Отмена</button><button id="allowShare" disabled>Поделиться</button></section>','share')
    shareToken=token
    let selection
    $('#soundInfo').textContent=audio?'Выберите источник для настройки звука.':'Сайт запросил только видео. Включите звук на сайте и начните заново.'
    $('#sources').onclick=e=>{
      const button=e.target.closest('[data-source]')
      if(!button)return
      $('#sources [aria-pressed=true]')?.setAttribute('aria-pressed','false')
      button.setAttribute('aria-pressed','true')
      selection=Number(button.dataset.source)
      const tab=sources[selection].kind==='Вкладка'
      $('#shareAudio').checked=false
      $('#soundRow').hidden=!audio
      $('#soundRow span').textContent=tab?'Передавать звук вкладки':'Передавать весь звук компьютера'
      if(audio)$('#soundInfo').textContent=tab?'Другие приложения и микрофон не слышны.':'Будут слышны все приложения, уведомления и голоса собеседников. Возможно эхо.'
      $('#allowShare').disabled=false
    }
    $('#allowShare').onclick=()=>{
      if(token!==shareToken||selection==null)return
      shareToken=null
      const sound=audio&&$('#shareAudio').checked
      closePanel()
      send('shareAnswer',{token,selection,audio:sound})
    }
    $('#shareActions button').focus()
    return true
  }
  if(d.dismissShare){
    if(d.dismissShare===shareToken){shareToken=null;closePanel()}
    return true
  }
  if('sharing' in d){
    sharingId=d.sharing?.id
    sharedSourceId=d.sharing?.sourceId
    const bar=$('#sharing')
    bar.hidden=!d.sharing
    bar.innerHTML=d.sharing?'<span>Демонстрация · '+esc(d.sharing.origin)+(d.sharing.audio?' · Со звуком':' · Без звука')+'</span><button>Остановить</button>':''
    if(d.sharing)bar.querySelector('button').onclick=()=>send('stopShare',{id:sharingId})
    layout()
    return true
  }
}
