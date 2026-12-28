// Run with node docs/test_formats.cjs
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=require('node:test');
const load=(file,name)=>vm.runInThisContext(fs.readFileSync(__dirname+'/'+file+'.js','utf8')+'\n'+name);
const parseScene=load('gltf','readGLTF'),geo=load('geometry','Geo');
const data=Buffer.alloc(40);
data.set(new Uint8Array(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer));
data.set([0,1,2],36);
const scene={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{translation:[2,0,0],children:[1]},{mesh:0,scale:[-1,1,1]}],
 meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
 buffers:[{byteLength:40}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:3}],
 accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:1,componentType:5121,count:3,type:'SCALAR'}]};
function glb(){
 const text=JSON.stringify(scene), json=Buffer.from(text.padEnd(Math.ceil(text.length/4)*4));
 const b=Buffer.alloc(28+json.length+data.length);
 [0x46546c67,2,b.length,json.length,0x4e4f534a].forEach((v,i)=>b.writeUInt32LE(v,4*i));
 b.set(json,20);b.writeUInt32LE(data.length,20+json.length);b.writeUInt32LE(0x004e4942,24+json.length);b.set(data,28+json.length);return b;
}
function file(name,b){return Object.assign(new Blob([b]),{name});}
const json=g=>file('test.gltf',JSON.stringify(g));
test('nested transforms and mirrored winding in GLB',async()=>{
 const m=geo.parse(await parseScene(file('test.glb',glb())));
 assert.deepEqual(m.v,[[2,0,0],[1,0,0],[2,1,0]]);
 assert.deepEqual(m.f,[[0,2,1]]);
});
test('embedded and paired binary glTF',async()=>{
 const g=structuredClone(scene);
 g.buffers[0].uri='test.bin';
 const s=await parseScene(json(g),[file('test.bin',data)]);
 g.buffers[0].uri='data:application/octet-stream;base64,'+data.toString('base64');
 assert.equal(await parseScene(json(g)),s);
});
test('paired binary glTF rejects missing or ambiguous companion files with recovery guidance',async()=>{
 const g=structuredClone(scene);
 g.buffers[0].uri='test.bin';
 const guidance=/Select the matching local \.bin alongside the \.gltf, or export GLB\./;
 await assert.rejects(parseScene(json(g),[]),guidance);
 await assert.rejects(parseScene(json(g),[file('test.bin',data),file('test.bin',data)]),guidance);
});
test('reject remote, out of bounds, cycles and truncated GLB',async()=>{
 const g=structuredClone(scene);
 g.buffers[0].uri='https://invalid.example/test.bin';
 await assert.rejects(parseScene(json(g)));
 g.buffers[0].uri='data:application/octet-stream;base64,'+data.toString('base64');
 g.accessors[0].count=20;
 await assert.rejects(parseScene(json(g)));
 g.accessors[0].count=3;g.nodes[0].children=[0];
 await assert.rejects(parseScene(json(g)));
 await assert.rejects(parseScene(file('test.glb',glb().subarray(0,24))));
});
test('weld duplicate triangle across split indices without modifying input',()=>{
 const m=geo.parse('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 0\nf 1 2 3\nf 4 2 3');
 const r=geo.repair(m);
 assert.equal(m.f.length,2);assert.equal(r.f.length,1);assert.equal(r.v.length,3);
});
test('non-indexed triangle primitives use sequential positions and reject incomplete triangles',async()=>{
 const g=structuredClone(scene);
 delete g.meshes[0].primitives[0].indices;
 g.buffers[0].uri='data:application/octet-stream;base64,'+data.toString('base64');
 const m=geo.parse(await parseScene(json(g)));
 assert.deepEqual(m.v,[[2,0,0],[1,0,0],[2,1,0]]);
 assert.deepEqual(m.f,[[0,2,1]]);
 g.accessors[0].count=2;
 await assert.rejects(parseScene(json(g)),/Check triangle layout or split this model\./);
});
if(process.env.WRITE_FIXTURE)fs.writeFileSync('/tmp/test.glb',glb());
function textured(){
  const g=structuredClone(scene);
  g.buffers[0]={byteLength:64,uri:'quad.bin'};
  g.bufferViews.push({buffer:0,byteOffset:40,byteLength:24});
  g.accessors.push({bufferView:2,componentType:5126,count:3,type:'VEC2'});
  const p=g.meshes[0].primitives[0];
  p.attributes.TEXCOORD_0=2;p.material=0;
  g.materials=[{pbrMetallicRoughness:{baseColorTexture:{index:0},roughnessFactor:0.42}}];
  g.images=[{uri:'tile.png'}];g.textures=[{source:0}];
  return g;
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const companions=[file('tile.png',png),file('quad.bin',Buffer.concat([data,Buffer.from(new Float32Array([0,0,1,0,0,1]).buffer)]))];
const pack=(f,files=companions)=>parseScene(f,files,(g,b,s)=>packScene(g,b,s,files,async()=>[1,1]));
test('pack a paired scene twice with exact PNG bytes, UVs, transforms and materials',async()=>{
  const g=textured(),source=json(g);
  let packed=await pack(source);
  for(let i=0;i<2;i++){
    const b=Buffer.from(await packed.arrayBuffer()),end=20+b.readUInt32LE(12);
    const doc=JSON.parse(b.subarray(20,end));
    assert.deepEqual(doc.materials,g.materials);
    assert.deepEqual(doc.nodes,g.nodes);
    assert.equal(doc.meshes[0].primitives[0].material,0);
    assert.equal(doc.meshes[0].primitives[0].attributes.TEXCOORD_0,1);
    assert(!JSON.stringify(doc).includes('"uri"'));
    const v=doc.bufferViews[doc.images[0].bufferView];
    assert.deepEqual(b.subarray(end+8+v.byteOffset,end+8+v.byteOffset+v.byteLength),png);
    const glbFile=file('packed.glb',b);
    assert.equal(await parseScene(glbFile),await parseScene(source,companions));
    if(!i)packed=await pack(glbFile,[]);
  }
});
test('GLB packing rejects missing, remote, ambiguous, oversized and malformed references',async()=>{
  for(const uri of ['https://example.invalid/a.png','../tile.png','absent.jpg','data:image/svg+xml;base64,AA==']){
    const g=textured();g.images[0].uri=uri;
    await assert.rejects(pack(json(g)));
  }
  await assert.rejects(pack(json(textured()),[...companions,companions[0]]));
  for(const breakIt of [g=>g.textures[0].source=9,g=>g.accessors[2].count=4,
    g=>g.nodes[0].extensions={},g=>g.accessors[2].count=16777216,
    g=>delete g.meshes[0].primitives[0].attributes.TEXCOORD_0]){
    const g=textured();breakIt(g);await assert.rejects(pack(json(g)));
  }
});
