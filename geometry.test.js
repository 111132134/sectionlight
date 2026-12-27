const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {slice,parse,model,svg}=require('./geometry');
const flange=require('./examples/flange');
const ascii=fs.readFileSync(__dirname+'/examples/roof.stl','utf8');
const buffer=s=>new TextEncoder().encode(s).buffer;

test('ASCII STL, negative coordinates, coincident base, tangent apex and missing intersections',()=>{
  const roof=parse(buffer(ascii));
  assert.equal(roof.faces.length,6);
  const base=slice(roof,2,0);
  assert.equal(base.paths.length,1);
  assert.equal(base.paths[0].points.length,4);
  assert.equal(base.length,80);
  assert.equal(slice(roof,2,6).length,40);
  assert.deepEqual(slice(roof,2,12).paths,[]);
  assert.equal(slice(roof,2,-10).box,null);
  assert.deepEqual(slice(roof,0,0).box.size,[20,12]);
});

test('solid prefix in binary, open edges, no diagonal from a flat patch',()=>{
  const b=new ArrayBuffer(184), v=new DataView(b);
  new Uint8Array(b).set(new TextEncoder().encode('solid test'));
  v.setUint32(80,2,true);
  const vertices=[[0,0,0,1,0,0,1,1,0],[1,1,0,0,1,0,0,0,0]];
  vertices.forEach((t,i)=>t.forEach((x,k)=>v.setFloat32(96+i*50+k*4,x,true)));
  const mesh=parse(b);
  assert.equal(slice(mesh,2,0).length,4);
  const section=slice(mesh,1,.5);
  assert.equal(section.paths.length,1);
  assert.equal(section.paths[0].closed,false);
  assert.equal(section.length,1);
  assert.doesNotMatch(svg(section,'mm'),/Z"/);
  assert.throws(()=>parse(b.slice(0,-1)));
  v.setFloat32(96,NaN,true);
  assert.throws(()=>parse(b));
});

test('bad grammar, partially readable files, degenerate models and limit',()=>{
  for(const s of ['',ascii.replace('outer','inner'),ascii.replace('vertex -10','vertex NaN'),ascii.slice(0,-20),ascii+'x\nfacet']) {
    assert.throws(()=>parse(buffer(s)));
  }
  assert.throws(()=>model([[[0,0,0],[1,1,1],[2,2,2]]]));
  assert.throws(()=>parse(new ArrayBuffer(16*1024*1024+1)));
  assert.throws(()=>model(new Array(60001)));
});

test('eight real mounting holes, central bore, closed axial sections, SVG dimensions',()=>{
  const demo=model(flange()), cut=slice(demo,2,6);
  assert.deepEqual(cut.box.size,[84,84]);
  assert.equal(cut.paths.length,10);
  assert.equal(slice(demo,2,20).paths.length,2);
  for(const axis of [0,1,2]) for(const h of [0,1,5,11,12,20,27]) {
    assert.ok(slice(demo,axis,h).paths.every(p=>p.closed));
  }
  const xml=svg(cut,'cm');
  assert.match(xml,/width="84.84cm"/);
  assert.equal(xml.match(/Z"/g).length,10);
  assert.throws(()=>svg(cut,'px'));
  assert.throws(()=>svg(slice(demo,2,200),'mm'));
});
