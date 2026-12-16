const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const base=__dirname;
const elements=new Map();
function element(id){
 if(!elements.has(id))elements.set(id,{id,value:({ex:'1',speed:'12',orbitQuality:'smooth',terrainQuality:'adaptive'})[id]||'',textContent:'',style:{},attributes:{},events:{},classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,fn){(this.events[k]??=[]).push(fn);},remove(){},focus(){},setPointerCapture(id){this.captured??=new Set();this.captured.add(id);},hasPointerCapture(id){return this.captured?.has(id)||false;},releasePointerCapture(id){this.captured?.delete(id);}});
 return elements.get(id);
}
element('pasMeta').textContent=fs.readFileSync(path.join(base,'metadata.json'),'utf8');
element('plot').clientHeight=900;element('plot').clientWidth=1200;
const sandbox={console,document:{getElementById:element,addEventListener(){}},window:{addEventListener(){}},setTimeout,clearTimeout,matchMedia:()=>({matches:false}),requestAnimationFrame:()=>{}};
const context=vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(base,'three.js'),'utf8'),context);
const app=fs.readFileSync(path.join(base,'app.js'),'utf8');
vm.runInContext(app.slice(0,app.lastIndexOf('prepareInterface();')),context);
vm.runInContext(`
 terrainReady=true;
 camera=new THREE.PerspectiveCamera(42,1,.001,100);camera.up.set(0,0,1);group=new THREE.Group();
 function checkFit(width,height,ex,top){
  gd.clientWidth=width;gd.clientHeight=height;camera.aspect=width/height;camera.updateProjectionMatrix();group.scale.z=ex;$('ex').value=String(ex);yaw=-Math.PI/4;pitch=top?Math.PI/2-.001:.48;
  fitTerrain();camera.updateMatrixWorld(true);
  let max=0;
  for(const x of [-D.width/(2*scale),D.width/(2*scale)])for(const y of [-D.height/(2*scale),D.height/(2*scale)])for(const z of [D.vmin,D.vmax]){
   const p=new THREE.Vector3(x,y,(z-z0)/scale*ex).project(camera);max=Math.max(max,Math.abs(p.x),Math.abs(p.y));
  }
  if(max>1||!Number.isFinite(max))throw Error('Terrain clipped: '+[width,height,ex,top,max]);
  return max;
 }
 globalThis.fitChecks=[];
 for(const size of [[1200,900],[390,844],[760,360]])for(const ex of [1,10])for(const top of [false,true])fitChecks.push({size,ex,top,maxProjection:checkFit(...size,ex,top)});
`,context);
assert.equal(context.fitChecks.length,12);
const nav=app.slice(app.indexOf(' // Camera-only navigation:'),app.indexOf(" const sampleCanvas=document.createElement('canvas');"));
assert(nav.includes('finishPointer'),'Navigation section missing from application');
context.testCanvas=element('testCanvas');
vm.runInContext(`
 renderer={domElement:testCanvas};
 globalThis.inspections=0;
 function mountNavigation(){function clearInspect(){}function inspect(){globalThis.inspections++;}${nav};return {pointers};}
 globalThis.navigation=mountNavigation();
 globalThis.dispatch=(type,extra={})=>{const event={pointerId:1,clientX:100,clientY:100,button:0,pointerType:'touch',preventDefault(){},...extra};for(const fn of testCanvas.events[type]||[])fn(event);};
`,context);
function run(code){return vm.runInContext(code,context);}
run("dispatch('pointerdown');dispatch('pointerup');");assert.equal(context.inspections,1,'Tap must inspect');
run("dispatch('pointerdown');dispatch('pointermove',{clientX:125});dispatch('pointerup',{clientX:125});");assert.equal(context.inspections,1,'Orbit drag must not inspect');
const before=run('distance');
run("dispatch('pointerdown');dispatch('pointerdown',{pointerId:2,clientX:200});dispatch('pointermove',{pointerId:2,clientX:300});");
assert(Math.abs(run('distance')-before*.5)<1e-10,'Pinch must follow finger-distance ratio');
run("dispatch('pointerup',{pointerId:2});dispatch('pointerup');");assert.equal(context.inspections,1,'Pinch release must not inspect');assert.equal(run('navigation.pointers.size'),0,'No retained pointers');
run("dispatch('pointerdown');dispatch('pointercancel');");assert.equal(run('navigation.pointers.size'),0,'Cancel must release gesture state');
run("dispatch('pointerdown');dispatch('pointerdown',{pointerId:2,clientX:200});dispatch('lostpointercapture',{pointerId:2});");
const yawBeforeCaptureLoss=run('yaw');
run("dispatch('pointermove',{clientX:140});dispatch('pointerup',{clientX:140});");
assert.notEqual(run('yaw'),yawBeforeCaptureLoss,'Remaining finger must resume orbit after capture loss');
assert.equal(context.inspections,1,'Capture loss must not inspect');
run("dispatch('pointerdown');dispatch('pointerdown',{pointerId:2,clientX:200});dispatch('pointerdown',{pointerId:3,clientX:300});dispatch('pointerup');");
const distanceBeforeRemainingPair=run('distance');
run("dispatch('pointermove',{pointerId:3,clientX:400});");
assert(Math.abs(run('distance')-distanceBeforeRemainingPair*.5)<1e-10,'Remaining pair must preserve pinch continuity');
run("dispatch('pointercancel',{pointerId:2});dispatch('pointercancel',{pointerId:3});");
assert.equal(run('navigation.pointers.size'),0,'All canceled pointers must be released');
const beforeKey=run('distance');run("dispatch('keydown',{key:'+'});");assert(run('distance')<beforeKey,'Keyboard zoom must approach terrain');
run("dispatch('wheel',{deltaY:1e9,deltaMode:0});");assert(run('distance')>=.03&&run('distance')<=8,'Wheel zoom remains bounded');
const report={enquadramentosSemRecorte:context.fitChecks.length,toqueInspeciona:true,arrasteNaoInspeciona:true,pincaMantemProporcao:true,pincaNaoCriaInspecao:true,cancelamentoLiberaPonteiros:true,perdaCapturaRetomaOrbita:true,tresToquesMantemPinca:true,zoomTeclado:true,limitesZoom:true};
fs.writeFileSync(path.join(base,'navigation-verification.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
