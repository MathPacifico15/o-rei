import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Box3, Group, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const names = ['corrida','passe','chute-corrida','chute-penalti','cabecada','dominio-1','dominio-2','comemoracao-capoeira','comemoracao-danca','comemoracao-salto','goleiro-encaixe-1','goleiro-encaixe-2','goleiro-mergulho'];
const loader = new GLTFLoader();
async function load(name) {
  const bytes = await readFile(`public/models/animacoes/${name}.glb`);
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
const assets = await Promise.all(names.map(load));
for (const [index, asset] of assets.entries()) {
  assert.equal(asset.animations.length, 1, `${names[index]} must include a clip`);
  const scene = clone(assets[0].scene);
  const bones = [];
  scene.traverse((o) => { if (o.isBone) bones.push(o); });
  assert.ok(bones.length > 10, 'Mixamo skeleton present');
  const initial = bones.map((bone) => bone.quaternion.clone());
  const clip = asset.animations[0].clone();
  clip.tracks = clip.tracks.filter((track) => !/Hips\.position$/.test(track.name));
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play(); mixer.update(Math.min(.25, clip.duration / 2));
  assert.ok(bones.some((bone, i) => bone.quaternion.angleTo(initial[i]) > .02), `${names[index]} must move the character bones`);
  const actor = new Group(); actor.position.set(2, 0, -12); actor.rotation.y = Math.PI; actor.add(scene);
  for (let frame = 0; frame < 12; frame++) {
    mixer.update(clip.duration / 12);
    scene.position.y = 0;
    actor.updateWorldMatrix(true, false);
    scene.updateMatrixWorld(true);
    scene.traverse((object) => { if (object instanceof SkinnedMesh) object.skeleton.update(); });
    const rawFloor = new Box3().setFromObject(scene, true).min.y;
    scene.position.y = -rawFloor;
    scene.updateMatrixWorld(true);
    scene.traverse((object) => { if (object instanceof SkinnedMesh) object.skeleton.update(); });
    const correctedFloor = new Box3().setFromObject(scene, true).min.y;
    assert.ok(Math.abs(correctedFloor) < .005, `${names[index]} frame ${frame}: foot/mesh clearance ${correctedFloor}`);
  }
  mixer.stopAllAction();
}
console.log(`Mixamo: ${names.length} clips carregados, esqueleto compatível e movimentos aplicados.`);
