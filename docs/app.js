'use strict';
const $ = id=>document.getElementById(id);
const fmt = x=>x.toLocaleString('en-US');
const mb = n=>n<1048576 ? +(n/1024).toFixed(1)+' KiB' : +(n/1048576).toFixed(1)+' MiB';
const base = 'https://github.com/maisamakife1-ai/obj-preflight';
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if (cls) node.className=cls;
  return node;
}
function icon(name){
  const node=el('i');
  node.innerHTML='<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
  return node;
}
document.querySelectorAll('i[data-i]').forEach(i=>i.replaceWith(icon(i.dataset.i)));
let original, cameraState;
const viewer=makeViewer($('view'),state=>{
  cameraState=state;
  if(original && !$('before').hidden) original.sync(state);
});
const assets=[], profiles={Mobile:[8000,1024],Roblox:[20000,1024],Unity:[40000,2048],Unreal:[80000,4096],Godot:[30000,2048]};
let current, busy=false, notice, dragLevel=0, limits=[...profiles.Roblox];
const mesh=a=>a.preview||a.source;
const memory=m=>m.v.length*32+m.f.length*12;
const stem=a=>a.name.replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,43)||'mesh';
function toast(message) {
  clearTimeout(notice);
  $('toast').textContent=message;
  $('toast').hidden=false;
  notice=setTimeout(()=>$('toast').hidden=true,4800);
}
function dialog(title,...children) {
  $('modalTitle').textContent=title;
  $('content').replaceChildren(...children);
  if(!$('modal').open) $('modal').showModal();
}
$('dismiss').onclick=()=>$('modal').close();
function action(label,doIt,style='wide secondary'){
  const b=el('button',label,style);
  b.onclick=()=>{$('modal').close();doIt()};
  return b;
}
function link(text,href){
  const a=el('a',text); a.href=href;a.target='_blank';a.rel='noopener';return a;
}
function download(name,data,type='text/plain') {
  const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function job(op,input,ratio){
  // File URLs have no same-origin workers in some browsers.
  if(location.protocol==='file:') return op==='parse'?Geo.parse(input):Geo.reduce(input,ratio);
  return new Promise((resolve,reject)=>{
    const w=new Worker('jobs.js');
    const done=()=>{clearTimeout(timer);w.terminate()};
    const timer=setTimeout(()=>{done();reject(Error('Operation timed out. Split this mesh into smaller parts.'))},45000);
    w.onmessage=({data})=>{done();if(data.error)reject(Error(data.error));else resolve(data.result)};
    w.onerror=()=>{done();reject(Error('The geometry worker could not start. Refresh the page.'))};
    w.postMessage({op,input,ratio});
  });
}
async function run(message,fn){
  if(busy)return;
  busy=true;$('busy').textContent=message;$('busy').hidden=false;
  document.querySelector('main').inert=document.querySelector('header').inert=true;
  try{await new Promise(r=>setTimeout(r,28));await fn()}
  catch(e){dialog('Could not finish',el('p',e.message))}
  finally{busy=false;$('busy').hidden=true;document.querySelector('main').inert=document.querySelector('header').inert=false}
}

function addExample(broken=false) {
  const name=broken?'Repair-lab.obj':'Pip.obj';
  let a=assets.find(x=>x.sample&&x.name===name);
  if(!a){
    if(assets.length>=24)return toast('Remove an asset before adding another example.');
    const source=broken?Geo.parse('v -1 -1 0\nv 1 -1 0\nv 1 1 0\nv -1 1 0\nv 0 0 0\nf 1 2 3\nf 1 3 5\nf 1 3 4\nf 1 2 3\nf 1 2 9'):Object.assign(sampleRobot(),{issues:[],unused:0,removed:0,extras:true});
    a={name,source,sample:true};assets.push(a);
  }
  choose(a);
}
$('samples').onclick=()=>dialog('Explore examples',
  action('Pip · Orbit a 3D robot and generate LODs',()=>addExample()),
  action('Orbit · Compare a striped GLB',()=>run('Preparing Orbit…',orbitExample)),
  action('GLB lab · Simplify a textured tile',()=>run('Building a tile…',tileExample)),
  action('Texture lab · Test a 2048 × 1024 color grid',()=>run('Generating a test pattern…',textureExample)),
  action('Repair lab · Inspect bad faces and unused vertices',()=>addExample(true)),
  el('p','Examples stay separate from imported files in batch downloads.'));

function cards(){
  $('count').textContent=assets.length;
  $('items').replaceChildren();
  for (const a of assets){
    const card=el('div',null,'card'+(a===current?' active':''));
    const b=el('button',null,'open');b.title=a.name;
    const text=el('span'), tile=el('div',null,'tile');
    tile.append(icon(a.url?'image':'cube'));
    text.append(el('b',a.name),el('small',a.url?a.width+' × '+a.height:fmt(mesh(a).f.length)+' tris'+(a.sample?' · Sample':'')));
    b.append(tile,text); b.onclick=()=>choose(a);b.setAttribute('aria-pressed',a===current);
    card.append(b);
    if(!a.sample||assets.length>1){
      const remove=el('button',null,'remove');remove.append(icon('close'));remove.setAttribute('aria-label','Remove '+a.name);
      remove.onclick=()=>{assets.splice(assets.indexOf(a),1);if(a.url)IO.release(a.url);
        if(!assets.length)addExample();else if(a===current)choose(assets[0]);else cards()};
      card.append(remove);
    }
    $('items').append(card);
    if(a===current) $('shelf').scrollLeft=Math.max(0,card.offsetLeft-$('shelf').offsetLeft-5);
  }
  $('batch').disabled=!batchMeshes().length;
}
function batchMeshes(){return assets.filter(a=>!a.url&&(!a.sample||assets.every(x=>x.sample)))}
function choose(a){
  if($('colors').getAttribute('aria-pressed')==='true'){
    viewer.mode('solid');
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode==='solid'));
  }
  $('colors').hidden=!a.scene||!!a.geometryOnly||!!(a.preview&&!a.packed);
  $('colors').setAttribute('aria-pressed','false');
  $('stlSave').hidden=!!a.url;
  if(a.url)viewer.set(null);
  clearWipe();
  current=a;cards();
  comparison(false);
  $('compare').hidden=!a.preview;
  $('sizeResult').textContent=a.compression?.summary||'';
  $('recipe').value=a.recipe||'50';
  const pic=!!a.url;
  for(const s of ['view','cam','orbit','modes','optimize'])$(s).hidden=pic;
  $('picture').hidden=$('imageTools').hidden=!pic;
  if(pic)$('texture').src=a.url;else{$('texture').removeAttribute('src');viewer.set(mesh(a))}
  $('sample').hidden=!a.sample;
  $('assetName').textContent=a.name;
  $('subname').textContent=pic?'Texture · '+mb(a.bytes):a.preview?a.note:(a.format||'Wavefront OBJ')+(a.bytes?' · '+mb(a.bytes):'');
  $('limitText').textContent=pic?'Max edge (px)':'Triangle budget';
  $('materialMode').hidden=!a.scene;
  $('keepMaps').checked=!!a.scene&&!a.geometryOnly;
  $('save').disabled=!!a.scene&&!a.geometryOnly&&!a.preview;
  $('saveText').textContent=$('save').disabled?'Preview to export GLB':a.packed?'Save preview GLB':pic?'Export PNG':'Export OBJ';
  $('exportNote').textContent=$('save').disabled?'Keep materials on for textured export':a.packed?'Materials & textures · '+mb(a.packed.size):pic?'Resizes a copy · No upscaling':'Geometry only · No UVs, materials or colors';
  $('restore').disabled=!a.preview;
  $('effect').textContent=a.packed?a.note+' · '+sceneSize(a,a.packed):a.note||'';
  $('ratio').value=a.ratio||50;
  $('scroll').scrollTop=0;
  update();
}
function checkRow(label,value,bad,info=''){
  const row=el('div',null,'row'+(bad?' warn':''));
  row.append(icon(bad?'alert':'check'),el('span',label),el('b',value));
  $('checks').append(row);
  if(info)$('checks').append(el('p',info,'micro'));
}
function metrics(pairs){
  $('metrics').replaceChildren();
  pairs.forEach(([label,value])=>{
    const cell=el('div');cell.append(el('small',label),el('b',value));
    $('metrics').append(cell);
  });
}
function update() {
  const a=current,pic=!!a.url,m=mesh(a),limit=limits[pic?1:0];
  const amount=pic?Math.max(a.width,a.height):m.f.length;
  $('limit').value=limit;
  $('meter').style.width=Math.min(100,100*amount/limit)+'%';
  $('meter').style.background=amount>limit?'var(--warn)':'var(--mint)';
  $('usage').textContent=+(100*amount/limit).toFixed(1)+'% used';
  $('headroom').textContent=fmt(Math.abs(amount-limit))+(pic?' px':' tris')+(amount>limit?' over':' left');
  $('score').textContent=budgetScore(amount,limit)+' / 100';
  $('auto').disabled=pic||a.source.f.length>100000;
  if(!pic)$('autoHint').textContent='Target '+autoTarget(a.source.f.length,limits[0])+'% of triangles'+
    (a.scene?' · GLB with color maps up to '+fmt(limits[1])+' px when smaller. JPEG encoding is lossy.':' · Geometry only. Inspect before saving.');
  advice(a,pic,amount,limit);
  $('checks').replaceChildren();
  $('clean').hidden=pic||!!a.preview;
  $('healthTitle').textContent=pic?'Texture checks':'Mesh checks';
  if(pic){
    metrics([['Width',fmt(a.width)],['Height',fmt(a.height)],['RGBA8 est.',mb(a.width*a.height*4)]]);
    checkRow('Longest side',fmt(amount)+' px',amount>limit);
    checkRow('Format',a.name.split('.').pop().toUpperCase(),false);
    const scale=Math.min(1,limit/amount);
    checkRow('PNG output',Math.max(1,Math.round(a.width*scale))+' × '+Math.max(1,Math.round(a.height*scale)),false);
  }else{
    metrics([['Triangles',fmt(m.f.length)],['Vertices',fmt(m.v.length)],['Buffer est.',mb(memory(m))]]);
    for(const type of ['Invalid faces','Duplicate faces','Degenerate faces','Unused vertices','Invalid positions']){
      const issue=m.issues.find(i=>i.type===type);
      if(type==='Invalid positions'&&!issue)continue;
      checkRow(type,fmt(issue?.count||0),!!issue,issue?.line?'Line '+issue.line+' · '+issue.detail:'');
    }
    $('lod').disabled=$('preview').disabled=a.source.f.length>100000;
    if($('preview').disabled)$('effect').textContent='Reduction supports up to 100,000 triangles. Use Blender for larger models.';
    if(a.recipe==='budget')fitBudget();
    showTarget();
  }
  const bad=amount>limit||(!pic&&m.issues.length);
  $('status').textContent=amount>limit?'Over budget':bad?'Review':'Passed';
  $('status').className=bad?'warn':'';
  $('healthTitle').closest('details').open=!!bad;
}
function showTarget(){
  const n=Number($('ratio').value),p=(n-5)/95*100;
  $('percent').textContent=n+'%';
  $('estimate').textContent='~'+fmt(Math.round(current.source.f.length*n/100))+' tris';
  $('ratio').style.background='linear-gradient(90deg,var(--mint) '+p+'%,#353c45 '+p+'%)';
}
$('ratio').oninput=()=>{current.recipe=$('recipe').value='custom';current.ratio=+$('ratio').value;showTarget()};
$('recipe').onchange=()=>{
  const value=current.recipe=$('recipe').value;
  if(value==='budget') fitBudget();
  else if(value!=='custom') $('ratio').value=value;
  current.ratio=+$('ratio').value;
  showTarget();
};
function fitBudget(){
  const pct=100*limits[0]/current.source.f.length;
  $('ratio').value=Math.max(5,Math.min(100,5*Math.floor(pct/5)));
}
$('preset').onchange=()=>{if(current.url)clearWipe();const p=profiles[$('preset').value];if(p)limits=[...p];update()};
$('limit').onchange=()=>{if(current.url)clearWipe();let n=$('limit').valueAsNumber;if(n>0&&n<=99999999&&Number.isInteger(n)){
  limits[current.url?1:0]=n;$('preset').value='Custom'}else toast('Enter a positive whole number up to 99,999,999.');update()};
$('clean').onclick=()=>{
  const a=current, fixed=Geo.repair(a.source);
  if(!fixed.f.length)return toast('No usable geometry remains.');
  a.preview=fixed;
  a.note='Repaired · '+fmt(a.source.v.length-fixed.v.length)+' positions removed · '+fmt(a.source.removed+a.source.f.length-fixed.f.length)+' faces skipped';
  choose(a);
  toast('Exact positions welded. Check seams and double-sided faces before export.');
};
$('restore').onclick=()=>{current.packed=null;current.preview=null;current.note='';current.ratio=50;current.recipe='50';choose(current)};
$('preview').onclick=()=>run('Reducing geometry…',()=>reduceActive(false));
$('auto').onclick=()=>run('Optimizing a copy…',async()=>{
  const a=current;
  if(a.scene&&a.geometryOnly){a.geometryOnly=false;a.packed=null;a.preview=null;a.note='';choose(a)}
  $('ratio').value=autoTarget(a.source.f.length,limits[0]);
  a.recipe=$('recipe').value='custom';
  await reduceActive(true);
});
async function reduceActive(automatic){
  const a=current,n=+$('ratio').value;
  if(a.scene&&$('keepMaps').checked){
    // Inspect the exact binary that the user can save. Never transfer UVs from flattened OBJ.
    const stats=automatic?{changed:0,saved:0}:null;
    const packed=await buildScene(a,n/100,stats);
    const text=await readGLTF(new File([packed],'preview.glb'));
    const preview=await job('parse',text);
    if(preview.removed||a.source.removed)throw Error('The geometry view skips faces. Repair the source before simplifying a GLB.');
    const held=assets.reduce((sum,item)=>sum+(item===a?0:item.packed?.size||0),0);
    if(held+packed.size>48*1024*1024)throw Error('Reset another GLB preview to free space.');
    a.preview=preview;a.packed=packed;a.ratio=n;a.autoStats=stats;
    a.note=fmt(a.source.f.length)+' → '+fmt(preview.f.length)+' triangles · GLB'+
      (stats?' · '+stats.changed+' color maps reduced ('+mb(stats.saved)+' saved)':'');
    choose(a);
    comparison(true);
    if(automatic){
      try{await showColors()}catch(e){toast('Geometry shown. '+e.message)}
    }
    $('effect').textContent=a.note+' · '+sceneSize(a,packed)+
      (preview.f.length>Math.ceil(a.source.f.length*n/100)?' · Protected edges limit reduction.':'');
    return;
  }
  a.preview=await job('reduce',a.source,n/100);a.packed=null;a.ratio=n;
  const source=a.source.f.length,actual=a.preview.f.length,diff=source-actual;
  a.note=fmt(source)+' → '+fmt(actual)+' triangles'+(diff?' ('+(100*diff/source).toFixed(1)+'% fewer)':' · Clean copy, no further reduction at this target');
  choose(a);
  if(automatic)comparison(true);
}
$('home').onclick=()=>viewer.reset();
$('closer').onclick=()=>viewer.zoom(1.2);
$('further').onclick=()=>viewer.zoom(1/1.2);
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('[data-mode]').forEach(c=>c.setAttribute('aria-pressed',c===b));
  viewer.material(null);original?.material(null);
  $('colors').setAttribute('aria-pressed','false');
  viewer.mode(b.dataset.mode);
});

function addFiles(files){
  if(!files.length||busy)return;
  run('Reading files locally…',async()=>{
    let failures=[],first=null;
    if(files.length>64)throw Error('Select at most 64 files including companions.');
    if(files.reduce((n,f)=>n+f.size,0)>64*1024*1024)throw Error('Select at most 64 MiB at a time.');
    const selected=files.slice();
    files.sort((a,b)=>Number(!/\.(glb|gltf)$/i.test(a.name))-Number(!/\.(glb|gltf)$/i.test(b.name)));
    const companions=files.filter(f=>/\.bin$/i.test(f.name));
    files=files.filter(f=>!/\.bin$/i.test(f.name));
    if(!files.length)throw Error('Select a .gltf together with its .bin file.');
    const hadSamplesOnly=assets.every(a=>a.sample);
    let tri=assets.reduce((n,a)=>n+(a.source?.f.length||0),0);
    let vert=assets.reduce((n,a)=>n+(a.source?.v.length||0),0);
    let pixels=assets.reduce((n,a)=>n+(a.url?a.width*a.height:0),0);
    const room=24-assets.length+(hadSamplesOnly?assets.length:0);
    if(files.length>room)failures.push('Only the first '+room+' files fit. Remove a card to free space.');
    for(const file of files.slice(0,room)){
      const name=file.name;
      try{
        if(file.size>12*1024*1024)throw Error('File exceeds 12 MiB.');
        const a={name,bytes:file.size};
        if(/\.(obj|stl|glb|gltf)$/i.test(name)){
          const scene=/\.(glb|gltf)$/i.test(name);
          if(scene){a.format='glTF 2 · Geometry view';a.scene={file,selected}}
          const stl=/\.stl$/i.test(name);
          if(stl)a.format='STL · Unitless geometry';
          const text=scene?await readGLTF(file,companions):stl?stlText(await file.arrayBuffer()):new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
          a.source=await job('parse',text);
          if(tri+a.source.f.length>400000||vert+a.source.v.length>500000)
            throw Error('Too much geometry in this session. Remove a mesh.');
          tri+=a.source.f.length;vert+=a.source.v.length;
        }else if(/\.(png|jpg|jpeg|webp)$/i.test(name)){
          Object.assign(a,await IO.image(file));
          if(pixels+a.width*a.height>64e6){IO.release(a.url);throw Error('Texture pool full. Remove an image.')}
          pixels+=a.width*a.height;
        }else throw Error('Choose an OBJ, STL, GLB, glTF, PNG, JPEG or WebP file.');
        if(!first){
          if(hadSamplesOnly) for(const old of assets.splice(0))if(old.url)IO.release(old.url);
          first=a;
        }
        assets.push(a);
      }catch(e){failures.push(name+' — '+e.message)}
    }
    if(first)choose(first);
    if(failures.length)dialog('Import notes',...failures.map(x=>el('p',x)));
  });
}
$('drop').onclick=$('import').onclick=()=>$('files').click();
$('files').onchange=e=>{addFiles(Array.from(e.target.files));e.target.value=''};
window.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();dragLevel++;$('drag').hidden=false}});
window.addEventListener('dragleave',()=>{dragLevel=Math.max(0,dragLevel-1);if(!dragLevel)$('drag').hidden=true});
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{
  e.preventDefault();dragLevel=0;$('drag').hidden=true;
  if(!$('modal').open)addFiles(Array.from(e.dataTransfer.files));
});

function report(){
  return JSON.stringify({profile:$('preset').value,triangleBudget:limits[0],maxImageEdge:limits[1],assets:assets.map(a=>
    a.url?{name:a.name,width:a.width,height:a.height,sourceBytes:a.bytes,lastWebP:a.compression,rgba8Bytes:a.width*a.height*4,overBudget:Math.max(a.width,a.height)>limits[1]}:
      {name:a.name,sample:!!a.sample,sourceVertices:a.source.v.length,usableTriangles:a.source.f.length,sourceFindings:a.source.issues,
       operation:a.note||'Source',sourceBufferBytes:memory(a.source),previewTriangles:mesh(a).f.length,previewVertices:mesh(a).v.length,estimatedBufferBytes:memory(mesh(a)),overBudget:mesh(a).f.length>limits[0]})},null,2);
}
$('report').onclick=()=>dialog('Performance report',
  el('p','All open assets. Includes filenames and estimated memory, not measured FPS.'),
  action('Download readable report (.txt)',()=>download('meshpilot-performance.txt',performanceText())),
  action('Download data (.json)',()=>download('meshpilot-report.json',report(),'application/json')));
function confirmSave(title,description,label,fn) {
  const actions=el('div',null,'actions');
  actions.append(action('Cancel',()=>{},'secondary'),action(label,()=>run('Preparing download…',fn),'primary'));
  dialog(title,el('p',description),el('p','Geometry only. OBJ copies contain triangles and positions. UVs, materials, vertex colors, normals and object groups are omitted. Invalid faces and repeated triangles, including reversed copies, are skipped. Inspect the result before using it.'),actions);
}
$('save').onclick=()=>{
  const a=current;
  if(a.packed)return dialog('Save preview GLB',el('p',a.note+' · '+mb(a.packed.size)),
    el('p','This saves the last preview with its materials and preview images. Changes to the ratio apply only after Preview. Check texture distortion in your engine. Names and image metadata may remain.'),
    action('Save GLB',()=>download(stem(a)+'-preview.glb',a.packed),'wide primary'));
  if(a.url)return run('Resizing texture…',async()=>download(stem(a)+'-resized.png',await IO.resize(a.url,limits[1])));
  const data=Geo.obj(Geo.clean(mesh(a)));
  confirmSave('Export geometry',fmt(mesh(a).f.length)+' triangles from '+a.name+'. '+sizeLine(a.bytes,new Blob([data]).size,'OBJ'),'Save OBJ',()=>{
    download(stem(a)+'-mesh.obj',data);
  });
};
$('batch').onclick=()=>{
  const list=batchMeshes();
  const pct=Number($('ratio').value);
  const scenes=list.filter(a=>a.scene);
  dialog('Batch ZIP',el('p','Automatic GLB optimization uses the selected profile and resizes color maps when smaller. OBJ actions save geometry only.'),
    ...(scenes.length?[action('Optimize '+scenes.length+' GLB / glTF to ZIP',()=>run('Optimizing GLBs…',()=>batchScenes(scenes)),'primary wide')]:[]),
    action('OBJ originals · keep ~'+pct+'%',()=>confirmSave('Optimize batch',
      'Start from each original, ignoring previews. Targets are approximate. Check the counts in the manifest. No archive is saved if a model fails.',
      'Build ZIP',()=>optimizeAll(list,pct))),
    action('Save OBJ previews',()=>savePreviews(list)));
};
function savePreviews(list){
  confirmSave('Batch export',list.length+' mesh previews will be saved in a ZIP. Textures are separate. When imported files are present, examples are excluded.','Save ZIP',()=>{
    download('meshpilot-meshes.zip',IO.zip(list.map(a=>({name:stem(a)+'-mesh.obj',data:Geo.obj(Geo.clean(mesh(a)))}))));
  });
}
$('lod').onclick=()=>{
  const a=current;
  confirmSave('Build a level-of-detail pack','Create three geometry files from the source at 100%, approximately 50% and approximately 25%. Small or disconnected meshes may stay at the same count. Clustering can alter edges and create holes. A manifest records the actual results.','Build ZIP',async()=>{
    const entries=[],levels=[];
    for(const [i,ratio] of [1,.5,.25].entries()){
      $('busy').textContent='Building LOD '+i+' of 2…';
      const m=ratio===1?Geo.clean(a.source):await job('reduce',a.source,ratio);
      const name=stem(a)+'_LOD'+i+'.obj';
      entries.push({name,data:Geo.obj(m)});
      levels.push({name,ratio,actualTriangles:m.f.length,vertices:m.v.length});
    }
    entries.push({name:'levels.json',data:JSON.stringify(levels,null,2)});
    download(stem(a)+'-lod.zip',IO.zip(entries));
  });
};
$('guide').onclick=()=>{
  const links=el('p');
  links.append(link('Tutorials','guide.html'),' · ',link('Blender add-on',base+'/blob/main/meshpilot_blender.py'),' · ',link('CLI & documentation',base+'#readme'),' · ',link('Contribute',base+'/contribute'));
  dialog('MeshPilot · OBJ Preflight',
    el('h3','Inspect a mesh'),el('p','Drop up to 24 local OBJ, GLB, glTF or image files, 12 MiB each. Drag the preview on the right in comparison mode. In single view, drag to orbit, pinch or scroll to zoom, double-click to reset. Select matching .bin files with glTF. Static glTF 2 triangles only. No external downloads, skins, animation or compressed meshes. Findings refer to converted geometry.'),
    el('h3','Check a budget'),el('p','Target profiles are editable starting estimates for one asset, not engine requirements. Change the number to use a custom limit. Buffer estimates assume 32 bytes per vertex and 12 per triangle. Images use 4 bytes per pixel before compression or mipmaps. No FPS prediction.'),
    el('h3','Optimize a copy'),el('p','The viewport skips broken and duplicate faces. Auto repair welds identical positions and removes unused vertices. It can join seams. Preview always starts from the original. Fit budget is approximate, with a minimum target of 5%. OBJ previews use spatial clustering. For GLB, enable Keep materials and choose Preview. Protected edges, separate triangles and UV seams can limit reduction. Choose Texture for a local base-color preview with repeat wrapping. Lighting, alpha and other material channels can look different in an engine. Check thin surfaces and seams. Reset restores the initial view. OBJ exports contain geometry only. Pack source GLB always uses the full original. Save preview GLB exports the simplified scene. Select local PNG/JPEG companions together with the model. Use Optimize automatically for a textured result.'),
    el('h3','Privacy and limits'),el('p','No asset uploads or analytics. Reports include local filenames. Textures are inspected separately. Up to 250,000 triangles and positions per mesh, 256 corners per face, 100,000 triangles for reduction and 32 megapixels per image.'),
    links);
};
initializeTools();
// Only fixed local example names are recognized. Never resolve a URL from a fragment.
const route=location.hash;
addExample(route==='#repair'||route==='#check');
if(route==='#orbit')run('Preparing Orbit…',orbitExample);
if(route==='#pack')run('Loading companion files…',tileExample);
if(route==='#roblox')toast('Roblox profile selected. Set your own triangle budget before previewing.');
if(route==='#obj')toast('Choose a reduction preset, then Preview and Compare side by side.');


async function textureExample(){
  const prior=assets.find(a=>a.sample&&a.url);
  if(prior)return choose(prior);
  const c=document.createElement('canvas');c.width=2048;c.height=1024;
  const ctx=c.getContext('2d');
  for(let y=0;y<8;y++)for(let x=0;x<16;x++){
    ctx.fillStyle='hsl('+(185+x*13)+' 52% '+(30+y*6)+'%)';
    ctx.fillRect(x*128,y*128,128,128);
    ctx.fillStyle='rgba(0,0,0,.55)';ctx.font='30px monospace';
    ctx.fillText(String.fromCharCode(65+y)+(x+1),x*128+12,y*128+44);
  }
  const png=await new Promise(r=>c.toBlob(r));
  if(!png||assets.length>=24)return toast('Remove an asset or import a texture instead.');
  const item={name:'Texture-grid.png',bytes:png.size,sample:true,...await IO.image(png)};
  assets.push(item);choose(item);
}

function comparison(active){
  splitControl(active);
  $('stage').classList.toggle('split',active);
  $('legend').hidden=$('before').hidden=!active;
  $('compare').setAttribute('aria-pressed',active);
  $('compare').textContent=active?'Exit comparison':'Compare side by side';
  $('orbit').hidden=!!current.url;
  $('orbitHint').textContent=active?'Drag right view to rotate both':'Drag to orbit';
  if(!active){if(original)original.set(null);return;}
  if(!original)original=makeViewer($('before'));
  original.set(current.source);
  if($('colors').getAttribute('aria-pressed')==='true'&&!busy)
    run('Loading original colors…',showColors);
  original.sync(cameraState);
  $('leftCount').textContent='Source · '+fmt(current.source.f.length);
  $('rightCount').textContent='Preview · '+fmt(mesh(current).f.length);
}
$('compare').onclick=()=>{comparison($('before').hidden);if(!$('before').hidden)$('split').focus()};
$('quality').oninput=()=>{clearWipe();$('qualityValue').textContent=$('quality').value+'%'};
$('compress').onclick=()=>run('Encoding WebP…',async()=>{
  const a=current, quality=+$('quality').value;
  const file=await IO.resize(a.url,limits[1],'image/webp',quality/100);
  const summary=mb(a.bytes)+' → '+mb(file.size)+' · '+(file.size<a.bytes?
    (100-100*file.size/a.bytes).toFixed(1)+'% smaller':'No size savings');
  a.compression={bytes:file.size,quality,maxEdge:limits[1],summary};
  $('sizeResult').textContent=summary;
  toast(summary);
  download(stem(a)+'-q'+quality+'.webp',file);
});
function performanceText(){
  const r=JSON.parse(report());
  const rows=['MeshPilot 0.6 | Asset performance report',r.profile+' · '+fmt(r.triangleBudget)+' triangles / '+fmt(r.maxImageEdge)+' px per asset',
    'Estimates only. No frame times measured. Textures assume RGBA8 without mipmaps.'];
  for(const a of r.assets){
    rows.push('',JSON.stringify(a.name)+'  |  '+(a.overBudget?'OVER BUDGET':'Within budget'));
    if(a.width){
      rows.push(a.width+' × '+a.height+' · '+mb(a.rgba8Bytes)+' decoded');
      if(a.lastWebP)rows.push('Last WebP export: '+a.lastWebP.summary);
      if(a.overBudget)rows.push('Resize to '+r.maxImageEdge+' px on the long side.');
    }else{
      rows.push('Triangle budget fit '+budgetScore(a.previewTriangles,r.triangleBudget)+'/100');
      rows.push(a.operation,fmt(a.usableTriangles)+' → '+fmt(a.previewTriangles)+' usable triangles',
        mb(a.sourceBufferBytes)+' → '+mb(a.estimatedBufferBytes)+' estimated buffers');
      for(const f of a.sourceFindings)rows.push('Input: '+f.type+' × '+f.count);
      if(a.overBudget)rows.push('Reduce by at least '+fmt(a.previewTriangles-r.triangleBudget)+' more triangles.');
    }
  }
  return rows.join('\n');
}
function sizeLine(before,after,format){
  const change=before?Math.abs(100-100*after/before).toFixed(1)+'% '+(after<before?'smaller':after>before?'larger':'change'):'';
  return (before?'Source file '+mb(before)+' → ':'')+format+' '+mb(after)+(before?' ('+change+')':'');
}
function advice(a,pic,amount,limit){
  const m=mesh(a),name=$('preset').value;
  $('glb').hidden=!a.scene;
  const est=pic?a.width*a.height*4:memory(m);
  $('gpu').textContent='GPU estimate · '+mb(est)+(pic?' RGBA8 without mipmaps':' geometry only, excluding textures');
  const tips=[];
  if(pic)tips.push(amount>limit?'Resize the long side to '+fmt(limit)+' px before compressing.':'Compare WebP to check edges and text before downloading.');
  else {
    if(m.issues.length)tips.push('Review flagged faces before reducing.');
    if(amount>limit)tips.push(a.source.f.length>100000?'Reduce in Blender before importing.':
      'Try Fit budget and Preview. Check the result against '+fmt(limit)+' triangles.');
    else tips.push(a.preview?'Compare silhouettes before export.':'Within budget. Keep the original unless you need a smaller copy.');
    if(a.scene)tips.push(a.packed?'GLB ready. Inspect textures in your engine.':a.geometryOnly?'OBJ mode omits materials.':'Preview with materials, or pack the full source below.');
  }
  $('tip').textContent=name+' · '+tips.join(' ');
}
function sceneSize(a,blob){
  return sizeLine(a.bundleBytes,blob.size,'GLB').replace('Source file','Source total');
}
async function buildScene(a,ratio=1,stats=null){
  const {file,selected}=a.scene;
  return readGLTF(file,selected,async(g,b,s)=>{
    // Count each referenced companion once. Ignore unrelated files in the same selection.
    const names=new Set([...g.buffers,...(g.images??[])].map(item=>item.uri)
      .filter(uri=>typeof uri==='string'&&!uri.startsWith('data:')));
    const blob=await packScene(g,b,s,selected,async bytes=>{
      const img=await IO.image(new Blob([bytes]));
      IO.release(img.url);
      return [img.width,img.height];
    },ratio,stats?(...args)=>shrinkColor(...args,limits[1],stats):null);
    a.bundleBytes=selected.reduce((sum,f)=>sum+(f!==file&&names.delete(f.name)?f.size:0),file.size);
    return blob;
  });
}
async function packOriginal(a){
  const blob=await buildScene(a);
  dialog('Packed source GLB',el('p',sceneSize(a,blob)),
    el('p','This copy embeds textures, keeps original triangles and materials, and removes unused vertices. Preview edits are excluded. Source names and image metadata may remain.'),
    action('Save GLB',()=>download(stem(a)+'-packed.glb',blob),'primary wide'));
}
async function optimizeAll(list,pct){
  const entries=[],manifest=[];
  for(const [i,a] of list.entries()){
    if(a.source.f.length>100000)throw Error(a.name+' exceeds 100,000 triangles. Remove it or export current previews.');
    $('busy').textContent='Optimizing '+(i+1)+' of '+list.length;
    const m=Geo.clean(await job('reduce',a.source,pct/100));
    const name=(i+1)+'-'+stem(a)+'.obj',data=Geo.obj(m);
    entries.push({name,data});
    manifest.push({name,sourceTriangles:a.source.f.length,triangles:m.f.length,
      sourceBytes:a.bytes??null,objBytes:new Blob([data]).size});
  }
  entries.push({name:'manifest.json',data:JSON.stringify({keepPercent:pct,meshes:manifest},null,2)});
  const zip=IO.zip(entries);
  dialog('Batch ready',el('p',mb(zip.size)+' ZIP · geometry only'),
    ...manifest.map(m=>el('p',m.name+' · '+fmt(m.sourceTriangles)+' → '+fmt(m.triangles)+' triangles · '+sizeLine(m.sourceBytes,m.objBytes,'OBJ'))),
    action('Save ZIP',()=>download('meshpilot-optimized.zip',zip),'primary wide'));
}
function splitControl(show){
  $('splitControl').hidden=!show;
  $('split').value=50;
  $('split').oninput();
}
function clearWipe(){
  const img=$('encoded');
  if(img.hasAttribute('src'))URL.revokeObjectURL(img.src);
  img.removeAttribute('src');
  img.hidden=$('divider').hidden=true;
  $('stage').classList.remove('wipe');
  $('testWebP').textContent='Compare WebP';
  $('codec').textContent='';
  if(current?.url){$('legend').hidden=true;splitControl(false)}
}
function initializeTools(){
  $('keepMaps').onchange=()=>{
    current.geometryOnly=!$('keepMaps').checked;
    current.preview=null;current.packed=null;current.note='';
    choose(current);
  };
  $('glb').onclick=()=>run('Packing local scene…',()=>packOriginal(current));
  $('split').oninput=()=>{
    const value=$('split').value+'%';
    $('stage').style.setProperty('--share',value);
    $('share').textContent=value;
  };
  $('testWebP').onclick=()=>{
    if(!$('encoded').hidden)return clearWipe();
    run('Comparing WebP…',async()=>{
      const a=current,q=+$('quality').value;
      const blob=await IO.resize(a.url,limits[1],'image/webp',q/100);
      const img=$('encoded');
      img.src=URL.createObjectURL(blob);
      try{await img.decode()}catch(e){clearWipe();throw e}
      $('stage').classList.add('wipe');
      $('leftCount').textContent='Source · '+mb(a.bytes);
      $('rightCount').textContent='WebP · '+mb(blob.size);
      $('legend').hidden=img.hidden=$('divider').hidden=false;
      $('codec').textContent=sizeLine(a.bytes,blob.size,'WebP')+' · GPU estimate '+mb(img.naturalWidth*img.naturalHeight*4)+' RGBA8';
      $('testWebP').textContent='Exit comparison';
      splitControl(true);
      $('split').focus();
    });
  };
}

// Small synthetic material fixture. The workbench displays geometry, Blender displays the UV map.
async function tileExample(){
  const prior=assets.find(a=>a.sample&&a.name==='Mint-tile.gltf');
  if(prior)return choose(prior);
  if(assets.length>=24)throw Error('Remove an asset first.');
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#102636';ctx.fillRect(0,0,128,128);
  ctx.fillStyle='#70e2bf';ctx.fillRect(0,0,64,64);ctx.fillRect(64,64,64,64);
  ctx.fillStyle='#ffb272';ctx.beginPath();ctx.arc(64,64,27,0,2*Math.PI);ctx.fill();
  const png=await new Promise(resolve=>canvas.toBlob(resolve));
  if(!png)throw Error('PNG encoding unavailable.');
  const side=17,positions=[],uv=[],indices=[];
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const u=x/(side-1),v=y/(side-1),j=y*side+x;
    positions.push(2*u-1,2*v-1,.12*Math.sin(Math.PI*u)*Math.sin(Math.PI*v));
    uv.push(u,1-v);
    if(x&&y)indices.push(j-side-1,j-side,j,j-side-1,j,j-1);
  }
  const arrays=[new Float32Array(positions),new Float32Array(uv),new Uint16Array(indices)];
  const bin=new File(arrays,'tile.bin');
  let offset=0;
  const scene={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{name:'Mint tile',doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,baseColorTexture:{index:0}}}],
    textures:[{source:0}],images:[{uri:'tile.png'}],buffers:[{uri:bin.name,byteLength:bin.size}],
    bufferViews:arrays.map(data=>{
      const byteOffset=offset;offset+=data.byteLength;
      return {buffer:0,byteOffset,byteLength:data.byteLength};
    }),
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:side*side,min:[-1,-1,0],max:[1,1,.12]},
      {bufferView:1,type:'VEC2',componentType:5126,count:side*side},{bufferView:2,type:'SCALAR',componentType:5123,count:indices.length}]};
  const file=new File([JSON.stringify(scene)],'Mint-tile.gltf');
  const selected=[file,bin,new File([png],'tile.png')];
  const a={name:file.name,bytes:file.size,sample:true,format:'glTF · Geometry view',scene:{file,selected},
    source:Geo.parse(await readGLTF(file,selected))};
  assets.push(a);choose(a);
  toast('Choose Preview, then Save preview GLB. Check the texture in Blender Material Preview.');
}


async function orbitExample(){
  const prior=assets.find(a=>a.sample&&a.name==='Orbit.glb');
  if(prior)return choose(prior);
  if(assets.length>=24)throw Error('Remove an asset first.');
  const file=await trefoil();
  const a={name:file.name,bytes:file.size,sample:true,format:'GLB · Geometry view',
    scene:{file,selected:[file]},source:Geo.parse(await readGLTF(file)),recipe:'25',ratio:25};
  assets.push(a);
  choose(a);
  toast('Choose Preview to compare geometry. Save the GLB to inspect textures in Blender.');
}


async function showColors(){
  const a=current;
  if(!a.scene||a.geometryOnly||a.preview&&!a.packed)throw Error('Use a GLB with materials enabled.');
  const result=await colorSurface(a.packed||await buildScene(a),mesh(a));
  const source=!$('before').hidden?await colorSurface(await buildScene(a),a.source):null;
  viewer.mode('solid');
  viewer.material(result);
  if(source)original.material(source);
  $('colors').setAttribute('aria-pressed','true');
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed','false'));
  toast('Base color · Repeat wrapping. Inspect alpha and lighting in your engine.');
}
$('colors').onclick=()=>run('Reading local colors…',showColors);
$('theme').onclick=()=>{
  const light=document.documentElement.classList.toggle('day');
  $('theme').setAttribute('aria-pressed',light);$('theme').textContent=light?'☾':'☼';
};
$('stlSave').onclick=()=>{
  const a=current;
  dialog('Export binary STL',el('p','Unitless geometry only. Check scale, normals and watertightness in a slicer before printing.'),
    action('Save STL',()=>run('Writing STL…',()=>download(stem(a)+'-mesh.stl',binarySTL(mesh(a)))),'primary wide'));
};
async function batchScenes(list){
  if(list.length>12)throw Error('Select at most 12 scenes per GLB batch.');
  const entries=[],report=[];
  let bytes=0;
  for(const a of list){
    if(a.source.removed||a.source.f.length>100000)throw Error('Repair or split '+a.name+' first.');
    const target=autoTarget(a.source.f.length,limits[0]),stats={changed:0,saved:0};
    const packed=await buildScene(a,target/100,stats);
    if((bytes+=packed.size)>48*1024*1024)throw Error('Output exceeds 48 MiB. Split the batch.');
    const checked=await job('parse',await readGLTF(new File([packed],'batch.glb')));
    if(checked.removed)throw Error('Invalid result for '+a.name);
    const name=(entries.length+1)+'-'+stem(a)+'.glb';
    entries.push({name,data:new Uint8Array(await packed.arrayBuffer())});
    report.push({name,triangles:checked.f.length,bytes:packed.size,imagesReduced:stats.changed});
  }
  entries.push({name:'manifest.json',data:JSON.stringify(report,null,2)});
  dialog('GLB batch ready',el('p',report.length+' scenes · '+mb(bytes)+' before ZIP overhead. Review textures and names before sharing.'),
    action('Save GLB ZIP',()=>download('meshpilot-scenes.zip',IO.zip(entries)),'primary wide'));
}
if(location.protocol==='https:'&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').catch(()=>toast('Offline cache unavailable. Use the standalone ZIP instead.'));
}
