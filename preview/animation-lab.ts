import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const stage = document.querySelector<HTMLElement>('#stage')!;
const select = document.querySelector('#clip') as unknown as HTMLSelectElement;
const status = document.querySelector<HTMLElement>('#status')!;
const pause = document.querySelector<HTMLButtonElement>('#pause')!;
const speed = document.querySelector<HTMLInputElement>('#speed')!;
const repeat = document.querySelector<HTMLInputElement>('#loop')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; stage.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#172d24');
const camera = new THREE.PerspectiveCamera(38, 1, .01, 100); camera.position.set(2.8, 2.1, 4.8);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, .85, 0); controls.enableDamping = true; controls.minDistance = 1.8; controls.maxDistance = 10; controls.update();
scene.add(new THREE.HemisphereLight('#e5f4ff', '#355b3f', 2.3));
const light = new THREE.DirectionalLight('#fff2d4', 2.4); light.position.set(3, 6, 4); light.castShadow = true; scene.add(light);
const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 64), new THREE.MeshStandardMaterial({ color: '#2d6845', roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -.01; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(10, 20, '#5a9870', '#346f4c'); grid.position.y = .001; scene.add(grid);
const goal = new THREE.Group();
const goalWhite = new THREE.MeshStandardMaterial({ color: '#f0f1e9', roughness: .5 });
for (const x of [-1.45, 1.45]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.5, 8), goalWhite); post.position.set(x, .75, 3.1); goal.add(post); }
const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 2.95, 8), goalWhite); crossbar.rotation.z = Math.PI / 2; crossbar.position.set(0, 1.5, 3.1); goal.add(crossbar);
scene.add(goal);
const loader = new GLTFLoader(); let mixer: THREE.AnimationMixer | undefined; let action: THREE.AnimationAction | undefined; let currentModel: THREE.Group | undefined; let paused = false; let request = 0;
const ballToggle = document.querySelector<HTMLInputElement>('#showBall')!;
let ball: THREE.Group | undefined;
let lastProgress = 0;
let releasePoint: THREE.Vector3 | undefined;
let penaltyAnchor: THREE.Vector3 | undefined;
let initialFloorHeight: number | undefined;
const bonePoint = new THREE.Vector3();
const characterBounds = new THREE.Box3();
function bonePosition(name: string, fallback: THREE.Vector3): THREE.Vector3 {
  const bone = currentModel?.getObjectByName(name);
  if (!bone) return fallback.clone();
  bone.getWorldPosition(bonePoint);
  return bonePoint.clone();
}
function updateBall() {
  if (!ball || !action || !currentModel) return;
  const clip = action.getClip(), progress = Math.max(0, Math.min(1, action.time / clip.duration));
  if (progress + .03 < lastProgress) releasePoint = undefined;
  lastProgress = progress;
  const type = select.value;
  const foot = bonePosition('mixamorigRightFoot', new THREE.Vector3(-.2, .15, .1));
  const leftFoot = bonePosition('mixamorigLeftFoot', new THREE.Vector3(.2, .15, .1));
  const head = bonePosition('mixamorigHead', new THREE.Vector3(0, 1.35, 0));
  const chest = bonePosition('mixamorigSpine2', new THREE.Vector3(0, .9, .1));
  const hand = bonePosition('mixamorigRightHand', new THREE.Vector3(-.3, 1, .1));
  const otherHand = bonePosition('mixamorigLeftHand', new THREE.Vector3(.3, 1, .1));
  const bothHands = hand.clone().add(otherHand).multiplyScalar(.5);
  const ground = .11;
  const lerp = THREE.MathUtils.lerp;
  ball.visible = ballToggle.checked && !type.startsWith('comemoracao-');
  if (type === 'corrida') {
    ball.position.set(foot.x * .35, ground, .42 + .10 * Math.sin(progress * Math.PI * 2));
    ball.rotation.x = -progress * Math.PI * 4;
  } else if (['passe', 'chute-corrida', 'chute-penalti'].includes(type)) {
    const contact = type === 'chute-penalti' ? .50 : type === 'chute-corrida' ? .32 : .35;
    if (progress < contact) {
      if (type === 'chute-penalti') ball.position.set(-.28, ground, .28);
      else ball.position.set(foot.x * .45, ground, .35);
      releasePoint = undefined;
    }
    else {
      if (!releasePoint) releasePoint = type === 'chute-penalti' ? new THREE.Vector3(-.28, ground, .28) : new THREE.Vector3(foot.x * .45, ground, Math.max(.35, foot.z));
      const travel = Math.min(1, (progress - contact) / (type === 'chute-penalti' ? .27 : .46));
      const high = type === 'chute-corrida';
      ball.position.set(lerp(releasePoint.x, 0, travel), high ? ground + 1.25 * Math.sin(travel * Math.PI * .55) : ground, lerp(releasePoint.z, 3.1, travel));
      ball.rotation.x = -travel * Math.PI * 8;
    }
  } else if (type === 'cabecada') {
    const contact = .50;
    // The head bone sits near the neck: offset to the forehead, not the chin.
    const forehead = new THREE.Vector3(head.x, head.y + .40, head.z + .20);
    if (progress < contact) { const t = progress / contact; ball.position.set(lerp(0, forehead.x, t), lerp(2.25, forehead.y, t), lerp(2.5, forehead.z, t)); releasePoint = undefined; }
    else { if (!releasePoint) releasePoint = forehead; const t = Math.min(1, (progress - contact) / .35); ball.position.set(lerp(releasePoint.x, 0, t), lerp(releasePoint.y, 1.35, t), lerp(releasePoint.z, 3.1, t)); }
    ball.rotation.x = -progress * Math.PI * 5;
  } else if (type === 'dominio-1') {
    const chestContact = new THREE.Vector3(chest.x, chest.y + .18, chest.z + .23);
    if (progress < .28) { const t = progress / .28; ball.position.set(lerp(.2, chestContact.x, t), lerp(2.05, chestContact.y, t), lerp(2.1, chestContact.z, t)); }
    else if (progress < .60) { const t = (progress - .28) / .32; ball.position.set(lerp(chestContact.x, foot.x, t), lerp(chestContact.y, ground, t) + .08 * Math.sin(Math.PI * t), lerp(chestContact.z, foot.z + .20, t)); }
    else ball.position.set(foot.x, ground, foot.z + .20);
    ball.rotation.x = progress * Math.PI * 3;
  } else if (type === 'dominio-2') {
    // The clip carries the whole body forward; follow both animated feet.
    const leftShare = .5 + .5 * Math.sin(progress * Math.PI * 6 - Math.PI / 2);
    ball.position.set(lerp(foot.x, leftFoot.x, leftShare), ground, lerp(foot.z, leftFoot.z, leftShare) + .22);
    ball.rotation.x = -progress * Math.PI * 7;
  } else if (type.startsWith('goleiro-')) {
    const contact = type === 'goleiro-mergulho' ? .55 : .50;
    if (progress < contact) { const t = progress / contact; ball.position.set(lerp(.5, bothHands.x, t), lerp(1.3, Math.max(ground, bothHands.y), t), lerp(2.7, bothHands.z + .10, t)); }
    else ball.position.set(bothHands.x, Math.max(ground, bothHands.y), bothHands.z + .10);
    ball.rotation.x = progress * Math.PI * 4;
  } else { ball.position.set(.6, ground, .6); ball.rotation.set(0, 0, 0); }
  goal.visible = ['chute-corrida', 'chute-penalti', 'cabecada'].includes(type);
  stage.dataset.ballPosition = ball.position.toArray().map((n) => n.toFixed(3)).join(',');
  stage.dataset.ballVisible = String(ball.visible);
}
loader.load('/models/bola-futebol.glb', (gltf) => {
  ball = gltf.scene; ball.position.set(.23, .11, .42); ball.visible = ballToggle.checked && !select.value.startsWith('comemoracao-');
  ball.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; }); scene.add(ball);
}, undefined, () => { status.textContent = 'Não foi possível carregar a bola.'; });
ballToggle.addEventListener('change', () => { if (ball) ball.visible = ballToggle.checked && !select.value.startsWith('comemoracao-'); });
async function loadAnimation() {
  const ticket = ++request; status.textContent = 'Carregando animação…';
  try {
    const gltf = await loader.loadAsync(`/models/animacoes/${select.value}.glb`);
    if (ticket !== request) return;
    if (currentModel) { scene.remove(currentModel); currentModel.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) material.dispose(); } }); }
    currentModel = gltf.scene; currentModel.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.castShadow = true; }); scene.add(currentModel);
    const clip = gltf.animations[0]?.clone(); if (!clip) throw new Error('Animação ausente');
    clip.tracks = clip.tracks.filter((track) => !/Hips\.position$/.test(track.name));
    mixer = new THREE.AnimationMixer(currentModel); mixer.timeScale = Number(speed.value); action = mixer.clipAction(clip); lastProgress = 0; releasePoint = undefined; penaltyAnchor = undefined; initialFloorHeight = undefined;
    action.setLoop(repeat.checked ? THREE.LoopRepeat : THREE.LoopOnce, repeat.checked ? Infinity : 1); action.clampWhenFinished = !repeat.checked; action.play();
    if (['chute-corrida', 'chute-penalti', 'cabecada'].includes(select.value)) { camera.position.set(5, 3.1, -4.8); controls.target.set(0, .8, 1.3); }
    else { camera.position.set(2.8, 2.1, 4.8); controls.target.set(0, .85, 0); }
    controls.update();
    paused = false; pause.textContent = 'Pausar'; status.textContent = `${select.selectedOptions[0].text} · pronta`;
  } catch { if (ticket === request) status.textContent = 'Não foi possível carregar essa animação. Atualize a página e tente novamente.'; }
}
select.addEventListener('change', loadAnimation);
document.querySelector('#play')!.addEventListener('click', () => { if (action) { action.reset().play(); lastProgress = 0; releasePoint = undefined; paused = false; pause.textContent = 'Pausar'; } });
pause.addEventListener('click', () => { paused = !paused; pause.textContent = paused ? 'Continuar' : 'Pausar'; });
speed.addEventListener('input', () => { document.querySelector('#speedValue')!.textContent = `${speed.value}×`; if (mixer) mixer.timeScale = Number(speed.value); });
repeat.addEventListener('change', () => { if (action) { action.setLoop(repeat.checked ? THREE.LoopRepeat : THREE.LoopOnce, repeat.checked ? Infinity : 1); action.clampWhenFinished = !repeat.checked; } });
document.querySelector('#reset')!.addEventListener('click', () => { camera.position.set(2.8, 2.1, 4.8); controls.target.set(0, .85, 0); controls.update(); });
new ResizeObserver(() => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); }).observe(stage);
const clock = new THREE.Clock(); function render() {
  requestAnimationFrame(render); const delta = Math.min(clock.getDelta(), .1);
  if (!paused) {
    mixer?.update(delta);
    if (currentModel && select.value === 'chute-penalti') {
      // Remove o deslocamento horizontal capturado para o atleta chutar no mesmo lugar.
      currentModel.position.x = 0; currentModel.position.z = 0; currentModel.updateMatrixWorld(true);
      const hip = bonePosition('mixamorigHips', new THREE.Vector3());
      if (!penaltyAnchor) penaltyAnchor = hip.clone();
      currentModel.position.x = penaltyAnchor.x - hip.x;
      currentModel.position.z = penaltyAnchor.z - hip.z;
    }
    if (currentModel) {
      // Corrige a altura da animação para o tamanho real do jogador.
      // Em movimentos no chão, mantém o ponto mais baixo junto ao piso;
      // em saltos e mergulhos, preserva a subida e impede atravessar o piso.
      currentModel.position.y = 0;
      currentModel.updateMatrixWorld(true);
      currentModel.traverse((object) => { if (object instanceof THREE.SkinnedMesh) object.skeleton.update(); });
      characterBounds.setFromObject(currentModel, true);
      const floorHeight = characterBounds.min.y;
      if (Number.isFinite(floorHeight)) {
        if (initialFloorHeight === undefined) initialFloorHeight = floorHeight;
        const mayLeaveFloor = ['cabecada', 'comemoracao-salto', 'comemoracao-capoeira', 'goleiro-mergulho', 'goleiro-encaixe-2'].includes(select.value);
        currentModel.position.y = mayLeaveFloor ? Math.max(-initialFloorHeight, -floorHeight) : -floorHeight;
      }
      stage.dataset.groundClearance = (characterBounds.min.y + currentModel.position.y).toFixed(4);
    }
    currentModel?.updateMatrixWorld(true); updateBall();
  }
  controls.update(); renderer.render(scene, camera);
} render(); loadAnimation();
