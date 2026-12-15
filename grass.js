const S=require('/home/user/zoomline/src/sim.js');
for(const d of S.TRACKS){const tr=S.buildTrack(d);for(const k of [1,0.95,0.9,0.85,0.8,0.72,0.64]){const car=S.newCar(tr,0);let g=0,air=0;
while(!car.finished&&car.steps<60*120){S.step(tr,car,S.botInput(tr,car,{k}));if(car.grounded&&car.surf=='grass')g++;if(!car.grounded)air++;}
console.log(d.id,k,'grass',g,'air',air,'t',(car.steps/60).toFixed(2),'falls',car.falls||0)}}
