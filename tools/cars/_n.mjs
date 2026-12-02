import { NodeIO } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
const io = new NodeIO();
const doc = await io.read(process.argv[2]);
const re = new RegExp(process.argv[3] || '.');
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh(); if (!m) continue;
  const parent = n.getParentNode();
  const name = parent?.getName() ?? n.getName();
  const mats = m.listPrimitives().map(p=>p.getMaterial()?.getName()).join(',');
  if (!re.test(name + ' ' + mats)) continue;
  const b = getBounds(n);
  const c = b.min.map((v,i)=>((v+b.max[i])/2).toFixed(2));
  const s = b.max.map((v,i)=>(v-b.min[i]).toFixed(2));
  const t = m.listPrimitives().reduce((a,p)=>a+(p.getIndices()?.getCount()??0)/3,0);
  console.log(name.padEnd(36), mats.padEnd(30), 'c', c.join(' '), 's', s.join(' '), t);
}
