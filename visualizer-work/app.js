
const $=id=>document.getElementById(id), gd=$('plot');
window.addEventListener('error',e=>{$('error').textContent='Erro JavaScript: '+e.message;});
window.addEventListener('unhandledrejection',e=>{$('error').textContent='Erro assíncrono: '+String(e.reason);});
const D=JSON.parse($('pasMeta').textContent);$('pasMeta').remove();
const rad=a=>a*Math.PI/180;
const names=['hyp','rgb','hill'];
const sliders=['ah','ar','as'];
const outputs=['oh','or','os'];
const aux=D.aux;const auxNames=aux.map(a=>a.id);
const pcaCatalog=new Map(D.pca.map(a=>[a.id,a]));
let activePca='',pcaTexture=null,pcaBusy=false,modelBusy=false;
const categoricalName=n=>n==='geoId'||n.startsWith('qa')||aux.some(a=>a.id===n&&a.categorical);
let geoPalette,geoPaletteBytes,geoEnabled=new Set(D.geology.units.map(u=>u.id));
let renderer,scene,camera,mesh,hydro,material,group,tex={},running=false;
if(typeof THREE==='undefined'){ $('error').textContent='Biblioteca Three.js não carregada.'; throw Error('Three.js indisponível'); }
const scale=Math.max(D.width,D.height), target=new THREE.Vector3(0,0,0);
let yaw=-Math.PI/4,pitch=.48,distance=1.65, dirty=true;
let lastOrbit=null,lastCompass=-Infinity,lastStats=0,frames=0,orbitSpeed=12;
let tiles=[],activeTriangles=0,lastStride=0,heights={},activeModel="DTM";
const z0=D.z0;
const smoothOrbit=()=>running&&$('orbitQuality').value==='smooth';
const mark=()=>{dirty=true};
function labels(){
 syncViewInfo();
 names.forEach((n,i)=>$(outputs[i]).textContent=$(sliders[i]).value+'%');
 $('oe').textContent=$('ex').value+'×';$('oz').textContent=$('az').value+'°';
 $('legend').style.display=$('hyp').checked&&+$('ah').value>0?'':'none';
 for(const a of aux) $('out_'+a.id).textContent=$('op_'+a.id).value+'%';
 $('geoOpacityOut').textContent=$('geoOpacity').value+'%';
 $('pcaOpacityOut').textContent=$('pcaOpacity').value+'%';
}
function updateCompass(){
 const angle=Math.atan2(Math.cos(yaw),-Math.sin(yaw))*180/Math.PI;
 $('compassRose').setAttribute('transform',`rotate(${angle} 50 50)`);
 for(const [id,offset] of [['cn',0],['ce',90],['cs',180],['cw',270]]){const a=rad(angle+offset);$(id).setAttribute('x',50+37*Math.sin(a));$(id).setAttribute('y',50-37*Math.cos(a));}
}
function cameraUpdate(compass=true){
 camera.position.set(target.x+distance*Math.cos(pitch)*Math.cos(yaw),target.y+distance*Math.cos(pitch)*Math.sin(yaw),target.z+distance*Math.sin(pitch));
 camera.lookAt(target);if(compass)updateCompass();mark();
}
function setOrbitQuality(){
 if(renderer&&camera)resize(true);
 $('orbitStatus').textContent=running?(smoothOrbit()?'Giro otimizado':'Giro em qualidade Ultra'):'Detalhe Ultra com o giro parado.';
 mark();
}
function pause(){const wasRunning=running;running=false;lastOrbit=null;frames=0;lastStats=0;$('rot').textContent='▶ Girar';syncViewInfo();if(wasRunning){setOrbitQuality();updateCompass();}}
function startOrbit(){running=true;lastOrbit=null;lastCompass=-Infinity;frames=0;lastStats=0;orbitSpeed=+$('speed').value;$('rot').textContent='Ⅱ Pausar';syncViewInfo();setOrbitQuality();}
// Pausa temporal em aba oculta: evita salto angular ao retornar.
document.addEventListener('visibilitychange',()=>{lastOrbit=null;lastStats=0;frames=0;lastCompass=-Infinity;if(!document.hidden)mark();});
function update(){
 labels();names.forEach((n,i)=>material.uniforms['a'+n].value=$(n).checked?+$(sliders[i]).value/100:0);
 for(const a of aux) material.uniforms['a_'+a.id].value=$('on_'+a.id).checked?+$('op_'+a.id).value/100:0;
 material.uniforms.aPca.value=activePca&&$('pcaVisible').checked?+$('pcaOpacity').value/100:0;
 material.uniforms.aGeo.value=$('geology').checked?+$('geoOpacity').value/100:0;
 material.uniforms.geoEdges.value=$('geoEdges').checked?1:0;
 const a=rad(+$('az').value),e=rad(45);
 material.uniforms.sun.value.set(Math.cos(e)*Math.sin(a),Math.cos(e)*Math.cos(a),Math.sin(e));
 material.uniforms.original.value=(+$('az').value===270)?1:0;
 group.scale.z=Math.min(10,Math.max(1,Math.round((Number($('ex').value)||1)*2)/2));mark();
}
function reset(top=false){pause();target.set(0,0,0);yaw=top?-Math.PI/2:-Math.PI/4;pitch=top?Math.PI/2-.001:.48;distance=1.65;cameraUpdate();fitTerrain();}
let lastW=0,lastH=0,lastRatio=0;
function resize(force=false){
 if(!renderer||!camera)return;
 const w=gd.clientWidth,h=gd.clientHeight;if(!w||!h)return;
 const smooth=smoothOrbit(),dpr=window.devicePixelRatio||1;
 const gl=renderer.getContext(),vp=gl.getParameter(gl.MAX_VIEWPORT_DIMS),rb=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
 const ratio=Math.min(smooth?Math.min(1,dpr):Math.min(1.75,Math.max(1,dpr)),Math.sqrt((smooth?D.orbitMaxScreenPixels:D.maxScreenPixels)/(w*h)),Math.min(vp[0],rb)/w,Math.min(vp[1],rb)/h);
 if(!force&&w===lastW&&h===lastH&&Math.abs(ratio-lastRatio)<.001)return;
 lastW=w;lastH=h;lastRatio=ratio;
 if(Math.abs(renderer.getPixelRatio()-ratio)>.001)renderer.setPixelRatio(ratio);
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();mark();
}
// Integra velocidade angular pelo timestamp monotônico do requestAnimationFrame.
// Não limita artificialmente o delta: quadros perdidos não desaceleram a órbita.
function advanceOrbit(angle,speed,seconds){return ((angle+rad(speed)*seconds)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);}
function loop(now){
 requestAnimationFrame(loop);
 if(document.hidden){lastOrbit=null;return;}
 if(running){
  const delta=lastOrbit===null?0:Math.max(0,(now-lastOrbit)/1000);lastOrbit=now;
  yaw=advanceOrbit(yaw,orbitSpeed,delta);
  const compass=now-lastCompass>=80;if(compass)lastCompass=now;
  cameraUpdate(compass);
  if(!lastStats)lastStats=now;
 }else lastOrbit=null;
 if(dirty){try{updateTerrain();renderer.render(scene,camera);dirty=false;if(running)frames++;}catch(e){pause();dirty=false;$("error").textContent="Erro de renderização: "+e.message;}}
 if(running&&now-lastStats>=1000){const fps=Math.round(frames*1000/(now-lastStats));$('orbitStatus').textContent=(smoothOrbit()?'Giro otimizado':'Giro Ultra')+' · '+activeTriangles.toLocaleString('pt-BR')+' triângulos · '+fps+' FPS';lastStats=now;frames=0;}
}
// Blocos de 256 celulas com bordas compartilhadas. Passo global (potencia de 2)
// evita fissuras entre blocos. Vértices nativos quando stride=1.
function bytesFromBase64(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const padding=s.endsWith('==')?2:s.endsWith('=')?1:0;
 const out=new Uint8Array(s.length/4*3-padding);let pos=0;
 for(let i=0;i<s.length;i+=262144){const raw=atob(s.slice(i,i+262144));for(let j=0;j<raw.length;j++)out[pos++]=raw.charCodeAt(j);}
 return out;
}
function resource(id){const el=$('data_'+id);if(!el)throw Error('Recurso ausente: '+id);return bytesFromBase64(el.textContent);}
async function decodeFloat(id){
 const bytes=resource(id);
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
 const raw=await new Response(stream).arrayBuffer();
 const model=id.slice(1);if(raw.byteLength!==D.w*D.h*4)throw Error('Tamanho de elevação inválido: '+model);
 if(D.models[model].codec==='xor32'){const a=new Uint32Array(raw);for(let r=0;r<D.h;r++){const end=(r+1)*D.w;for(let i=r*D.w+1;i<end;i++)a[i]^=a[i-1];}}
 return new Float32Array(raw);
}
function initTiles(){
 const w=D.w,h=D.h,K=D.tileCells;
 for(let r=0;r<h-1;r+=K)for(let c=0;c<w-1;c+=K){
  const r2=Math.min(h-1,r+K),c2=Math.min(w-1,c+K);
  const x0=((c+.5)/w-.5)*D.width/scale,x1=((c2+.5)/w-.5)*D.width/scale;
  const y0=(.5-(r2+.5)/h)*D.height/scale,y1=(.5-(r+.5)/h)*D.height/scale;
  tiles.push({r,c,r2,c2,x0,x1,y0,y1,mesh:null,stride:0});
 }
}
function dropTile(t){if(t.mesh){group.remove(t.mesh);t.mesh.geometry.dispose();t.mesh=null;}t.stride=0;}
function buildTile(t,stride){
 const z=heights[activeModel],w=D.w,h=D.h,rows=[],cols=[];
 for(let r=t.r;r<t.r2;r+=stride)rows.push(r);rows.push(t.r2);
 for(let c=t.c;c<t.c2;c+=stride)cols.push(c);cols.push(t.c2);
 const nr=rows.length,nc=cols.length,N=nr*nc,pos=new Float32Array(N*3),uv=new Float32Array(N*2),ok=new Uint8Array(N);
 for(let j=0;j<nr;j++)for(let k=0;k<nc;k++){
  const i=j*nc+k,r=rows[j],c=cols[k],u=(c+.5)/w,v=1-(r+.5)/h,a=z[r*w+c];
  pos[i*3]=(u-.5)*D.width/scale;pos[i*3+1]=(v-.5)*D.height/scale;pos[i*3+2]=Number.isFinite(a)?(a-z0)/scale:0;
  uv[i*2]=u;uv[i*2+1]=v;ok[i]=Number.isFinite(a)?1:0;
 }
 const idx=new Uint32Array((nr-1)*(nc-1)*6);let n=0;
 for(let j=0;j<nr-1;j++)for(let k=0;k<nc-1;k++){
  const a=j*nc+k,b=a+1,e=a+nc,d=e+1;
  if(stride>1){if(!(ok[a]&&ok[b]&&ok[e]&&ok[d]))continue;let valid=true;for(let r=rows[j];r<=rows[j+1]&&valid;r++)for(let c=cols[k];c<=cols[k+1];c++)if(!Number.isFinite(z[r*w+c])){valid=false;break;}if(!valid)continue;}
  if(ok[a]&&ok[e]&&ok[b]){idx[n++]=a;idx[n++]=e;idx[n++]=b;}
  if(ok[b]&&ok[e]&&ok[d]){idx[n++]=b;idx[n++]=e;idx[n++]=d;}
 }
 t.stride=stride;if(!n)return;
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));geo.setIndex(new THREE.BufferAttribute(idx.subarray(0,n),1));geo.computeBoundingBox();geo.computeBoundingSphere();
 t.mesh=new THREE.Mesh(geo,material);group.add(t.mesh);
}
const frustum=new THREE.Frustum(),pv=new THREE.Matrix4(),tileBox=new THREE.Box3();
function updateTerrain(){
 if(!material||!heights[activeModel])return;
 camera.updateMatrixWorld(true);pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(pv);
 // Aproximacao conservadora da distancia ao terreno: considera o bloco mais proximo visivel.
 const ex=group.scale.z,lo=(D.vmin-z0)/scale*ex,hi=(D.vmax-z0)/scale*ex;
 const visible=[];let near=Infinity;
 for(const t of tiles){tileBox.min.set(t.x0,t.y0,lo);tileBox.max.set(t.x1,t.y1,hi);if(frustum.intersectsBox(tileBox)){visible.push(t);near=Math.min(near,tileBox.distanceToPoint(camera.position));}}
 const set=new Set(visible),native=$('terrainQuality').value==='native'&&!smoothOrbit();
 const pixels=Math.max(1,renderer.domElement.height),mpp=Math.max(.00001,near)*2*Math.tan(rad(camera.fov)/2)*scale/pixels;
 // Ultra: amostra geometrica menor que um pixel da tela, ate 15 m.
 let stride=native?1:Math.max(1,Math.min(64,2**Math.floor(Math.log2(Math.max(1,mpp*.85/15)))));
 const budget=smoothOrbit()?D.orbitMaxVertices:D.maxVisibleVertices;
 const verticesAt=s=>visible.reduce((n,t)=>n+(Math.ceil((t.r2-t.r)/s)+1)*(Math.ceil((t.c2-t.c)/s)+1),0);
 while(stride<256&&verticesAt(stride)>budget)stride*=2;
 // Descarta blocos antigos antes de alocar novos; mantém memória previsível durante zoom.
 for(const t of tiles)if(!set.has(t)||t.stride!==stride)dropTile(t);
 activeTriangles=0;for(const t of visible){if(t.stride!==stride)buildTile(t,stride);if(t.mesh)activeTriangles+=t.mesh.geometry.index.count/3;}
 lastStride=stride;$('lodBadge').textContent=`Malha na tela: ${15*stride} m${stride===1?' · nativa':' · adaptativa'}`;$('terrainStatus').textContent=`Passo geométrico ${15*stride} m · ${activeTriangles.toLocaleString('pt-BR')} triângulos · ${stride===1?'grade nativa':'LOD de visualização'} · ${renderer.domElement.width} × ${renderer.domElement.height} tela`;
}
async function texture(name,keepEncoded=false){
 const m=D.textureMeta[name],limit=renderer.capabilities.maxTextureSize;
 const url=URL.createObjectURL(new Blob([resource(name)],{type:m.mime}));
 let image;try{image=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Imagem inválida: '+name));im.src=url;});}finally{URL.revokeObjectURL(url);}
 let source=image;
 if(Math.max(image.width,image.height)>limit){
  const f=limit/Math.max(image.width,image.height),c=document.createElement('canvas');c.width=Math.max(1,Math.floor(image.width*f));c.height=Math.max(1,Math.floor(image.height*f));const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=!categoricalName(name);ctx.drawImage(image,0,0,c.width,c.height);source=c;
 }
 const t=new THREE.Texture(source);t.colorSpace=THREE.NoColorSpace;t.needsUpdate=true;
 const categorical=categoricalName(name);
 t.magFilter=categorical?THREE.NearestFilter:THREE.LinearFilter;t.generateMipmaps=!categorical&&renderer.capabilities.isWebGL2;t.minFilter=categorical?THREE.NearestFilter:t.generateMipmaps?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;t.anisotropy=categorical?1:Math.min(8,renderer.capabilities.getMaxAnisotropy());
 if(!keepEncoded)tex[name]=t;return t;
}
function uploadTexture(t,name){renderer.initTexture(t);const gl=renderer.getContext(),code=gl.getError();if(code!==gl.NO_ERROR)throw Error('WebGL '+code+' ao carregar '+name);}
function freeTexture(name){if(tex[name]){tex[name].dispose();delete tex[name];}}
// PCA: um unico sampler, uma textura ativa. As cinco imagens ficam embutidas
// no HTML e sao decodificadas sob demanda, sem requisicoes externas.
function releasePca(){
 material.uniforms.aPca.value=0;material.uniforms.tPca.value=tex.rgb;
 if(pcaTexture){pcaTexture.dispose();pcaTexture=null;}
 activePca='';mark();
}
async function selectPca(){
 if(pcaBusy||modelBusy)return;
 pcaBusy=true;for(const k of ['DTM','DSM'])$('choose'+k).disabled=true;
 const select=$('pcaSelect'),note=$('pcaNote');
 try{
  while(select.value!==activePca){
   const id=select.value;releasePca();update();
   if(!id){note.textContent='Selecione uma composição. Stretch original de 1 SD.';break;}
   const entry=pcaCatalog.get(id);note.textContent='Carregando '+entry.label+' …';
   let candidate=null;
   try{
    candidate=await texture(id,true);
    if(select.value!==id){candidate.dispose();continue;}
    renderer.initTexture(candidate);
    const gl=renderer.getContext(),code=gl.getError();if(code!==gl.NO_ERROR)throw Error('WebGL '+code+' ao carregar '+entry.label);
    pcaTexture=candidate;activePca=id;
    material.uniforms.tPca.value=candidate;material.uniforms.uvPca.value.set(...D.textureMeta[id].uv);
    const m=D.textureMeta[id];note.textContent=entry.note+' · '+candidate.image.width+' × '+candidate.image.height+' px · '+m.step_m.map(x=>x.toFixed(1)).join(' × ')+' m (grade preparada)';
    update();
   }catch(err){
    if(candidate&&candidate!==pcaTexture)candidate.dispose();releasePca();
    if(select.value===id){select.value='';$('pcaVisible').checked=false;note.textContent='Falha em '+entry.label+': '+(err.message||String(err));update();break;}
   }
  }
 }finally{pcaBusy=false;for(const k of ['DTM','DSM'])$('choose'+k).disabled=false;if(!select.value&&note.textContent.startsWith("Carregando"))note.textContent="Selecione uma composição. Stretch original de 1 SD.";}
}
function buildControls(){
 const pcaSelect=$('pcaSelect');for(const a of D.pca){const option=document.createElement('option');option.value=a.id;option.textContent=a.label+' | 1 SD';pcaSelect.append(option);}
 const host=$('auxControls');for(const a of aux){const wrap=document.createElement('div');wrap.className='layer';const label=document.createElement('label'),cb=document.createElement('input'),out=document.createElement('output'),slider=document.createElement('input'),note=document.createElement('small');cb.type='checkbox';cb.id='on_'+a.id;out.id='out_'+a.id;out.textContent='100%';label.append(cb,document.createTextNode(' '+a.label+' '),out);slider.type='range';slider.id='op_'+a.id;slider.min=0;slider.max=100;slider.value=100;note.textContent=a.note;wrap.append(label,slider,note);host.append(wrap);}
 $('geoCount').textContent=D.geology.units.length+' unidades · '+D.geology.features.length+' polígonos/feições';
 $('geoLegendButton').onclick=()=>{$('geoLegend').classList.toggle('open');$('geoLegendButton').setAttribute('aria-expanded',String($('geoLegend').classList.contains('open')));if($('geoLegend').classList.contains('open')){$('geology').checked=true;update();}};$('closeGeoLegend').onclick=()=>{$('geoLegend').classList.remove('open');$('geoLegendButton').setAttribute('aria-expanded','false');$('geoLegendButton').focus();};
 $('geoSearch').addEventListener('input',renderGeoLegend);
 $('geoAll').onclick=()=>{geoEnabled=new Set(D.geology.units.map(u=>u.id));applyGeoFilter();};$('geoNone').onclick=()=>{geoEnabled.clear();applyGeoFilter();};$('geoOnly').onclick=()=>{geoEnabled=new Set(filteredGeo().map(u=>u.id));applyGeoFilter();};
}
function norm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
function filteredGeo(){const q=norm($('geoSearch').value);return D.geology.units.filter(u=>norm([u.name,u.lith].join(' ')).includes(q));}
function refreshGeoPalette(){const units=new Map(D.geology.units.map(u=>[u.id,u]));geoPaletteBytes.fill(0);for(let i=0;i<D.geology.features.length;i++){const f=D.geology.features[i],u=units.get(f.unit),offset=(i+1)*4;geoPaletteBytes.set([...u.rgb,geoEnabled.has(u.id)?255:0],offset);}geoPalette.needsUpdate=true;mark();}
function applyGeoFilter(){refreshGeoPalette();renderGeoLegend();}
function renderGeoLegend(){const host=$('geoRows'),filtered=filteredGeo();host.replaceChildren();$('geoSummary').textContent=`${geoEnabled.size} de ${D.geology.units.length} unidades visíveis · ${filtered.length} resultados`;for(const u of filtered){const row=document.createElement('label'),cb=document.createElement('input'),sw=document.createElement('span'),info=document.createElement('span'),title=document.createElement('b'),desc=document.createElement('small');cb.type='checkbox';cb.checked=geoEnabled.has(u.id);cb.onchange=()=>{if(cb.checked)geoEnabled.add(u.id);else geoEnabled.delete(u.id);refreshGeoPalette();$('geoSummary').textContent=`${geoEnabled.size} de ${D.geology.units.length} unidades visíveis · ${filtered.length} resultados`;};sw.className='swatch';sw.style.backgroundColor='rgb('+u.rgb.join(',')+')';title.textContent=u.name||'Nome da unidade não informado';desc.textContent='Litotipos: '+(u.lith||'Não informados na base');info.append(title,desc);row.append(cb,sw,info);host.append(row);}}
async function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.setClearColor(0x08131b,0);gd.appendChild(renderer.domElement);renderer.domElement.addEventListener("webglcontextlost",e=>{e.preventDefault();running=false;lastOrbit=null;dirty=false;$("error").textContent="Contexto WebGL perdido. Reabra o HTML em um navegador WebGL2 com memória gráfica suficiente. Recarregue a página para restaurar o visualizador; os dados originais permanecem no arquivo.";}); if(!renderer.capabilities.isWebGL2)throw Error("O modelo 3D requer WebGL2."); if(renderer.capabilities.maxTextures<7+aux.length)throw Error("GPU com unidades de textura insuficientes. Abra em navegador com WebGL2.");
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{$("error").textContent="Erro de shader: "+(gl.getProgramInfoLog(program)||gl.getShaderInfoLog(fs)||"WebGL");};
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(42,1,.001,100);camera.up.set(0,0,1);group=new THREE.Group();scene.add(group);
 for(const name of [...names,'hillOriginal',...auxNames,'geoId']){ $('error').textContent='Carregando textura: '+name; await texture(name);uploadTexture(tex[name],name);if(!['hyp','hill','hillOriginal'].includes(name))$('data_'+name).remove();await new Promise(resolve=>requestAnimationFrame(resolve)); }
 $('error').textContent='Carregando elevação DTM…';heights.DTM=await decodeFloat('zDTM');
 if(heights.DTM.length!==D.w*D.h)throw Error('Grade GEM binária incompatível');
 initTiles();
 const uniforms={sun:{value:new THREE.Vector3()},original:{value:1},lo:{value:D.models.DTM.lo},hi:{value:D.models.DTM.hi}};
 names.forEach(k=>{uniforms['t'+k]={value:tex[k]};uniforms['a'+k]={value:0};});uniforms.toriginal={value:tex.hillOriginal};
 uniforms.uvrgb={value:new THREE.Vector4(...D.textureMeta.rgb.uv)};
 uniforms.tPca={value:tex.rgb};uniforms.aPca={value:0};uniforms.uvPca={value:new THREE.Vector4(1,1,0,0)};
 for(const a of aux){uniforms['t_'+a.id]={value:tex[a.id]};uniforms['a_'+a.id]={value:0};uniforms['uv_'+a.id]={value:new THREE.Vector4(...D.textureMeta[a.id].uv)};}
 const pw=256,ph=Math.max(1,Math.ceil((D.geology.features.length+1)/pw));
 if(ph>renderer.capabilities.maxTextureSize)throw Error('Tabela geológica excede a capacidade da GPU.');
 geoPaletteBytes=new Uint8Array(pw*ph*4);geoPalette=new THREE.DataTexture(geoPaletteBytes,pw,ph,THREE.RGBAFormat,THREE.UnsignedByteType);geoPalette.magFilter=geoPalette.minFilter=THREE.NearestFilter;geoPalette.generateMipmaps=false;geoPalette.colorSpace=THREE.NoColorSpace;
 uniforms.tGeoId={value:tex.geoId};uniforms.tGeoPal={value:geoPalette};uniforms.geoPalSize={value:new THREE.Vector2(pw,ph)};uniforms.geoTexel={value:new THREE.Vector2(1/tex.geoId.image.width,1/tex.geoId.image.height)};uniforms.aGeo={value:0};uniforms.geoEdges={value:1};
 buildControls();refreshGeoPalette();renderGeoLegend();

 material=new THREE.ShaderMaterial({uniforms,side:THREE.DoubleSide,transparent:false,depthWrite:true,depthTest:true,vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`
 varying vec2 vUv;uniform sampler2D thyp,trgb,thill,toriginal;
 uniform float ahyp,argb,ahill,original,lo,hi;uniform vec3 sun;uniform vec4 uvrgb;
 uniform sampler2D tPca;uniform float aPca;uniform vec4 uvPca;
  ${aux.map(a=>`uniform sampler2D t_${a.id}; uniform float a_${a.id}; uniform vec4 uv_${a.id};`).join('\n')}
  uniform sampler2D tGeoId,tGeoPal;uniform vec2 geoPalSize,geoTexel;uniform float aGeo,geoEdges;
  float gid(vec2 uv){vec3 x=floor(texture2D(tGeoId,uv).rgb*255.+.5);return dot(x,vec3(1.,256.,65536.));}
  vec4 geoColor(float id){vec2 p=vec2(mod(id,geoPalSize.x),floor(id/geoPalSize.x));return texture2D(tGeoPal,(p+.5)/geoPalSize);}
  vec3 drapeGeo(vec3 c){if(aGeo<=0.)return c;float id=gid(vUv);vec4 g=geoColor(id);if(g.a<=0.)return c;float edge=0.;if(geoEdges>.5){edge=max(edge,step(.5,abs(id-gid(vUv+vec2(geoTexel.x,0.)))));edge=max(edge,step(.5,abs(id-gid(vUv-vec2(geoTexel.x,0.)))));edge=max(edge,step(.5,abs(id-gid(vUv+vec2(0.,geoTexel.y)))));edge=max(edge,step(.5,abs(id-gid(vUv-vec2(0.,geoTexel.y)))));}return mix(c,mix(g.rgb,vec3(.08,.13,.18),edge*.8),aGeo*g.a);}
 vec3 blend(vec3 base,sampler2D t,float a,vec4 tr){if(a<=0.)return base;vec2 uv=vUv*tr.xy+tr.zw;if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return base;vec4 s=texture2D(t,uv);return mix(base,s.rgb,a*s.a);}
 void main(){vec3 c=vec3(0.62745);c=blend(c,thyp,ahyp,vec4(1.,1.,0.,0.));c=blend(c,trgb,argb,uvrgb);${aux.filter(a=>a.id!=='hydro').map(a=>`c=blend(c,t_${a.id},a_${a.id},uv_${a.id});`).join('')}c=blend(c,tPca,aPca,uvPca);c=drapeGeo(c);if(ahill>0.){float raw;if(original>.5){raw=texture2D(toriginal,vUv).r*255.;}else{vec3 normal=normalize(texture2D(thill,vUv).rgb*2.-1.);raw=255.*max(0.,dot(normal,sun));}float shade=clamp((raw-lo)/max(hi-lo,.001),0.,1.);c=mix(c,vec3(shade),ahill);}c=blend(c,t_hydro,a_hydro,uv_hydro);gl_FragColor=vec4(c,1.);}`});
 async function selectModel(kind){
  if(modelBusy||pcaBusy)return;
  const model=D.models[kind],suffix=kind==='DTM'?'':'DSM',old=activeModel,oldSuffix=old==='DTM'?'':'DSM';
  if(kind!==old){
   modelBusy=true;pause();hideInspect();$('pcaSelect').disabled=true;for(const k of ['DTM','DSM'])$('choose'+k).disabled=true;
   try{
    $('error').textContent='Carregando '+kind+'…';
    heights[kind]=await decodeFloat('z'+kind);if(heights[kind].length!==D.w*D.h)throw Error('Grade GEM inválida: '+kind);
    for(const k of ['hyp','hill','hillOriginal']){await texture(k+suffix);uploadTexture(tex[k+suffix],k+suffix);await new Promise(resolve=>requestAnimationFrame(resolve));}
    for(const t of tiles)dropTile(t);activeModel=kind;
    for(const k of ['hyp','hill'])uniforms['t'+k].value=tex[k+suffix];uniforms.toriginal.value=tex['hillOriginal'+suffix];
    for(const k of ['hyp','hill','hillOriginal'])freeTexture(k+oldSuffix);delete heights[old];$('error').textContent='';
   }catch(e){for(const k of ['hyp','hill','hillOriginal'])freeTexture(k+suffix);delete heights[kind];$('error').textContent='Falha ao trocar modelo: '+e.message;return;}
   finally{modelBusy=false;$('pcaSelect').disabled=false;for(const k of ['DTM','DSM'])$('choose'+k).disabled=false;}
  }
  uniforms.lo.value=model.lo;uniforms.hi.value=model.hi;
  $('lo').textContent=D.vmin.toFixed(0);$('hi').textContent=D.vmax.toFixed(0);
  for(const k of ['DTM','DSM'])$('choose'+k).setAttribute('aria-pressed',String(k===kind));
  $('modelNote').textContent=kind==='DTM'?'DTM · terreno':'DSM · superfície';syncViewInfo();
  clearInspect();mark();
 }

 // Camera-only navigation: native grid, texture transforms and elevation samples stay unchanged.
 let drag=null;const canvas=renderer.domElement,pointers=new Map();let gesture=null,gestureUsed=false;
 canvas.tabIndex=0;canvas.setAttribute('role','region');canvas.setAttribute('aria-label','Visualizador de terreno 3D');canvas.setAttribute('aria-describedby','canvasHelp');
 const panCamera=(dx,dy)=>{
  camera.updateMatrixWorld(true);
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  const factor=2*distance*Math.tan(rad(camera.fov)/2)/Math.max(1,gd.clientHeight);
  target.addScaledVector(right,-dx*factor);target.addScaledVector(up,dy*factor);
 };
 const touchPair=()=>{const p=[...pointers.values()];return{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.max(1,Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y))};};
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{
  if(modelBusy||!terrainReady)return;e.preventDefault();pause();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){gestureUsed=false;drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,pan:e.button===2||e.button===1||e.shiftKey};}
  else{gestureUsed=true;drag=null;gesture=touchPair();}clearInspect();
 });
 canvas.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size>=2){
   const next=touchPair();if(gesture){distance=Math.max(.03,Math.min(8,distance*gesture.d/next.d));panCamera(next.x-gesture.x,next.y-gesture.y);}gesture=next;cameraUpdate();return;
  }
  if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
  if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4)drag.moved=true;
  if(drag.moved){if(drag.pan)panCamera(dx,dy);else{yaw-=dx*.006;pitch=Math.max(.015,Math.min(Math.PI/2-.001,pitch+dy*.006));}cameraUpdate();}
 });
 const finishPointer=(e,cancel=false)=>{
  if(!pointers.has(e.pointerId))return;
  if(!cancel&&drag&&!drag.moved&&!drag.pan&&!gestureUsed)inspect(e,true);
  pointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
  gesture=pointers.size>=2?touchPair():null;drag=null;
  if(pointers.size===1){const p=[...pointers.values()][0];drag={x:p.x,y:p.y,startX:p.x,startY:p.y,moved:true,pan:false};}
 };
 canvas.addEventListener('pointerup',e=>finishPointer(e));canvas.addEventListener('pointercancel',e=>finishPointer(e,true));
 canvas.addEventListener('lostpointercapture',e=>finishPointer(e,true));
 canvas.addEventListener('wheel',e=>{e.preventDefault();clearInspect();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?gd.clientHeight:1);zoomView(Math.exp(Math.max(-1,Math.min(1,delta*.001))));},{passive:false});
 canvas.addEventListener('keydown',e=>{
  if(!terrainReady||e.ctrlKey||e.metaKey||e.altKey)return;
  let handled=true;
  if(e.key==='+'||e.key==='=')zoomView(.85);
  else if(e.key==='-'||e.key==='_')zoomView(1/.85);
  else if(e.key==='Home')fitTerrain();
  else if(e.key.toLowerCase()==='t')reset(true);
  else if(e.key.toLowerCase()==='n')northView();
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   pause();const dx=e.key==='ArrowLeft'?-24:e.key==='ArrowRight'?24:0,dy=e.key==='ArrowUp'?-24:e.key==='ArrowDown'?24:0;
   if(e.shiftKey)panCamera(dx,dy);else{yaw-=dx*.004;pitch=Math.max(.015,Math.min(Math.PI/2-.001,pitch+dy*.004));}cameraUpdate();
  }else handled=e.key==='Escape';
  if(handled){e.preventDefault();clearInspect();}
 });

 const sampleCanvas=document.createElement('canvas');sampleCanvas.width=sampleCanvas.height=1;
 const sampleCtx=sampleCanvas.getContext('2d',{willReadFrequently:true});sampleCtx.imageSmoothingEnabled=false;
 function pixel(name,u,v){
  const tr=D.textureMeta[name].uv,im=tex[name].image;u=u*tr[0]+tr[2];v=v*tr[1]+tr[3];
  if(u<0||u>1||v<0||v>1)return new Uint8ClampedArray(4);
  const x=Math.min(im.width-1,Math.max(0,Math.floor(u*im.width))),y=Math.min(im.height-1,Math.max(0,Math.floor((1-v)*im.height)));
  sampleCtx.clearRect(0,0,1,1);sampleCtx.drawImage(im,x,y,1,1,0,0,1,1);return sampleCtx.getImageData(0,0,1,1).data;
 }
 const ray=new THREE.Raycaster(),pointer=new THREE.Vector2(),box=$('inspect');
 let hoverTimer=null,pinnedInspect=false;
 function hideInspect(){clearTimeout(hoverTimer);hoverTimer=null;if(!pinnedInspect)box.style.display='none';}
 function clearInspect(){pinnedInspect=false;box.classList.remove('pinned');hideInspect();}
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){clearInspect();}});
 for(const id of ['zoomIn','zoomOut','fitView','northView','realScale','chooseDTM','chooseDSM','reset','top','rot','panel','clearAux'])$(id).addEventListener('click',clearInspect);
 document.querySelector('aside').addEventListener('input',clearInspect);
 document.querySelector('aside').addEventListener('change',clearInspect);

 // A inspecao usa somente atributos selecionados. O GeoJSON e a legenda nao mudam.
 function attrKey(s){return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
 function geologyRows(attrs){
  const index=new Map();
  const usable=v=>v!==null&&v!==undefined&&!/^(?:\s*|null|none|nan|n\/a|<null>|-)$/i.test(String(v).trim());
  for(const [k,v] of Object.entries(attrs||{}))if(usable(v)){const id=attrKey(k);if(!index.has(id))index.set(id,[]);index.get(id).push(String(v).trim());}
  const norm=v=>String(v).normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
  const unique=vs=>{const seen=new Set();return vs.filter(v=>{const k=norm(v);if(seen.has(k))return false;seen.add(k);return true;});};
  const values=aliases=>unique(aliases.flatMap(a=>index.get(attrKey(a))||[]));
  const first=aliases=>values(aliases)[0]||'';
  const joined=aliases=>values(aliases).join('; ');
  const range=(min,max)=>{const a=first(min),b=first(max);return a&&b&&norm(a)!==norm(b)?a+' – '+b:(a||b);};
  const out=[];const add=(k,v,optional=false)=>{if(v)out.push([k,v,optional]);};
  add('Unidade',first(['Nome da unidade','NOME_UNIDADE','NOME_UNID','NOME_UNIDA','NOME_UNI','UNIDADE','UNID_GEO','NOME_UN','UNIDADE_GEOLOGICA','UNIT_NAME']));
  // O campo agregado da V7 contem todos os litotipos validos da feicao.
  const lith=first(['Litotipos'])||joined(['LITOTIPO','LITOTIPO1','LITOTIPO2','LITOTIPO3','LITOTIPO4','LITOTIPO5','LITOTIPOS_PRINCIPAIS','LITOLOGIA','LITOLOGIAS','LITHOLOGY']);
  add('Litotipos',lith);
  add('Classe de rocha',joined(['Classe de rocha','CLASSE_ROC','CLASSE_ROCHA','CLASSE_R_1']));
  add('Subclasse',joined(['BB_SUBCLAS','BB_SUBCL_1','BB_SUBCLASSE','SUBCLASSE','SUBCLASSE_ROCHA']));
  add('Idade (mín.–máx.)',range(['IDADE_MIN','IDADE_MINIMA','IDADE_MI'],['IDADE_MAX','IDADE_MAXIMA','IDADE_MA']));
  const eon=joined(['EON_IDAD_1','EON_IDAD_M','EON_MINIMO','EON_MAXIMO','EON']);
  const era=range(['ERA_MINIMA','ERA_MIN','ERA_MI'],['ERA_MAXIMA','ERA_MAX','ERA_MA'])||first(['ERA']);
  const period=range(['PERIODO_MI','PERIODO_MIN','PERIODO_MINIMO'],['PERIODO_MA','PERIODO_MAX','PERIODO_MAXIMO'])||first(['PERIODO']);
  add('Cronoestratigrafia',unique([eon,era,period].filter(Boolean)).join(' / '));
  add('Ambiente tectônico',joined(['AMBIENTE_T','AMBIENTE_TECTONICO','AMBIENTE_TECT']),true);
  add('Entidade tectônica',joined(['ENTIDADE_T','ENTIDADE_TECTONICA']),true);
  add('Associação magmática',joined(['ASSOC_MAGM','ASSOCIACAO_MAGMATICA']),true);
  add('Fonte magmática',joined(['FONTE_MAGM','FONTE_MAGMATICA']),true);
  return out;
 }
 function inspect(e,pin=false){
  if(running||modelBusy||drag&&drag.moved){hideInspect();return;}
  if(pinnedInspect&&!pin)return;
  const rect=canvas.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
  scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);ray.setFromCamera(pointer,camera);
  const hit=ray.intersectObjects(tiles.filter(t=>t.mesh).map(t=>t.mesh),false)[0];if(!hit||!hit.uv){if(pin)clearInspect();else hideInspect();return;}
  const p=hit.object.worldToLocal(hit.point.clone()),u=hit.uv.x,v=hit.uv.y;

  const E=p.x*scale+D.xc,N=p.y*scale+D.yc;

   const nr=Math.min(D.h-1,Math.max(0,Math.floor((1-v)*D.h))),nc=Math.min(D.w-1,Math.max(0,Math.floor(u*D.w))),nz=heights[activeModel][nr*D.w+nc];
   const sampleE=D.xc+((nc+.5)/D.w-.5)*D.width,sampleN=D.yc+(.5-(nr+.5)/D.h)*D.height;
   const rows=[['Cursor · UTM 24S',`E ${E.toFixed(2)} m | N ${N.toFixed(2)} m`],['Centro da amostra · UTM 24S',`E ${sampleE.toFixed(2)} m | N ${sampleN.toFixed(2)} m`],['Altitude '+activeModel+' · EGM2008',Number.isFinite(nz)?`${nz.toFixed(2)} m`:'Sem dado'],['Grade de elevação',`15 × 15 m · linha ${nr+1}, coluna ${nc+1}`]];
   const coordinateText=`${D.crs} | SIRGAS 2000 / UTM 24S\nE: ${sampleE.toFixed(2)} m\nN: ${sampleN.toFixed(2)} m\nAltitude ${activeModel} (EGM2008): ${Number.isFinite(nz)?nz.toFixed(2)+' m':'Sem dado'}\nGrade: 15 × 15 m | linha ${nr+1}, coluna ${nc+1}`;

   if($('geology').checked){
    const g=pixel('geoId',u,v),fid=g[0]+256*g[1]+65536*g[2],f=D.geology.features[fid-1];
    if(f&&geoEnabled.has(f.unit)){const selected=geologyRows(f.attrs);if(selected.length)rows.push(...selected);else rows.push(['Geologia','Sem atributos selecionados disponíveis']);}
    else rows.push(['Geologia','Sem unidade visível']);
   }
   // Cores RGB renderizadas nao sao medidas fisicas; nao entram na inspecao.
   if(aux.some(a=>a.id==='hydro'&&$('on_'+a.id).checked)&&pixel('hydro',u,v)[3])rows.push(['Hidrografia','Feição hidrográfica na textura',true]);
   pinnedInspect=pin;box.classList.toggle('pinned',pin);box.setAttribute('role',pin?'region':'tooltip');box.setAttribute('aria-label','Inspeção da amostra original');
   box.replaceChildren();box.classList.remove('compact');const heading=document.createElement('div');heading.className='inspect-title';const title=document.createElement('b');title.textContent=pin?'AMOSTRA FIXADA':'INSPEÇÃO DO TERRENO';heading.append(title);
   if(pin){const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','Fechar inspeção');close.onclick=()=>{clearInspect();canvas.focus({preventScroll:true});};heading.append(close);}box.append(heading);

   const optionalRows=[];
   for(const [k,val,optional] of rows){const row=document.createElement('div');row.className='ir';const key=document.createElement('b');key.textContent=k+': ';const value=document.createElement('span');value.className='iv';value.textContent=val;row.append(key,value);box.append(row);if(optional)optionalRows.push(row);}
   const hint=document.createElement('small');hint.className='inspect-hint';hint.textContent=pin?'Elevação da amostra original, independente do exagero vertical.':'Clique para fixar e copiar a amostra.';box.append(hint);
   const actions=document.createElement('div');actions.className='inspect-actions';const copy=document.createElement('button');copy.textContent='Copiar coordenadas';copy.onclick=async()=>{
    try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(coordinateText);showToast('Coordenadas da amostra copiadas.');}
    catch{const area=document.createElement('textarea');area.value=coordinateText;area.setAttribute('aria-label','Coordenadas para copiar');area.style.cssText='width:100%;height:110px;margin-top:10px;background:#132a36;color:#edf4f5;border:1px solid #45616f';box.append(area);area.focus();area.select();showToast('Selecione e copie as coordenadas.');}
   };actions.append(copy);box.append(actions);
   box.style.display='block';box.scrollTop=0;

   // Primeiro compacta; se necessario, remove somente atributos secundarios.
   // Atributos-chave nao sao truncados; overflow e a ultima alternativa.
   if(box.scrollHeight>box.clientHeight+1)box.classList.add('compact');
   while(box.scrollHeight>box.clientHeight+1&&optionalRows.length)optionalRows.pop().remove();
 }
 canvas.addEventListener('pointermove',e=>{hideInspect();if(drag||running||modelBusy||pinnedInspect||e.pointerType==='touch')return;const point={clientX:e.clientX,clientY:e.clientY};hoverTimer=setTimeout(()=>inspect(point),400);});
 for(const event of ['pointerleave','pointercancel'])canvas.addEventListener(event,hideInspect);

 names.forEach((k,i)=>{for(const id of [k,sliders[i]])$(id).addEventListener('input',update);});
 for(const a of aux)for(const id of ['on_'+a.id,'op_'+a.id])$(id).addEventListener('input',update);
 for(const id of ['geology','geoOpacity','geoEdges'])$(id).addEventListener('input',update);
 $('pcaSelect').addEventListener('change',()=>{$('pcaVisible').checked=!!$('pcaSelect').value;selectPca();});$('pcaVisible').addEventListener('change',()=>{if($('pcaVisible').checked&&!$('pcaSelect').value){$('pcaVisible').checked=false;$('pcaSelect').focus();}update();});$('pcaOpacity').addEventListener('input',update);
 $('clearAux').onclick=()=>{aux.forEach(a=>$('on_'+a.id).checked=false);$('geology').checked=false;$('pcaVisible').checked=false;update();};for(const id of ['ex','az'])$(id).addEventListener('input',update);
 $('terrainQuality').onchange=()=>{hideInspect();mark();};$('rot').onclick=()=>{if(running)pause();else startOrbit();};$('speed').onchange=()=>{orbitSpeed=+$('speed').value;};$('orbitQuality').onchange=()=>{if(running){setOrbitQuality();lastOrbit=null;lastStats=0;frames=0;}};$('reset').onclick=()=>reset();$('top').onclick=()=>reset(true);
 // Panel and fullscreen controls are initialized by prepareInterface().

 $('chooseDTM').onclick=()=>selectModel('DTM');$('chooseDSM').onclick=()=>selectModel('DSM');await selectModel('DTM');
 $('status').textContent=`${D.crs} | Malha ${D.grid} | grade de elevação 15 m · malha adaptativa | RGB ${tex.rgb.image.width} × ${tex.rgb.image.height} | Hillshade ${tex.hillOriginal.image.width} × ${tex.hillOriginal.image.height} | anisotropia ${Math.min(8,renderer.capabilities.getMaxAnisotropy())}× | GPU: limite ${renderer.capabilities.maxTextureSize} px | ${D.note}`;

 new ResizeObserver(()=>requestAnimationFrame(()=>resize())).observe(gd);resize();update();reset();updateTerrain();readyInterface();$('error').textContent='';renderer.render(scene,camera);const gl=renderer.getContext();const code=gl.getError();if(code!==gl.NO_ERROR)throw Error('WebGL '+code+' no primeiro quadro');requestAnimationFrame(loop);
}
let terrainReady=false,toastTimer=null;
const mobileLayout=()=>matchMedia('(max-width:760px)').matches;
function showToast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2600);}
function syncViewInfo(){
 $('modelBadge').textContent=activeModel==='DTM'?'DTM · terreno':'DSM · superfície';
 const ex=Number($('ex').value);$('exaggerationBadge').textContent=ex===1?'Vertical 1× · escala real':`Vertical ${ex.toLocaleString('pt-BR')}× · exagerada`;
 $('realScale').disabled=ex===1;
 $('rot').setAttribute('aria-pressed',String(running));
}
function fitTerrain(){
 if(!camera||!group)return;pause();
 target.set(0,0,((D.vmin+D.vmax)/2-z0)/scale*group.scale.z);cameraUpdate();
 camera.updateMatrixWorld(true);
 const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
 const outward=new THREE.Vector3().subVectors(camera.position,target).normalize();
 const ty=Math.tan(rad(camera.fov)/2),tx=ty*camera.aspect;let d=.03;
 for(const x of [-D.width/(2*scale),D.width/(2*scale)])for(const y of [-D.height/(2*scale),D.height/(2*scale)])for(const z of [D.vmin,D.vmax]){
  const p=new THREE.Vector3(x,y,(z-z0)/scale*group.scale.z).sub(target),depth=p.dot(outward);
  d=Math.max(d,Math.abs(p.dot(right))/tx+depth,Math.abs(p.dot(up))/ty+depth);
 }
 distance=Math.max(.03,Math.min(8,d*1.14));cameraUpdate();
}
function zoomView(factor){if(!terrainReady)return;pause();distance=Math.max(.03,Math.min(8,distance*factor));cameraUpdate();}
function northView(){if(!terrainReady)return;pause();yaw=-Math.PI/2;cameraUpdate();}
function setPanel(open){
 if(mobileLayout()){document.body.classList.toggle('panel-open',open);document.body.classList.remove('hidden');}
 else document.body.classList.toggle('hidden',!open);
 $('panel').setAttribute('aria-expanded',String(open));
 const panel=document.querySelector('aside');panel.inert=!open;panel.setAttribute('aria-hidden',String(!open));
 requestAnimationFrame(()=>resize(true));
}
function prepareInterface(){
 document.querySelector('main').setAttribute('aria-busy','true');$('error').classList.add('loading');
 const watch=new MutationObserver(()=>{
  const message=$('error').textContent;
  $('error').classList.toggle('loading',/^(Preparando|Carregando)/.test(message));
  if(message&&/^(Falha|Erro|Contexto)/.test(message))$('error').setAttribute('role','alert');
  else $('error').setAttribute('role','status');
 });watch.observe($('error'),{childList:true,characterData:true,subtree:true});
 for(const control of document.querySelectorAll('aside button,aside select,aside input,.nav-controls button'))control.disabled=true;
 const help=$('navigationHelp');
 $('helpButton').onclick=()=>{help.hidden=!help.hidden;$('helpButton').setAttribute('aria-expanded',String(!help.hidden));if(!help.hidden)$('closeHelp').focus();};
 $('closeHelp').onclick=()=>{help.hidden=true;$('helpButton').setAttribute('aria-expanded','false');$('helpButton').focus();};
 $('panel').onclick=()=>setPanel(mobileLayout()?!document.body.classList.contains('panel-open'):document.body.classList.contains('hidden'));
 $('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else showToast('Tela cheia indisponível neste navegador.');}
  catch{showToast('Não foi possível ativar a tela cheia.');}
 };
 document.addEventListener('fullscreenchange',()=>{$('full').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';$('full').setAttribute('aria-pressed',String(!!document.fullscreenElement));resize(true);});
 const bp=matchMedia('(max-width:760px)');bp.addEventListener('change',()=>{document.body.classList.remove('panel-open','hidden');setPanel(!mobileLayout());});setPanel(!mobileLayout());
 $('zoomIn').onclick=()=>zoomView(.8);$('zoomOut').onclick=()=>zoomView(1.25);$('fitView').onclick=()=>fitTerrain();$('northView').onclick=northView;
 $('realScale').onclick=()=>{$('ex').value='1';update();showToast('Elevações exibidas em escala vertical real (1×).');};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){help.hidden=true;$('helpButton').setAttribute('aria-expanded','false');$('geoLegend').classList.remove('open');$('geoLegendButton').setAttribute('aria-expanded','false');if(mobileLayout()&&document.body.classList.contains('panel-open')){setPanel(false);$('panel').focus();}}});
}
function readyInterface(){
 terrainReady=true;document.querySelector('main').setAttribute('aria-busy','false');
 for(const control of document.querySelectorAll('aside button,aside select,aside input,.nav-controls button'))control.disabled=false;
 const labels={ah:'Opacidade da hipsometria',ar:'Opacidade Sentinel-2 RGB',as:'Intensidade hillshade',ex:'Exagero vertical',az:'Azimute de iluminação',geoOpacity:'Opacidade geológica'};
 for(const range of document.querySelectorAll('input[type=range]')){
  if(!range.labels.length&&!range.hasAttribute('aria-label'))range.setAttribute('aria-label',labels[range.id]||'Opacidade da camada');
 }
 syncViewInfo();
}

prepareInterface();
init().catch(e=>{$('error').textContent='Falha na inicialização 3D: '+e.message;console.error(e);});
