const S=require('/home/user/zoomline/src/sim.js');
for(const d of S.TRACKS){const t0=Date.now();const tr=S.buildTrack(d);const bt=Date.now()-t0;
 for(const k of [1.0,0.9,0.8]){const r=S.runBot(tr,{k});console.log(d.id,'N',tr.N,'build',bt,'ms k',k,'fin',r.finished,'time',(r.steps/60).toFixed(2),'falls',r.falls,'cps',r.cpTimes.map(x=>(x/60).toFixed(1)).join(','));}}
