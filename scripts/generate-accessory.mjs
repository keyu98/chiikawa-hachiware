import { validateModel } from './outfit-submission.mjs';
import { attachFace } from './outfit-face.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from '../vendor/kurocat/node_modules/three/build/three.module.js';
import { GLTFExporter } from '../vendor/kurocat/node_modules/three/examples/jsm/exporters/GLTFExporter.js';

const [output, style = 'star-pin', color = '#ecab48', trim = '#744913', sizeText = '1', expression] = process.argv.slice(2);
const size = Number(sizeText);
if (!output || !['star-pin', 'bow-tie'].includes(style)
  || (expression !== undefined && style !== 'star-pin')
  || ![color, trim].every((value) => /^#[a-f\d]{6}$/i.test(value)) || !(size >= 0.5 && size <= 1.4)) {
  throw new Error('用法：node scripts/generate-accessory.mjs output.glb star-pin|bow-tie "#ecab48" "#744913" 1 [仅 star-pin 可选装扮表情]');
}
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

function mesh(geometry, tone) {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: tone }));
}

const exporter = new GLTFExporter();
const scene = new THREE.Scene();
const anchor = new THREE.Group();
const accessory = new THREE.Group();
scene.add(anchor);
anchor.add(accessory);
accessory.scale.setScalar(size);

if (style === 'star-pin') {
  anchor.name = 'head';
  if (expression?.endsWith('.png')) attachFace(anchor, exporter, await readFile(expression));
  else if (expression !== undefined) anchor.userData.hachiwareExpression = expression;
  // Head origin is the head bone. +Z faces forward and +Y points up.
  accessory.position.set(.62, .67, .52);
  accessory.rotation.y = .24;
  accessory.rotation.z = -.18;
  const star = new THREE.Shape();
  for (let point = 0; point < 10; point++) {
    const angle = Math.PI / 2 + point * Math.PI / 5;
    const radius = point % 2 === 0 ? .235 : .11;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) star.moveTo(x, y);
    else star.lineTo(x, y);
  }
  star.closePath();
  accessory.add(mesh(new THREE.ExtrudeGeometry(star, { depth: .042, bevelSize: .013, bevelThickness: .013 }), trim));
  accessory.add(mesh(new THREE.ShapeGeometry(star).scale(.85, .85, 1).translate(0, 0, .057), color));
} else {
  anchor.name = 'body';
  // Body origin is the base of the torso. Attach in front of the chest.
  accessory.position.set(0, .59, .53);
  for (const side of [-1, 1]) {
    const loop = new THREE.Shape();
    loop.moveTo(0, 0);
    loop.quadraticCurveTo(side * .37, .31, side * .39, .12);
    loop.quadraticCurveTo(side * .44, -.32, 0, -.04);
    loop.closePath();
    accessory.add(mesh(new THREE.ExtrudeGeometry(loop, { depth: .055, bevelSize: .027, bevelThickness: .018 }), color));
  }
  accessory.add(mesh(new THREE.SphereGeometry(.12, 24, 16).scale(1, .85, .61).translate(0, 0, .061), trim));
}

const buffer = Buffer.from(await exporter.parseAsync(scene, { binary: true }));
await validateModel(buffer);
await writeFile(output, buffer);
console.log(`${output} · ${anchor.name} · ${buffer.length} bytes`);
