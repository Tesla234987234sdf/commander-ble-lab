// This module replaces the entire live BLE controller in a separate page load.
// No device discovery, GATT, persistence, uploads or transport is used.
const $=id=>document.getElementById(id);
document.body.classList.add('demo');
$('demoPanel').hidden=false;
document.querySelector('.hdr h1').textContent='Commander';
$('deviceHost').textContent='Demo';
$('demoExit').onclick=()=>{
  const url=new URL(location.href);
  url.searchParams.delete('demo');url.hash='';location.replace(url);
};
const allowed=new Set(['languageSelect','demoExit','demoDrive','demoPark','demoTas',
  'offsetFL','offsetFR','offsetRL','offsetRR','offsetSend','offsetStop','suspVeryLow','suspLow',
  'deflateConfirm','deflateStart','deflateNormal','diagReadBtn','lowOverride']);
function lock(){
  document.querySelectorAll('button,input,select').forEach(el=>{if(!allowed.has(el.id))el.disabled=true;});
}
document.addEventListener('submit',e=>e.preventDefault());
document.addEventListener('click',e=>{
  const el=e.target.closest('button,input,select,[onclick]');
  if(el&&!allowed.has(el.id)){e.preventDefault();e.stopImmediatePropagation();}
},true);
let scenario,origin,previous,height,goal,offsets,enabled,count,answer,probe,lowOverride;
function manualHeightAvailable(){
  return (scenario==='Park'||scenario==='Drive')&&!answer.active&&!answer.held;
}
function select(next){
  const keepHeight=(next==='Park'||next==='Drive')&&manualHeightAvailable();
  scenario=next;previous=origin=performance.now();
  if(!keepHeight){height=next==='Tas'?-55:-16;goal=height;lowOverride=false;}
  offsets=[0,0,0,0];count=0;enabled=false;
  answer={active:false,held:false,start:false,reply:0,result:0,nrc:0};
  probe={result:0,attempts:0};
  for(const key of ['Park','Drive','Tas'])$('demo'+key).setAttribute('aria-pressed',String(key===next));
  $('deflateConfirm').checked=false;$('deflateAck').textContent='';$('offsetNotice').textContent='';
  window.busy=0;tick();
}
for(const key of ['Park','Drive','Tas'])$('demo'+key).onclick=()=>select(key);
function tick(){
  const now=performance.now(),t=(now-origin)/1000,dt=Math.min(.75,(now-previous)/1000);
  previous=now;
  const driving=scenario==='Drive',replay=scenario==='Tas';
  const phase=t*Math.PI/10, speed=driving?Math.round(62-54*Math.cos(phase)):0;
  const power=driving?Math.round(24+Math.sin(phase)*(97+speed*.79)):2;
  const voltage=389-power*.044, soc=82-Math.min(6,driving?t/52:0);
  if(replay){
    const rejected=t>=1,normal=t>=5;
    answer={active:!rejected,held:!normal||height!==-16,start:!rejected,reply:rejected?3:2,result:rejected?2:1,nrc:rejected?16:0};
    goal=normal?-16:-55;
  }
  height+=Math.sign(goal-height)*Math.min(Math.abs(goal-height),dt*8);
  const service=replay?t<5:answer.active||answer.held;
  const settled=!service&&height===goal,park=!driving&&!replay&&!service;
  const wheels=[0,1,-1,0].map((bias,k)=>Math.round(height+bias+(driving?2*Math.sin(t*2+k):0)));
  const d={simulated:true,fw_version:'WEB 4.4.26 · DEMO',hw_version:2,can_vehicle_detected:true,
    sx_bms_kw:706,bms:{seen:true,soc,voltage,current:power*1000/voltage,temp_min:32,temp_max:36},
    bms_hv_seen:100+Math.floor(t*10),bms_soc_seen:50+Math.floor(t),bms_thermal_seen:30+Math.floor(t),
    suspension_ready:manualHeightAvailable(),suspension_gear:driving?4:1,suspension_speed_kph:speed,
    suspension_standstill_source:driving?'':'Demo',suspension_heights:wheels,suspension_heights_fresh:true,
    suspension_heights_fresh_wheels:[true,true,true,true],suspension_low_override:lowOverride,
    suspension_can_low_seen:0,suspension_can_low_sent:0,suspension_can_low_failed:0,
    suspension_status:service?'SERVICE':settled?'Zielniveau erreicht':'Regelung aktiv',
    suspension_offset_enabled:enabled,suspension_offset_values:offsets,suspension_offset_sent:enabled?++count:count,
    suspension_offset_last_tx_mm:wheels.map((h,k)=>h+offsets[k]),suspension_offset_axle_result:enabled?[1,1]:[0,0],
    tas_monitor:{},tas_read:{...probe,ready:!driving},tas_deflate:{...answer,mode:service?2:5,settled,...(replay?{}:{flow_version:1,flow_error:0,flow_step:answer.active?(height===goal?'Entlueften abgeschlossen; NORMAL bei Bedarf waehlen':'Entlueften: Routineergebnis abfragen'):answer.result===2?(settled?'NORMAL und Zielniveau bestaetigt':'NORMAL bestaetigt; Zielniveau abwarten'):'Bereit'})}};
  window.upd(d);
  $('demoGear').textContent=driving?'D':'P';$('demoSpeed').textContent=speed;
  $('demoSoc').textContent=Math.round(soc);$('demoPower').textContent=power;
  const info=replay?(t<1?'SERVICE · DEFLATE aktiv':t<5?'Stopp abgelehnt · TAS bleibt in SERVICE':settled?'NORMAL · Zielniveau erreicht':'NORMAL gemeldet · Fahrwerk hebt an'):
    driving?'Fahrt mit Beschleunigung und Rekuperation. Tief, Sehr tief und die Umleitung von Tief auf Sehr tief sind verfügbar.':
    service?'SERVICE - Fuer die simulierte Rueckkehr NORMAL waehlen.':'Parkstellung - Hoehenwahl, Rad-Offsets und DEFLATE ausprobieren.';
  if($('demoInfo').textContent!==info)$('demoInfo').textContent=info;
  if(!manualHeightAvailable())$('lowOverride').disabled=true;
  if(!park||enabled){$('deflateStart').disabled=true;$('deflateConfirm').disabled=true;}
  if(driving||replay)$('deflateNormal').disabled=true;
  $('offsetStop').disabled=!park||!!window.offsetTask;
  if(!park)$('offsetSend').disabled=true;
  lock();
}
// All legacy controls terminate in memory on this page.
window.ws={readyState:1,send(text){
  const {cmd,value}=JSON.parse(text);
  if(cmd==='tas_read_once'){probe={attempts:1,result:2,value:answer.held?2:5};}
  if(manualHeightAvailable()){
    if(cmd==='suspension_low_override')lowOverride=!!value;
    if(cmd==='suspension_height')goal=value===1||lowOverride?-34:-16;
  }
  if(scenario==='Park'){
    if(cmd==='suspension_offsets'&&!answer.held){
      enabled=!!value;offsets=offsets.map((_,k)=>enabled?((value>>>(7*k))&127)-40:0);
      if(!enabled&&window.offsetTask)window.offsetTask.ack=true;
    }
    if(cmd==='tas_deflate'){
      if(value&&!enabled){answer={active:true,held:true,start:true,result:1,reply:2};goal=-55;}
      if(!value){answer={active:false,held:false,start:false,result:2,reply:2};goal=-16;}
      window.deflateAck(true);
    }
  }
  window.busy=0;tick();
}};
select('Park');setInterval(tick,250);
