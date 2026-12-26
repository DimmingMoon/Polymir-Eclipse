(()=>{const a=[...document.querySelectorAll('audio,video')],v=a.find(x=>!x.paused)||a[0];if(v)v.paused?v.play():v.pause()})()
