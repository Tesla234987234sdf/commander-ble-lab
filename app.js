import { CommanderBle, errorText } from './protocol.js';
const $=id=>document.getElementById(id);
if(new URLSearchParams(location.search).get('demo')==='1'){
  import('./demo.js').catch(e=>{ $('bleError').textContent='Demo konnte nicht geladen werden. '+e.message; });
}else{
const ble=new CommanderBle();
$('demoButton').onclick=()=>{
  if(ble.ready||connecting||transfer||logTask||window.httpLogRunning)return;
  const url=new URL(location.href);url.searchParams.set('demo','1');location.assign(url);
};
let wifiPending=false;
let status,connecting=false,transfer=false,uploadAbort,logTask,stopping=false,generation=0,drops=0,waitingWorker;
const defaults=new Map([...document.querySelectorAll('button,input,select')].map(el=>[el,el.disabled]));
const available=()=>ble.ready&&ble.info?.dashboard==='c6-4.0.0';
const notice=text=>{$('bleError').textContent=text;},fail=e=>notice(errorText(e));
function lock(){$("demoButton").disabled=!!(connecting||ble.ready||transfer||logTask||window.httpLogRunning);if(!window.offsetAt||window.offsetTask)$('offsetSend').disabled=true;for(const el of defaults.keys())if(!el.hasAttribute('data-ble-independent')&&(!available()||transfer))el.disabled=true;$('connectButton').disabled=connecting||ble.ready||transfer;$('disconnectButton').disabled=!ble.ready||transfer;$('cancelUpload').disabled=!uploadAbort;$('swWifiEnabled').disabled=!available()||transfer||wifiPending||typeof status?.wifi_enabled!=='boolean'||!!status?.wifi_switch_blocked;$('reloadApp').disabled=transfer||window.httpLogRunning;for(const id of ['swDump'])if($(id))$(id).disabled=true;}
function restore(){for(const [el,disabled]of defaults)el.disabled=disabled;}
function render(d){if(!available()||d.simulated!==false)return;status=d;
 if(typeof d.wifi_enabled==='boolean'){
  $('swWifiEnabled').checked=!!d.wifi_enabled;
  const phases={off:'Aus · Bluetooth bleibt verbunden',ap:'An · eigener WLAN-Zugang',sta:'An · mit WLAN-Netz verbunden',connecting:'An · Verbindung zum WLAN-Netz wird aufgebaut',retry:'An · erneuter Verbindungsversuch geplant',error:'WLAN-Fehler'};
  $('wifiRadioState').textContent=(phases[d.wifi_phase]||(d.wifi_radio_active?'An':'Aus'))+(d.wifi_error?' · '+d.wifi_error:'')+(d.wifi_switch_blocked?' · Umschalten während Update/WLAN-Aufnahme gesperrt':'');
 }else{$('swWifiEnabled').checked=false;$('wifiRadioState').textContent='WLAN-Schalter benötigt die C6-BLE-Firmware 4.1.0. Die übrige Bedienung bleibt verfügbar.';}
if(d.ble_log)d.http_can_stream={...d.http_can_stream,...d.ble_log};window.initWifi(d);window.upd(d);if(window.performanceTestSync)window.performanceTestSync(d);$('deviceHost').textContent=ble.device.name;$('fwTag').textContent='WEB 4.4.26 · BLE';$('intervalSelect').value=String(d.interval_ms||1000);if($('httpLogDrop'))$('httpLogDrop').textContent=`${d.ble_log?.dropped||drops} BLE-Pufferverluste`;lock();}
async function control(cmd,value){if(!available()||transfer)throw Error('Commander zuerst über Bluetooth verbinden.');let accepted=false;try{await ble.request('control',{cmd,...(value===undefined?{}:{value})});accepted=true;notice('');}finally{window.busy=0;if(!accepted&&ble.ready)await ble.request('get_status').catch(()=>{});}}
window.requestOffsetStop=async task=>{
  try{
    await control('suspension_offsets',0);
    if(window.offsetTask!==task)return;
    task.ack=true;
    await ble.request('get_status');
  }catch(e){if(window.offsetTask===task)window.endOffsetTask(false);fail(e);}
};
window.ws={readyState:0,send(text){try{const {cmd,value}=JSON.parse(text);control(cmd,value).then(()=>{if(cmd==='tas_deflate')window.deflateAck(true);if(cmd==='suspension_low_override')window.lowOverrideAck(true);}).catch(e=>{if(cmd==='tas_deflate')window.deflateAck(false);if(cmd==='suspension_low_override')window.lowOverrideAck(false);fail(e);});}catch(e){fail(e);}}};
$('connectButton').onclick=async()=>{connecting=true;notice('');lock();try{await ble.choose();if(!available()){ble.disconnect();throw Error('Diese Oberfläche benötigt die neue C6-BLE-Firmware 4.0.0. Die alte BLE-Lab-Firmware bietet nicht alle Optionen.');}restore();window.performanceDisconnected();window.ws.readyState=1;$('connectionBadge').textContent='BLE verbunden';$('connectionBadge').className='pill on';$('deviceName').textContent=`${ble.device.name} · ${ble.info.firmware} · ${ble.info.can_count} CAN-Kanäle`;$('dot').className='cdot';$('connErr').style.display='none';notice('');await ble.request('get_status');window.auxPoll();}catch(e){if(e?.name!=='NotFoundError')fail(e);}finally{connecting=false;lock();}};
$('disconnectButton').onclick=()=>ble.disconnect();
$('swWifiEnabled').onchange=async e=>{if(wifiPending)return;wifiPending=true;lock();try{await control('wifi_enabled',e.target.checked);}catch(error){fail(error);}finally{wifiPending=false;if(status)render(status);lock();}};
ble.addEventListener('state',({detail:d})=>{if(d.state==='connecting')notice(d.stage||'Verbinden …');if(d.state==='disconnected'){window.performanceDisconnected();window.clearLiveControls();window.clearDeflateMonitor();window.ws.readyState=0;status=null;$('wifiRadioState').textContent='Zum Umschalten über Bluetooth verbinden.';$('connectionBadge').textContent='Nicht verbunden';$('connectionBadge').className='pill off';$('dot').className='cdot off';$('connErr').style.display='block';$('suspStatus').textContent='Nicht verbunden';if(window.httpLogRunning)window.stopHttpLog('Bluetooth getrennt; vorhandenen Mitschnitt speichern.');lock();}});
ble.addEventListener('message',({detail:d})=>{if(d.type==='status')render(d);});ble.addEventListener('protocolerror',({detail:e})=>fail(e));
$('intervalSelect').onchange=async e=>{try{await ble.request('set_interval',{interval_ms:Number(e.target.value)});}catch(x){fail(x);if(status)e.target.value=String(status.interval_ms);}};
// These are the only fetch calls made by the canonical dashboard. Route them to GATT.
const nativeFetch=window.fetch.bind(window);
window.fetch=async(input,options)=>{const u=new URL(typeof input==='string'?input:input.url,location.href),p=u.pathname;if(!['/api/aux','/api/status','/restart'].includes(p))return nativeFetch(input,options);if(!available()||transfer)throw Error('Keine verfügbare BLE-Verbindung.');let result;if(p==='/api/aux')result=await ble.request('get_aux');if(p==='/api/status'){await ble.request('get_status');result=status;}if(p==='/restart')result=await ble.request('restart');return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});};
function download(parts,name,type='text/plain'){const url=URL.createObjectURL(new Blob(parts,{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function appendLog(r){drops=r.dropped||0;if(!r.data)return false;const bytes=new TextEncoder().encode(r.data);if(window.httpLogBytes+bytes.length>16777216)throw Error('16-MiB-Grenze erreicht.');window.httpLogParts.push(bytes);window.httpLogBytes+=bytes.length;window.httpLogLastChunk=Date.now();window.logInfo(`${window.formatBytes(window.httpLogBytes)} · BLE-Pufferverluste: ${drops}`);return true;}
const saveStoppedLog=window.stopHttpLog;
window.startHttpLog=async()=>{if(!available()||transfer||window.httpLogRunning||stopping)return;window.clearHttpLogBlob();window.httpLogParts=[];window.httpLogBytes=0;drops=0;window.httpLogRunning=true;window.httpLogLastChunk=Date.now();window.setHttpLogUi(true);const g=++generation;try{await ble.request('log_start',{ids:$('httpLogFilter')?.value.trim()||''});logTask=(async()=>{while(available()&&window.httpLogRunning&&g===generation){appendLog(await ble.request('log_read'));await new Promise(r=>setTimeout(r,100));}})();logTask.catch(e=>{fail(e);window.stopHttpLog(errorText(e));});}catch(e){fail(e);window.stopHttpLog(errorText(e));}};
window.stopHttpLog=async reason=>{if(!window.httpLogRunning||stopping)return;stopping=true;++generation;try{await logTask?.catch(()=>{});if(available()){await ble.request('log_stop');for(let i=0;i<256;i++)if(!appendLog(await ble.request('log_read')))break;}}catch(e){reason||=errorText(e);}finally{window.httpLogParts.push(new TextEncoder().encode(`# BLE capture queue dropped: ${drops}\n`));saveStoppedLog(reason);stopping=false;lock();}};
window.uploadFirmware=async()=>{const file=$('otaFile').files[0];if(!file||!available()||transfer)return;if(window.httpLogRunning){notice('Aufnahme zuerst stoppen und speichern.');return;}if(!confirm(`Firmware ${file.name} über Bluetooth übertragen? Die Box startet danach neu.`))return;window.resetPerformanceTest();transfer=true;uploadAbort=new AbortController();lock();$('otaProgress').style.display='block';$('otaStatus').textContent='Übertragung wird vorbereitet …';try{await ble.upload(file,(p,stats)=>{$('otaBar').style.width=`${Math.round(p*100)}%`;$('otaStatus').textContent=`BLE-Update: ${Math.round(p*100)} %`;$('otaBytes').textContent=`${Math.round(file.size*p/1024)} / ${Math.round(file.size/1024)} KB`+(stats?` · ${(stats.bytesPerSecond/1024).toFixed(1)} KB/s · Restzeit ${Math.ceil(stats.etaSeconds)} s`:'');if(stats)$('otaStatus').textContent+=(stats.mode==='legacy'?' · Kompatibilitätsmodus':' · Fenstermodus');},uploadAbort.signal);$('otaStatus').textContent='Übertragung bestätigt. Box startet neu; anschließend erneut verbinden.';}catch(e){fail(e);$('otaStatus').textContent=errorText(e);}finally{transfer=false;uploadAbort=null;restore();if(status)render(status);lock();}};
$('cancelUpload').onclick=()=>uploadAbort?.abort();$('swPerf').setAttribute('data-ble-independent','');
document.addEventListener('submit',e=>e.preventDefault());window.addEventListener('pagehide',()=>ble.disconnect());setInterval(lock,500);lock();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(r=>{if(!r)return;const show=w=>{waitingWorker=w;$('updateNotice').hidden=false;};if(r.waiting)show(r.waiting);r.addEventListener('updatefound',()=>{const w=r.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)show(w);});});}).catch(fail);
navigator.serviceWorker?.addEventListener('controllerchange',()=>location.reload());
$('reloadApp').onclick=()=>{if(!transfer&&!window.httpLogRunning){if(waitingWorker)waitingWorker.postMessage({type:'SKIP_WAITING'});else location.reload();}};

}
