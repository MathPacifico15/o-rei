'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { avatarPalette, defaultAvatarIdentity, parseAvatarIdentity } from '@/game/avatar';
import { beginGesture, MAX_ADVANCE_DISTANCE, newCheckpoint, parseCheckpoint, sceneDirector, seedValue, startScene, stepSpecial, stepWithBall, type FrozenMoment, type Gesture, type MatchMomentResult, type SpecialCheckpoint } from '@/game/special3d';
import { SaveConflictError, SAVE_KEY } from '@/game/persistence';
import { writeCheckpointIfUnchanged } from '@/game/special3d-checkpoint-store';
import './special3d-scene.css';
import { ConfirmedScore } from './confirmed-score';

type Rig = { root: THREE.Group; leftLeg: THREE.Bone; rightLeg: THREE.Bone; leftKnee: THREE.Bone; rightKnee: THREE.Bone; leftArm: THREE.Bone; rightArm: THREE.Bone; leftElbow: THREE.Bone; rightElbow: THREE.Bone; torso: THREE.Bone; head: THREE.Bone };
type Motion = 'idle' | 'run' | 'receive' | 'pass' | 'shot' | 'header' | 'celebrate' | 'dive';
type CartoonRig = { mixer: THREE.AnimationMixer; model: THREE.Object3D; actions: Map<string, THREE.AnimationAction>; current?: string; floorOffset?: number };
const cartoonBounds = new THREE.Box3();
function animateCartoon(rig: CartoonRig | undefined, clip: string | undefined, delta: number, initialTime = 0) {
  if (!rig) return;
  if (clip !== rig.current) {
    const previous = rig.current ? rig.actions.get(rig.current) : undefined;
    const next = clip ? rig.actions.get(clip) : undefined;
    if (previous) previous.fadeOut(.12);
    if (next) { next.reset().setEffectiveWeight(1); if (delta > 0) next.fadeIn(.12); next.play(); next.time = Math.max(0, Math.min(initialTime, next.getClip().duration)); }
    rig.current = clip;
  }
  rig.mixer.update(delta);
  rig.model.position.y = 0;
  // updateMatrixWorld also refreshes the inverse bind matrices on skinned
  // meshes. updateWorldMatrix alone leaves them stale when the actor moves.
  rig.model.parent?.updateWorldMatrix(true, false);
  rig.model.updateMatrixWorld(true);
  rig.model.traverse((object) => { if (object instanceof THREE.SkinnedMesh) object.skeleton.update(); });
  cartoonBounds.setFromObject(rig.model, true);
  if (Number.isFinite(cartoonBounds.min.y)) {
    // Measure relative to the actor, so a deliberate jump is not cancelled.
    const floor = cartoonBounds.min.y - (rig.model.parent?.getWorldPosition(new THREE.Vector3()).y ?? 0);
    if (rig.floorOffset === undefined) rig.floorOffset = floor;
    const airborne = clip === 'cabecada' || clip === 'comemoracao-salto' || clip === 'comemoracao-capoeira' || clip === 'goleiro-mergulho' || clip === 'goleiro-encaixe-2';
    rig.model.position.y = airborne ? Math.max(-rig.floorOffset, -floor) : -floor;
  }
}
function sceneAnimationNames(goalkeeper: boolean, template: ReturnType<typeof sceneDirector>['template']) {
  if (goalkeeper) return ['corrida', 'passe', 'goleiro-encaixe-1', 'goleiro-encaixe-2', 'goleiro-mergulho'];
  const action = template === 'cross-header' ? ['passe', 'cabecada'] : ['passe', 'chute-corrida', 'chute-penalti'];
  return ['corrida', ...action, 'comemoracao-capoeira', 'comemoracao-danca', 'comemoracao-salto', 'goleiro-mergulho'];
}
function animateRig(actor: Rig, motion: Motion, seconds: number, dt: number) {
  const stride = Math.sin(seconds * 10), breathe = Math.sin(seconds * 2.4);
  const kick = Math.sin(Math.min(1, seconds / .38) * Math.PI);
  const target = motion === 'run' ? { leftLeg: stride * .48, rightLeg: -stride * .48, leftKnee: Math.max(0, -stride) * .48, rightKnee: Math.max(0, stride) * .48, leftArm: -stride * .38, rightArm: stride * .38, leftElbow: -.15, rightElbow: -.15, torso: .11, head: 0 }
    : motion === 'pass' || motion === 'shot' ? { leftLeg: -.34, rightLeg: motion === 'shot' ? .95 * kick : .72 * kick, leftKnee: .18, rightKnee: -.15 * kick, leftArm: -.22, rightArm: .3, leftElbow: -.28, rightElbow: -.28, torso: .2, head: -.12 }
    : motion === 'receive' ? { leftLeg: -.14, rightLeg: .26, leftKnee: .24, rightKnee: .12, leftArm: -.17, rightArm: .17, leftElbow: -.2, rightElbow: -.2, torso: .08, head: -.15 }
    : motion === 'header' ? { leftLeg: -.24, rightLeg: -.24, leftKnee: .38, rightKnee: .38, leftArm: -.75, rightArm: -.75, leftElbow: -.4, rightElbow: -.4, torso: -.42, head: .38 }
    : motion === 'celebrate' ? { leftLeg: -.1, rightLeg: .1, leftKnee: .12, rightKnee: .12, leftArm: -2.35, rightArm: -2.35, leftElbow: -.4, rightElbow: -.4, torso: -.1, head: -.1 }
    : motion === 'dive' ? { leftLeg: -.3, rightLeg: .35, leftKnee: .25, rightKnee: .25, leftArm: -1.35, rightArm: -1.35, leftElbow: -.2, rightElbow: -.2, torso: .3, head: -.1 }
    : { leftLeg: breathe * .025, rightLeg: -breathe * .025, leftKnee: .05, rightKnee: .05, leftArm: breathe * .03, rightArm: -breathe * .03, leftElbow: -.08, rightElbow: -.08, torso: breathe * .018, head: -breathe * .018 };
  const mix = 1 - Math.exp(-Math.max(0, dt) * 15);
  for (const part of ['leftLeg', 'rightLeg', 'leftKnee', 'rightKnee', 'leftArm', 'rightArm', 'leftElbow', 'rightElbow', 'torso', 'head'] as const) actor[part].rotation.x = THREE.MathUtils.lerp(actor[part].rotation.x, target[part], mix);
  const spread = motion === 'celebrate' ? .35 : motion === 'dive' ? .95 : motion === 'header' ? .3 : 0;
  actor.leftArm.rotation.z = THREE.MathUtils.lerp(actor.leftArm.rotation.z, -spread, mix);
  actor.rightArm.rotation.z = THREE.MathUtils.lerp(actor.rightArm.rotation.z, spread, mix);
}
const labels: Record<string, string> = { received: 'Passe recebido', returned: 'Tabela completada', intercepted: 'Passe interceptado', goal: 'GOL!', saved: 'Boa defesa', blocked: 'Chute bloqueado', post: 'Na trave', wide: 'Para fora', short: 'Força insuficiente', keeperCatch: 'Cruzamento encaixado!', keeperMiss: 'Não conseguiu encaixar' };
function rig(spec: FrozenMoment['avatar'], rival = false, goalkeeper = false): Rig {
  const root = new THREE.Group();
  const appearance = spec.appearance ? parseAvatarIdentity(spec.appearance, spec.age ?? 16) : defaultAvatarIdentity();
  const skin = new THREE.MeshStandardMaterial({ color: rival ? '#bd9375' : spec.skin, roughness: .86 });
  const shirt = new THREE.MeshStandardMaterial({ color: rival ? '#a53939' : spec.shirt, roughness: .82 });
  const shorts = new THREE.MeshStandardMaterial({ color: rival ? '#313d50' : spec.shorts, roughness: .87 });
  const socks = new THREE.MeshStandardMaterial({ color: rival ? '#e8e8e4' : spec.socks, roughness: .9 });
  const hair = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: .9 });
  const bone = (parent: THREE.Object3D, x: number, y: number, z = 0) => { const part = new THREE.Bone(); part.position.set(x, y, z); parent.add(part); return part; };
  const shape = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };
  const hips = bone(root, 0, 1.03), torso = bone(hips, 0, .3);
  const jerseyGeometry = new THREE.CylinderGeometry(.26, .2, .62, 16, 8);
  jerseyGeometry.translate(0, 1.55, 0);
  const vertices = jerseyGeometry.getAttribute('position');
  const boneIndices: number[] = [], boneWeights: number[] = [];
  for (let index = 0; index < vertices.count; index++) {
    const upper = THREE.MathUtils.clamp((vertices.getY(index) - 1.28) / .52, 0, 1);
    boneIndices.push(0, 1, 0, 0);
    boneWeights.push(1 - upper, upper, 0, 0);
  }
  jerseyGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(boneIndices, 4));
  jerseyGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(boneWeights, 4));
  const jersey = new THREE.SkinnedMesh(jerseyGeometry, shirt); jersey.castShadow = true; root.add(jersey);
  root.updateMatrixWorld(true);
  jersey.bind(new THREE.Skeleton([hips, torso]));
  shape(hips, new THREE.BoxGeometry(.42, .26, .28), shorts, 0, -.04, 0);
  const head = bone(torso, 0, .68);
  const face = shape(head, new THREE.SphereGeometry(.17, 14, 12), skin, 0, .11, 0);
  face.scale.set(appearance.face === 'redondo' ? 1.11 : appearance.face === 'angular' ? 1.04 : 1, appearance.face === 'oval' ? 1.12 : appearance.face === 'angular' ? .94 : 1, 1);
  if (appearance.hairStyle !== 'raspado') {
    const cap = shape(head, new THREE.SphereGeometry(.176, 14, 8, 0, Math.PI * 2, 0, Math.PI * .48), hair, 0, .16, 0);
    cap.scale.y = appearance.hairStyle === 'medio' ? 1.18 : 1;
    if (appearance.hairStyle === 'medio') for (const side of [-1, 1]) shape(head, new THREE.SphereGeometry(.06, 8, 7), hair, side * .15, .07, -.01);
    if (appearance.hairStyle === 'crespo') for (let i = 0; i < 6; i++) shape(head, new THREE.SphereGeometry(.06, 8, 7), hair, (i - 2.5) * .055, .27 + (i % 2) * .012, .055);
  }
  const iris = new THREE.MeshStandardMaterial({ color: avatarPalette.eyes[appearance.eyes], roughness: .4 });
  const brow = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: .9 });
  for (const side of [-1, 1]) {
    shape(head, new THREE.SphereGeometry(.019, 10, 8), iris, side * .063, .135, .158);
    const browMesh = shape(head, new THREE.BoxGeometry(.065, appearance.brows === 'marcada' ? .015 : .009, .012), brow, side * .061, .193, .139);
    browMesh.rotation.z = side * (appearance.brows === 'marcada' ? .18 : .08);
  }
  shape(head, new THREE.SphereGeometry(.024, 8, 6), skin, 0, .095, .176);
  if (appearance.beard !== 'nenhuma') {
    const beard = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: 1, transparent: appearance.beard === 'rala', opacity: appearance.beard === 'rala' ? .55 : 1 });
    const chin = shape(head, new THREE.SphereGeometry(.115, 12, 8), beard, 0, .015, .069); chin.scale.set(1.1, .45, .75);
  }
  if (appearance.accessory === 'faixa') {
    const band = shape(head, new THREE.TorusGeometry(.167, .012, 5, 20), new THREE.MeshStandardMaterial({ color: '#dcc47b', roughness: .6 }), 0, .205, 0); band.rotation.x = Math.PI / 2;
  }
  const leftArm = bone(torso, -.3, .45), rightArm = bone(torso, .3, .45);
  const glove = new THREE.MeshStandardMaterial({ color: '#e7b752', roughness: .65 });
  const leftElbow = bone(leftArm, 0, -.39), rightElbow = bone(rightArm, 0, -.39);
  for (const [arm, elbow] of [[leftArm, leftElbow], [rightArm, rightElbow]]) { shape(arm, new THREE.CapsuleGeometry(.085, .25, 4, 8), shirt, 0, -.18, 0); shape(elbow, new THREE.CapsuleGeometry(.065, .15, 4, 8), goalkeeper ? glove : skin, 0, -.11, 0); if (goalkeeper) shape(elbow, new THREE.BoxGeometry(.16, .13, .12), glove, 0, -.24, .03); if (appearance.accessory === 'munhequeira') shape(elbow, new THREE.CylinderGeometry(.071, .071, .045, 10), new THREE.MeshStandardMaterial({ color: '#dcc47b', roughness: .7 }), 0, -.1, 0); }
  const leftLeg = bone(hips, -.13, -.18), rightLeg = bone(hips, .13, -.18);
  const leftKnee = bone(leftLeg, 0, -.43), rightKnee = bone(rightLeg, 0, -.43);
  for (const [leg, knee] of [[leftLeg, leftKnee], [rightLeg, rightKnee]]) { shape(leg, new THREE.CapsuleGeometry(.095, .29, 4, 8), shorts, 0, -.22, 0); shape(knee, new THREE.CapsuleGeometry(.075, .27, 4, 8), socks, 0, -.19, 0); shape(knee, new THREE.BoxGeometry(.16, .11, .32), shorts, 0, -.39, -.09); }
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d'); if (ctx) { ctx.fillStyle = '#ffffff'; ctx.font = 'bold 92px Arial'; ctx.textAlign = 'center'; ctx.fillText(String(spec.number), 64, 94); }
  const number = new THREE.Mesh(new THREE.PlaneGeometry(.22, .22), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false })); number.position.set(0, .21, .26); torso.add(number);
  const backNumber = number.clone(); backNumber.rotation.y = Math.PI; backNumber.position.z = -.26; torso.add(backNumber);
  return { root, torso, head, leftLeg, rightLeg, leftKnee, rightKnee, leftArm, rightArm, leftElbow, rightElbow };
}
function field(scene: THREE.Scene, quality: 'high' | 'low') {
  const turf = new THREE.Mesh(new THREE.PlaneGeometry(62, 100), new THREE.MeshStandardMaterial({ color: '#294d3a', roughness: 1 })); turf.rotation.x = -Math.PI / 2; turf.position.z = -1; turf.receiveShadow = true; scene.add(turf);
  const stripeMaterial = new THREE.MeshBasicMaterial({ color: '#315a42', transparent: true, opacity: .42 });
  for (let z = -48; z < 50; z += 12) { const stripe = new THREE.Mesh(new THREE.PlaneGeometry(62, 6), stripeMaterial); stripe.rotation.x = -Math.PI / 2; stripe.position.set(0, .008, z); scene.add(stripe); }
  const line = new THREE.MeshBasicMaterial({ color: '#d8e4d7' });
  const bar = (width: number, depth: number, x: number, z: number) => { const mark = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), line); mark.rotation.x = -Math.PI / 2; mark.position.set(x, .018, z); scene.add(mark); };
  bar(62, .1, 0, -48); bar(.1, 100, -30, -1); bar(.1, 100, 30, -1); bar(.1, 33, -20.15, -31.5); bar(.1, 33, 20.15, -31.5); bar(40.3, .1, 0, -15); bar(40.3, .1, 0, -48);
  const postMaterial = new THREE.MeshStandardMaterial({ color: '#f0f0e9', metalness: .3, roughness: .32 });
  const post = (x: number, y: number, z: number, height: number, horizontal = false) => { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.065, .065, height, 12), postMaterial); if (horizontal) mesh.rotation.z = Math.PI / 2; mesh.position.set(x, y, z); mesh.castShadow = true; scene.add(mesh); };
  post(-3.66, 1.22, -48, 2.44); post(3.66, 1.22, -48, 2.44); post(0, 2.44, -48, 7.32, true);
  const net = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(7.32, 2.44, 2)), new THREE.LineBasicMaterial({ color: '#dae3df', transparent: true, opacity: .38 })); net.position.set(0, 1.22, -49); scene.add(net);
  const stands = new THREE.Mesh(new THREE.BoxGeometry(90, 10, 8), new THREE.MeshStandardMaterial({ color: '#1a2730', roughness: 1 })); stands.position.set(0, 4, -58); scene.add(stands);
  for (const side of [-1, 1]) { const terrace = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 105), new THREE.MeshStandardMaterial({ color: '#21323b', roughness: 1 })); terrace.position.set(side * 37, 3, -2); scene.add(terrace); }
  if (quality === 'high') for (let i = 0; i < 150; i++) { const dot = new THREE.Mesh(new THREE.BoxGeometry(.18, .24, .08), new THREE.MeshBasicMaterial({ color: i % 3 ? '#a9b8b3' : '#c59c62' })); dot.position.set((i % 50 - 25) * 1.6, 1.5 + Math.floor(i / 50) * 1.1, -53.8); scene.add(dot); }
}
const CHECKPOINT_PREFIX = 'o-rei:special3d:';
const controlPhases = ['pass', 'shot', 'header', 'keeperDistribution', 'keeperRead'];
export default function Special3DScene({ context: frozen, onClose, debutPosition }: { context: FrozenMoment; debutPosition?: string; onClose: (result?: MatchMomentResult) => void }) {
  const [context] = useState(frozen);
  const goalkeeper = context.role === 'keeper';
  const director = sceneDirector(context);
  const [initial] = useState(() => {
    try {
      const raw = typeof window === 'undefined' ? null : localStorage.getItem(CHECKPOINT_PREFIX + context.momentId);
      return { raw, checkpoint: raw ? parseCheckpoint(raw, context) : newCheckpoint(context), problem: false };
    } catch {
      return { raw: null, checkpoint: newCheckpoint(context), problem: true };
    }
  });
  const [checkpoint, setCheckpoint] = useState(initial.checkpoint);
  const state = useRef(checkpoint); const canvas = useRef<HTMLDivElement>(null); const rendererRef = useRef<THREE.WebGLRenderer | null>(null); const ballRef = useRef<THREE.Mesh | null>(null); const rigs = useRef<Rig[]>([]);
  const ballScreen = useRef<{ x: number; y: number } | null>(null); const cameraRef = useRef<THREE.PerspectiveCamera | null>(null); const dragging = useRef(false);
  const cameraYaw = useRef(0); const cameraDrag = useRef<{ startX: number; startY: number; lastX: number; moved: boolean } | null>(null);
  const [paused, setPaused] = useState(() => checkpoint.phase !== 'intro' && checkpoint.phase !== 'result'); const pausedRef = useRef(paused); const [quality, setQuality] = useState<'high' | 'low'>('high'); const [unsupported, setUnsupported] = useState(false);
  const [resumeSeconds, setResumeSeconds] = useState(0);
  const [graphicsLost, setGraphicsLost] = useState(false);
  const [pauseSaving, setPauseSaving] = useState(false);
  const pauseWrite = useRef<Promise<boolean> | null>(null);
  const hiddenPause = useRef(false);
  const [aim, setAim] = useState(0); const [force, setForce] = useState(.9); const curve = 0; const [gesture, setGesture] = useState<{ x: number; y: number; forcePct: number; points: Array<{ x: number; y: number }> } | null>(null);
  const [message, setMessage] = useState('A câmera apresenta seu atleta. O tutorial pausa antes do primeiro gesto.');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const reduceMotion = useRef(false);
  const [checkpointConflict, setCheckpointConflict] = useState(initial.problem);
  const checkpointConflictRef = useRef(initial.problem);
  const checkpointExpected = useRef(initial.raw);
  const checkpointQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const closing = useRef(false);
  const [animationStatus, setAnimationStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const animationsReady = useRef(false);
  const markCheckpointConflict = useCallback(() => { checkpointConflictRef.current = true; pausedRef.current = true; setPaused(true); setCheckpointConflict(true); }, []);
  const saveCheckpoint = useCallback((next: SpecialCheckpoint) => {
    const raw = JSON.stringify(next), key = CHECKPOINT_PREFIX + context.momentId;
    checkpointQueue.current = checkpointQueue.current.then(async () => {
      if (checkpointConflictRef.current) return false;
      try { checkpointExpected.current = await writeCheckpointIfUnchanged(localStorage, key, raw, checkpointExpected.current, navigator.locks); return true; }
      catch (error) { if (error instanceof SaveConflictError) markCheckpointConflict(); else { pausedRef.current = true; setPaused(true); setMessage('Não foi possível salvar a jogada. Libere espaço antes de continuar.'); } return false; }
    });
    return checkpointQueue.current;
  }, [context.momentId, markCheckpointConflict]);
  const persist = useCallback((next: SpecialCheckpoint) => { if (checkpointConflictRef.current) return; state.current = next; setCheckpoint(next); void saveCheckpoint(next); }, [saveCheckpoint]);
  const pauseScene = useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
    setResumeSeconds(0);
    dragging.current = false;
    cameraDrag.current = null;
    setGesture(null);
    setCheckpoint(state.current);
    setPauseSaving(true);
    const write = saveCheckpoint(state.current);
    pauseWrite.current = write;
    void write.then(() => {
      if (pauseWrite.current === write) {
        pauseWrite.current = null;
        setPauseSaving(false);
      }
    });
  }, [saveCheckpoint]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => { reduceMotion.current = media.matches; };
    syncMotion();
    media.addEventListener('change', syncMotion);
    queueMicrotask(() => setCanFullscreen(document.fullscreenEnabled && typeof shellRef.current?.requestFullscreen === 'function'));
    let wasFullscreen = false;
    const fullscreenChanged = () => {
      const active = document.fullscreenElement === shellRef.current;
      setFullscreen(active);
      if (wasFullscreen && !active && !closing.current && state.current.phase !== 'result') pauseScene();
      wasFullscreen = active;
    };
    document.addEventListener('fullscreenchange', fullscreenChanged);
    return () => {
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      media.removeEventListener('change', syncMotion);
      if (dialog.open) dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [pauseScene]);
  useEffect(() => {
    const pause = () => { if (state.current.phase !== 'intro' && state.current.phase !== 'result') pauseScene(); };
    const hidden = () => {
      if (document.hidden && state.current.phase !== 'intro' && state.current.phase !== 'result') {
        hiddenPause.current = true;
        pause();
      }
    };
    const changed = (event: StorageEvent) => {
      if ((event.key === CHECKPOINT_PREFIX + context.momentId && event.newValue !== checkpointExpected.current)
        || event.key === SAVE_KEY || event.key === null) markCheckpointConflict();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', pause);
    window.addEventListener('orientationchange', pause);
    window.addEventListener('storage', changed);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('blur', pause);
      window.removeEventListener('orientationchange', pause);
      window.removeEventListener('storage', changed);
    };
  }, [context.momentId, markCheckpointConflict, pauseScene]);
  useEffect(() => {
    if (!resumeSeconds) return;
    const timer = window.setTimeout(() => {
      setResumeSeconds(resumeSeconds - 1);
      if (resumeSeconds !== 1 || document.hidden || graphicsLost || closing.current || checkpointConflictRef.current) return;
      hiddenPause.current = false;
      pausedRef.current = false;
      setPaused(false);
      canvas.current?.focus({ preventScroll: true });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resumeSeconds, graphicsLost]);
  useEffect(() => {
    if (!canvas.current || checkpointConflict) return;
    canvas.current.dataset.animationStatus = 'loading';
    animationsReady.current = false;
    queueMicrotask(() => setAnimationStatus('loading'));
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: quality === 'high', powerPreference: quality === 'low' ? 'low-power' : 'high-performance' }); } catch { queueMicrotask(() => setUnsupported(true)); return; }
    rendererRef.current = renderer; renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'low' ? 1 : 1.6)); renderer.shadowMap.enabled = quality === 'high'; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    canvas.current.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#132631'); scene.fog = new THREE.Fog('#132631', 75, 130);
    const camera = new THREE.PerspectiveCamera(47, 1, .1, 180);
    // Keep a stable view of the play area; only deliberate camera controls orbit it.
    const cameraTarget = new THREE.Vector3(0, 1.2, goalkeeper ? -37 : director.athleteZ - 8);
    const cameraAnchor = new THREE.Vector3(0, goalkeeper ? 8 : 7, goalkeeper ? -54 : director.cameraZ);
    camera.position.copy(cameraAnchor); camera.lookAt(cameraTarget); cameraRef.current = camera;
    scene.add(new THREE.HemisphereLight('#b5d2ee', '#284532', 2.1)); const sunlight = new THREE.DirectionalLight('#fff1cf', 2.6); sunlight.position.set(-11, 25, 8); sunlight.castShadow = quality === 'high'; sunlight.shadow.mapSize.set(1024, 1024); sunlight.shadow.camera.left = -35; sunlight.shadow.camera.right = 35; sunlight.shadow.camera.top = 45; sunlight.shadow.camera.bottom = -55; scene.add(sunlight);
    field(scene, quality);
    const athlete = rig(context.avatar, false, goalkeeper); athlete.root.position.set(0, 0, director.athleteZ); scene.add(athlete.root);
    const receiver = rig({ ...context.avatar, number: 10 }); receiver.root.position.set(director.template === 'cross-header' ? -9 : 0, 0, director.receiverZ); receiver.root.visible = director.template !== 'shot-block'; scene.add(receiver.root);
    if (director.template === 'triangulation') receiver.root.rotation.y = Math.PI;
    const defender = rig(context.avatar, true); defender.root.position.set(goalkeeper ? 2 + seedValue(context.seed, 42) * 1.2 : 1.1 + seedValue(context.seed, 2) * 2.2, 0, goalkeeper ? -29 : -4); defender.root.visible = director.template !== 'shot-block' && director.template !== 'cross-header'; scene.add(defender.root);
    const blocker = rig(context.avatar, true); blocker.root.position.set(-1.4 + (seedValue(context.seed, 3) - .5) * 2, 0, -27); blocker.root.visible = !goalkeeper && director.template !== 'cross-header'; scene.add(blocker.root);
    const keeper = rig({ ...context.avatar, shirt: '#e2ad45', shorts: '#282f3b', number: 1 }, false, true); keeper.root.position.set(0, 0, -46.7); keeper.root.visible = !goalkeeper; scene.add(keeper.root);
    rigs.current = [athlete, receiver, defender, blocker, keeper];
    let disposed = false;
    const cartoonRigs: Array<CartoonRig | undefined> = [];
    const loader = new GLTFLoader();
    Promise.all(sceneAnimationNames(goalkeeper, director.template).map(async (name) => ({ name, gltf: await loader.loadAsync(`/models/animacoes/${name}.glb`) }))).then((assets) => {
      if (disposed) return;
      const base = assets.find((asset) => asset.name === 'corrida')!.gltf;
      const appearances = [context.avatar, { ...context.avatar, number: 10 }, context.avatar, context.avatar, { ...context.avatar, shirt: '#e2ad45', shorts: '#282f3b', number: 1 }];
      rigs.current.forEach((actor, index) => {
        const model = cloneSkeleton(base.scene);
        const spec = appearances[index];
        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            const materials = (Array.isArray(object.material) ? object.material : [object.material]).map((source) => {
              const material = source.clone();
              if (material instanceof THREE.MeshStandardMaterial) {
                const name = material.name.replace(/\.\d+$/, '');
                if (name === 'Pele') material.color.set(index === 2 || index === 3 ? '#bd9375' : spec.skin);
                else if (name.startsWith('Cabelo')) material.color.set(spec.hair);
                else if (name === 'Camisa verde') material.color.set(index === 2 || index === 3 ? '#a53939' : spec.shirt);
                else if (name === 'Calção grafite') material.color.set(index === 2 || index === 3 ? '#313d50' : spec.shorts);
                else if (name === 'Meias') material.color.set(spec.socks);
              }
              return material;
            });
            object.material = Array.isArray(object.material) ? materials : materials[0];
          }
        });
        const numberCanvas = document.createElement('canvas'); numberCanvas.width = 128; numberCanvas.height = 128;
        const numberContext = numberCanvas.getContext('2d');
        if (numberContext) {
          numberContext.fillStyle = '#ffffff'; numberContext.font = 'bold 96px Arial'; numberContext.textAlign = 'center'; numberContext.fillText(String(spec.number), 64, 99);
          const numberMaterial = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(numberCanvas), transparent: true, depthWrite: false });
          const number = new THREE.Mesh(new THREE.PlaneGeometry(.18, .18), numberMaterial);
          number.position.set(0, .80, .20); model.add(number);
          const back = number.clone(); back.rotation.y = Math.PI; back.position.z = -.20; model.add(back);
        }
        actor.root.traverse((object) => { if (object instanceof THREE.Mesh) object.visible = false; });
        actor.root.add(model);
        const mixer = new THREE.AnimationMixer(model);
        const actions = new Map<string, THREE.AnimationAction>();
        for (const { name, gltf } of assets) {
          const source = gltf.animations[0];
          if (!source) continue;
          const clip = source.clone();
          // The match engine controls player positions; discard motion capture root travel.
          clip.tracks = clip.tracks.filter((track) => !/Hips\.position$/.test(track.name));
          const action = mixer.clipAction(clip);
          action.setLoop(name === 'corrida' ? THREE.LoopRepeat : THREE.LoopOnce, name === 'corrida' ? Infinity : 1);
          action.clampWhenFinished = name !== 'corrida';
          actions.set(name, action);
        }
        cartoonRigs[index] = { mixer, model, actions };
      });
      if (canvas.current) canvas.current.dataset.animationStatus = 'ready';
      animationsReady.current = true;
      setAnimationStatus('ready');
    }).catch(() => { if (!disposed) { if (canvas.current) canvas.current.dataset.animationStatus = 'error'; setAnimationStatus('error'); setMessage('Não foi possível carregar as animações. Saia e tente novamente; sua jogada ficará salva.'); } });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(.11, 20, 14), new THREE.MeshStandardMaterial({ color: '#f8f6ed', roughness: .75 })); ball.castShadow = true; scene.add(ball); ballRef.current = ball;
    const advanceRing = new THREE.Mesh(new THREE.RingGeometry(MAX_ADVANCE_DISTANCE - .035, MAX_ADVANCE_DISTANCE, 64), new THREE.MeshBasicMaterial({ color: '#e8cd75', transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false }));
    advanceRing.rotation.x = -Math.PI / 2; scene.add(advanceRing);
    loader.load('/models/bola-futebol.glb', (gltf) => {
      if (disposed) return;
      gltf.scene.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; });
      ball.add(gltf.scene); ball.material.visible = false; ball.castShadow = false;
    }, undefined, () => { if (!disposed) setMessage('Não foi possível carregar a bola; usando a bola provisória.'); });
    const resize = () => { if (!canvas.current) return; const width = canvas.current.clientWidth, height = canvas.current.clientHeight; if (!width || !height) return; camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); };
    const observer = new ResizeObserver(resize); observer.observe(canvas.current); resize();
    setGraphicsLost(false);
    const contextLost = (event: Event) => {
      event.preventDefault();
      pausedRef.current = true;
      setPaused(true);
      setResumeSeconds(0);
      setGraphicsLost(true);
      saveFrame(state.current);
      setMessage('Gráficos pausados. Recarregue a página para restaurar a cena sem perder a tentativa.');
    };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    let raf = 0, last = performance.now(), accumulator = 0, frames = 0, lastFps = last, lastSave = last, prior = state.current, lastRender = last;
    let recentFrames: SpecialCheckpoint[] = [], replayFrames: SpecialCheckpoint[] = [];
    let receiverReturnActive = false, receiverContactX = 0;
    const saveFrame = (next: SpecialCheckpoint) => { void saveCheckpoint(next); };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const delta = Math.min((now - last) / 1000, .1); last = now;
      if (!pausedRef.current && animationsReady.current) {
        accumulator += delta;
        while (accumulator >= 1 / 120) { const previous = state.current; const stepped = stepSpecial(previous, 1 / 120);
          const next: SpecialCheckpoint = reduceMotion.current && stepped.phase === 'replay'
            ? { ...stepped, phase: 'result', replayUntil: 0 } : stepped;
          prior = previous; state.current = next; accumulator -= 1 / 120;
          if (previous.phase.startsWith('flight') || previous.phase === 'keeperRead') {
            recentFrames.push(previous);
            if (recentFrames.length > 240) recentFrames.shift();
          }
          if (previous.phase !== 'replay' && next.phase === 'replay') { replayFrames = recentFrames; recentFrames = []; if (canvas.current) canvas.current.dataset.replayFrames = String(replayFrames.length); }
          if (next.phase !== previous.phase || next.actions.length !== previous.actions.length || Boolean(next.advanceMotion) !== Boolean(previous.advanceMotion)) { setCheckpoint(next); if (previous.advanceMotion && !next.advanceMotion) setMessage('Avanço concluído. Escolha o passe ou o chute.'); else if (next.phase !== previous.phase || next.actions.length !== previous.actions.length) setMessage(next.phase === 'keeperRead' ? 'Reposição recebida. Observe o cruzamento e escolha seu mergulho.' : next.phase === 'header' ? 'O cruzamento chegou. Arraste da bola para cabecear.' : next.actions.length > previous.actions.length ? labels[next.actions.at(-1)!] : next.phase === 'shot' ? 'Passe recebido. Arraste da bola para finalizar.' : next.phase === 'result' ? labels[next.result?.outcome ?? 'short'] : ''); saveFrame(next); }
        }
        if (now - lastSave > 400) { lastSave = now; if (state.current.advanceMotion || state.current.phase.startsWith('flight') || state.current.phase === 'keeperRead') saveFrame(state.current); }
      }
      const live = state.current;
      if ((pausedRef.current || live.phase === 'intro' || live.phase === 'result') && now - lastRender < 1000 / 15) return;
      lastRender = now;
      if (canvas.current) canvas.current.dataset.advanceMoving = String(Boolean(live.advanceMotion));
      const replayIndex = live.phase === 'replay' && replayFrames.length ? Math.min(replayFrames.length - 1, Math.floor((1 - (live.replayUntil ?? 0) / 2) * replayFrames.length)) : -1;
      const current = replayIndex >= 0 ? replayFrames[replayIndex] : live;
      advanceRing.visible = !goalkeeper && !pausedRef.current && !live.advanceMotion && ['pass', 'shot'].includes(live.phase) && (live.stepsTaken ?? 0) === 0;
      advanceRing.position.set(live.ball.x, .024, live.ball.z);
      const alpha = replayIndex >= 0 ? 1 : Math.min(1, accumulator * 120); ball.position.set(THREE.MathUtils.lerp(prior.ball.x, current.ball.x, alpha), THREE.MathUtils.lerp(prior.ball.y, current.ball.y, alpha), THREE.MathUtils.lerp(prior.ball.z, current.ball.z, alpha));
      if (current.phase === 'flightReturn') {
        if (!receiverReturnActive) receiverContactX = current.ball.x;
        receiverReturnActive = true; receiver.root.position.x = receiverContactX;
      } else { receiverReturnActive = false; if (director.template !== 'cross-header') receiver.root.position.x = 0; }
      if (!goalkeeper && director.template !== 'cross-header') {
        const baseZ = director.template === 'pass-shot' ? director.athleteZ : director.athleteZ + .7;
        const destination = current.advanceDestination ?? { x: 0, z: director.ballStart.z - (current.stepsTaken ?? 0) * .6 };
        if (current.advanceMotion) {
          athlete.root.position.z = ball.position.z + baseZ - director.ballStart.z;
          athlete.root.position.x = ball.position.x;
        } else {
          athlete.root.position.z = THREE.MathUtils.lerp(athlete.root.position.z, baseZ + destination.z - director.ballStart.z, Math.min(1, delta * 8));
          athlete.root.position.x = THREE.MathUtils.lerp(athlete.root.position.x, destination.x, Math.min(1, delta * 8));
        }
      }
      if (goalkeeper) {
        const distribution = current.phase === 'keeperDistribution' || current.phase === 'flightDistribution';
        const progress = current.phase === 'flightDistribution' ? THREE.MathUtils.clamp((current.ball.z + 42) / 23, 0, 1) : 0;
        athlete.root.position.z = distribution ? THREE.MathUtils.lerp(-41.3, director.athleteZ, progress) : director.athleteZ;
      }
      if (!goalkeeper && director.template === 'cross-header') {
        const crossProgress = THREE.MathUtils.clamp((director.ballStart.z - current.ball.z) / (director.ballStart.z - director.athleteZ), 0, 1);
        const jump = current.phase === 'flightCross' ? Math.sin(crossProgress * Math.PI / 2) * .45
          : current.phase === 'header' ? .45
            : current.phase === 'flightHeader' ? .45 * Math.max(0, 1 - current.elapsed / .45) : 0;
        athlete.root.position.y = jump;
      }
      if (!goalkeeper) athlete.root.rotation.y = current.advanceMotion ? Math.atan2(current.advanceMotion.to.x - current.advanceMotion.from.x, current.advanceMotion.to.z - current.advanceMotion.from.z) : current.phase === 'intro' || current.phase === 'result' ? 0 : Math.PI;
      if (goalkeeper) athlete.root.position.x = THREE.MathUtils.lerp(prior.keeperX, current.keeperX, alpha);
      else keeper.root.position.x = THREE.MathUtils.lerp(prior.keeperX, current.keeperX, alpha);
      if (canvas.current) canvas.current.dataset.playerZ = athlete.root.position.z.toFixed(3);
      defender.root.position.x = goalkeeper ? 2 + seedValue(context.seed, 42) * 1.2 : 1.1 + seedValue(context.seed, 2) * 2.2 + Math.sin(current.elapsed * 2) * .25;
      blocker.root.position.x = -1.4 + (seedValue(context.seed, 3) - .5) * 2 + Math.sin(current.elapsed * 1.5) * .25;
      const athleteMotion: Motion = current.phase === 'flightSave' ? 'dive'
        : current.phase === 'header' || current.phase === 'flightHeader' ? 'header'
          : current.phase === 'flightCross' ? 'receive'
        : current.phase === 'flightShot' ? 'shot'
          : current.phase === 'flightReturn' ? 'receive'
          : current.phase === 'flightPass' || current.phase === 'flightDistribution' ? 'pass'
            : current.phase === 'shot' || current.phase === 'keeperRead' ? 'receive'
              : (current.phase === 'replay' || current.phase === 'result') && ['goal', 'keeperCatch'].includes(current.result?.outcome ?? '') ? 'celebrate' : 'idle';
      animateRig(athlete, athleteMotion === 'celebrate' && reduceMotion.current ? 'idle' : athleteMotion,
        athleteMotion === 'idle' ? reduceMotion.current ? 0 : now / 1000 : current.elapsed, delta);
      animateRig(receiver, current.phase === 'flightReturn' || current.phase === 'flightCross' ? 'pass' : current.phase === 'flightPass' || current.phase === 'flightDistribution' ? 'run' : current.phase === 'shot' ? 'receive' : 'idle', current.phase === 'flightReturn' || current.phase === 'flightCross' ? current.elapsed : now / 1000, delta);
      animateRig(defender, current.phase.startsWith('flight') ? 'run' : 'idle', now / 1000 + 1.8, delta);
      animateRig(blocker, current.phase === 'flightShot' ? 'run' : 'idle', now / 1000 + .9, delta);
      animateRig(keeper, current.phase === 'flightShot' ? 'dive' : 'idle', current.phase === 'flightShot' ? current.elapsed : now / 1000, delta);
      const variation = Math.abs(context.seed + current.attemptsUsed);
      const athleteClip = current.advanceMotion ? 'corrida' : current.phase === 'flightSave' ? 'goleiro-mergulho'
        : current.phase === 'flightCross' || current.phase === 'header' || current.phase === 'flightHeader' ? 'cabecada'
          : current.phase === 'flightShot' ? (variation % 2 ? 'chute-corrida' : 'chute-penalti')
            : current.phase === 'flightPass' || current.phase === 'flightDistribution' ? 'passe'
              : (current.phase === 'replay' || current.phase === 'result') && current.result?.outcome === 'goal'
                  ? ['comemoracao-capoeira', 'comemoracao-danca', 'comemoracao-salto'][variation % 3]
                  : (current.phase === 'replay' || current.phase === 'result') && current.result?.outcome === 'keeperCatch'
                    ? (variation % 2 ? 'goleiro-encaixe-1' : 'goleiro-encaixe-2') : undefined;
      const receiverClip = current.phase === 'flightReturn' || current.phase === 'flightCross' ? 'passe' : current.phase === 'flightDistribution' ? 'corrida' : undefined;
      if (canvas.current) {
        canvas.current.dataset.motionPhase = current.phase;
        canvas.current.dataset.athleteClip = athleteClip ?? 'idle';
        canvas.current.dataset.receiverClip = receiverClip ?? 'idle';
        canvas.current.dataset.athleteHeight = athlete.root.position.y.toFixed(3);
      }
      if (!pausedRef.current) {
        const contactTime = athleteClip === 'passe' ? 1.6333333 * .35 : athleteClip === 'chute-corrida' ? 1.3333333 * .32 : athleteClip === 'chute-penalti' ? 1.5333333 * .5 : athleteClip === 'cabecada' ? 2.4 * .5 : 0;
        const resumeTime = current.phase === 'flightCross' ? Math.min(1.2, current.elapsed * 1.75)
          : current.phase === 'header' || current.phase === 'flightHeader' ? 1.2
            : contactTime && current.windupRemaining !== undefined ? Math.max(0, contactTime - current.windupRemaining + current.elapsed) : 0;
        const animationDelta = current.phase === 'header' ? 0 : current.phase === 'flightCross' ? delta * 1.75 : delta;
        animateCartoon(cartoonRigs[0], reduceMotion.current && (current.phase === 'replay' || current.phase === 'result') ? undefined : athleteClip, animationDelta, resumeTime);
        const receiverResume = current.phase === 'flightReturn' ? Math.max(0, 1.6333333 * .35 - (current.windupRemaining ?? 0) + current.elapsed) : 0;
        animateCartoon(cartoonRigs[1], receiverClip, delta, receiverResume);
        animateCartoon(cartoonRigs[2], current.phase.startsWith('flight') ? 'corrida' : undefined, delta);
        animateCartoon(cartoonRigs[3], current.phase === 'flightShot' ? 'corrida' : undefined, delta);
        animateCartoon(cartoonRigs[4], current.phase === 'flightShot' ? 'goleiro-mergulho' : undefined, delta);
      }
      athlete.root.rotation.z = goalkeeper && current.phase === 'flightSave' ? -Math.sign(current.keeperTarget) * .24 : 0;
      if (!dragging.current) {
        const base = cameraAnchor.clone().sub(cameraTarget).applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraYaw.current).add(cameraTarget);
        camera.position.copy(base); camera.lookAt(cameraTarget);
        if (canvas.current) { canvas.current.dataset.cameraYaw = cameraYaw.current.toFixed(3); canvas.current.dataset.cameraPosition = camera.position.toArray().map((value) => value.toFixed(3)).join(','); }
      }
      const projected = (goalkeeper && current.phase === 'keeperRead' ? athlete.root.position.clone().add(new THREE.Vector3(0, 1, 0)) : ball.position.clone()).project(camera);
      const bounds = renderer.domElement.getBoundingClientRect();
      ballScreen.current = { x: (projected.x + 1) * bounds.width / 2, y: (1 - projected.y) * bounds.height / 2 };
      if (canvas.current && advanceRing.visible) {
        const hint = new THREE.Vector3(live.ball.x + 1.7, 0, live.ball.z - 1).project(camera);
        canvas.current.dataset.advanceX = ((hint.x + 1) * bounds.width / 2).toFixed(1);
        canvas.current.dataset.advanceY = ((1 - hint.y) * bounds.height / 2).toFixed(1);
      }
      if (!renderer.getContext().isContextLost()) renderer.render(scene, camera);
      frames++; if (now - lastFps >= 1000) { if (canvas.current) canvas.current.dataset.fps = String(Math.round(frames * 1000 / (now - lastFps))); frames = 0; lastFps = now; }
    };
    raf = requestAnimationFrame(loop);
    return () => { disposed = true; cancelAnimationFrame(raf); observer.disconnect(); renderer.domElement.removeEventListener('webglcontextlost', contextLost); renderer.dispose(); renderer.domElement.remove(); scene.traverse((object) => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; for (const material of materials) { if (material instanceof THREE.MeshBasicMaterial && material.map) material.map.dispose(); material.dispose(); } } }); rendererRef.current = null; cameraRef.current = null; };
  }, [checkpointConflict, context, goalkeeper, quality, saveCheckpoint]);
  const take = useCallback((input: Gesture) => { if (pausedRef.current || !animationsReady.current || state.current.advanceMotion) return; const next = beginGesture(state.current, input); if (next !== state.current) { persist(next); setMessage(next.phase === 'flightSave' ? 'Mergulho iniciado. Acompanhe o cruzamento.' : 'A bola está em jogo.'); } }, [persist]);
  const advance = useCallback((destination: { x: number; z: number }) => {
    if (pausedRef.current || !animationsReady.current || state.current.advanceMotion) return;
    const previous = state.current;
    if ((previous.stepsTaken ?? 0) >= 1) { setMessage('Você já usou seu avanço neste lance.'); return; }
    const next = stepWithBall(previous, destination);
    if (next === previous) { setMessage(`Escolha um ponto no campo a até ${MAX_ADVANCE_DISTANCE} metros da bola.`); return; }
    persist(next); setMessage('Conduzindo a bola até o ponto escolhido.');
  }, [persist]);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target !== rendererRef.current?.domElement || pausedRef.current || state.current.advanceMotion || !controlPhases.includes(state.current.phase)) return;
    const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; const origin = ballScreen.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!origin || Math.hypot(x - origin.x, y - origin.y) > Math.max(22, Math.min(32, rect.width * .03))) { cameraDrag.current = { startX: event.clientX, startY: event.clientY, lastX: event.clientX, moved: false }; return; }
    dragging.current = true; setGesture({ x, y, forcePct: 0, points: [{ x, y }] });
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const camera = cameraDrag.current;
    if (camera) { if (Math.hypot(event.clientX - camera.startX, event.clientY - camera.startY) > 8) camera.moved = true; if (camera.moved) cameraYaw.current = THREE.MathUtils.clamp(cameraYaw.current - (event.clientX - camera.lastX) * .008, -1.2, 1.2); camera.lastX = event.clientX; return; }
    if (!gesture) return; const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; setGesture({ ...gesture, forcePct: Math.min(100, Math.round(Math.hypot(x - gesture.x, y - gesture.y) / (rect.height * .45) * 100)), points: [...gesture.points.slice(-12), { x, y }] });
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const camera = cameraDrag.current; cameraDrag.current = null;
    const rect = event.currentTarget.getBoundingClientRect(); const endX = event.clientX - rect.left, endY = event.clientY - rect.top;
    if (camera) {
      if (!camera.moved && Math.hypot(event.clientX - camera.startX, event.clientY - camera.startY) <= 8 && cameraRef.current && ['pass', 'shot'].includes(state.current.phase)) {
        const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(endX / rect.width * 2 - 1, 1 - endY / rect.height * 2), cameraRef.current);
        const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
        if (point) advance({ x: point.x, z: point.z }); else setMessage('Escolha um ponto no campo.');
      }
      return;
    }
    if (!gesture) return; const dx = endX - gesture.x, dy = endY - gesture.y; const middle = gesture.points[Math.floor(gesture.points.length / 2)] ?? { x: gesture.x, y: gesture.y }; const bend = middle.x - (gesture.x + endX) / 2; dragging.current = false; setGesture(null); if (Math.hypot(dx, dy) < 25 || !cameraRef.current) return; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(endX / rect.width * 2 - 1, 1 - endY / rect.height * 2), cameraRef.current); const phase = state.current.phase; const planeZ = phase === 'pass' ? director.receiverZ : phase === 'keeperDistribution' ? -19 : phase === 'keeperRead' ? -46.7 : -48; const target = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ), new THREE.Vector3()); if (!target) return; take({ x: Math.max(-5, Math.min(5, goalkeeper ? -target.x : target.x)), force: Math.min(1, Math.hypot(dx, dy) / (rect.height * .45)), curve: Math.max(-1, Math.min(1, bend / rect.width * 7)) });
  };
  function resumeScene() {
    if (graphicsLost || pauseWrite.current) return;
    if (hiddenPause.current) { setResumeSeconds(3); return; }
    pausedRef.current = false;
    setPaused(false);
    canvas.current?.focus({ preventScroll: true });
  }

  function enterField() {
    if (animationStatus !== 'ready') return;
    resumeScene();
    persist(startScene(state.current));
    setMessage(goalkeeper ? 'Distribua a bola e acompanhe o cruzamento.'
      : director.template === 'cross-header' ? 'Acompanhe o cruzamento e escolha o canto.'
        : director.template === 'shot-block' ? 'Use a abertura entre o bloqueador e o goleiro.'
          : 'Direcione o passe ao companheiro.');
  }

  async function exit() {
    if (closing.current) return;
    closing.current = true;
    pausedRef.current = true;
    setLeaving(true);
    const snapshot = state.current;
    if (!await saveCheckpoint(snapshot)) {
      closing.current = false;
      setLeaving(false);
      return;
    }
    if (document.fullscreenElement === shellRef.current) await document.exitFullscreen().catch(() => {});
    onClose(snapshot.phase === 'result' ? snapshot.result : undefined);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === shellRef.current) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      setMessage('Tela cheia indisponível. Você ainda pode jogar nesta janela.');
    }
  }

  function handleKey(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || pausedRef.current) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, summary')) return;
    if (!controlPhases.includes(state.current.phase)) return;
    const key = event.key.toLowerCase();
    if (!['m', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) return;
    event.preventDefault();
    if (key === 'm' && ['pass', 'shot'].includes(state.current.phase)) moveForward();
    if (key === 'arrowleft') setAim((value) => Math.max(-4, value - .4));
    if (key === 'arrowright') setAim((value) => Math.min(4, value + .4));
    if (key === 'arrowup') setForce((value) => Math.min(1, value + .05));
    if (key === 'arrowdown') setForce((value) => Math.max(.2, value - .05));
    if (key === ' ' && !event.repeat) take({ x: aim, force, curve });
  }

  function moveForward() {
    advance({ x: state.current.ball.x + THREE.MathUtils.clamp(aim / 4, -1, 1), z: state.current.ball.z - 1 });
  }

  const active = controlPhases.includes(checkpoint.phase);
  const attemptsAllowed = context.maxAttempts ?? 2;
  const isTrainingProof = context.momentId.startsWith('proof:');
  const finished = checkpoint.phase === 'result' || checkpoint.phase === 'replay';
  const canAdvance = ['pass', 'shot'].includes(checkpoint.phase) && !checkpoint.advanceMotion && !(checkpoint.stepsTaken ?? 0);
  const instruction = goalkeeper
    ? checkpoint.phase === 'keeperRead' || checkpoint.phase === 'flightSave' ? 'Encaixe o cruzamento' : 'Distribua a bola'
    : ['header', 'flightHeader', 'flightCross'].includes(checkpoint.phase) ? 'Cabeceie o cruzamento'
      : ['shot', 'flightShot'].includes(checkpoint.phase) || director.template === 'shot-block' ? 'Finalize a jogada'
        : checkpoint.phase === 'flightReturn' ? 'Receba a tabela' : 'Encontre o companheiro';
  const actionLabel = checkpoint.phase === 'keeperDistribution' ? 'Repor' : checkpoint.phase === 'keeperRead' ? 'Mergulhar'
    : checkpoint.phase === 'pass' ? 'Passar' : checkpoint.phase === 'header' ? 'Cabecear' : 'Chutar';
  const title = isTrainingProof ? 'Treino em campo' : context.momentId.startsWith('debut:') ? 'Estreia profissional' : 'Lance da partida';
  const homeScore = context.homeGoals + (checkpoint.result?.scoreDelta.home ?? 0);
  const awayScore = context.awayGoals + (checkpoint.result?.scoreDelta.away ?? 0);
  const result = labels[checkpoint.result?.outcome ?? 'short'];
  const aimDescription = aim === 0 ? 'Centro' : (Math.abs(aim).toFixed(1) + (aim < 0 ? ' à esquerda' : ' à direita'));
  return <dialog className="special3d-overlay" ref={dialogRef}
    aria-labelledby="special3d-title" onKeyDown={handleKey}
    onCancel={(event) => {
      event.preventDefault();
      if (checkpointConflict) onClose();
      else if (checkpoint.phase === 'result') void exit();
      else pauseScene();
    }}>
    <section className="special3d-shell" ref={shellRef}>
      <h2 id="special3d-title" className="special3d-sr-only">{title}, {context.avatar.name}</h2>
      {checkpointConflict ? <section className="special3d-result" role="alert">
        <h3>O lance 3D foi pausado.</h3>
        <p>{initial.problem ? 'Não foi possível abrir o lance salvo.' : 'O save mudou em outra aba.'} Recarregue para abrir a carreira salva ou volte para recuperar um backup.</p>
        <button type="button" autoFocus onClick={() => window.location.reload()}>Recarregar carreira</button>
        <button type="button" onClick={() => onClose()}>Voltar à carreira</button>
      </section> : <>
        <header className="special3d-hud">
          {debutPosition && <p className="special3d-athlete"><b>{context.avatar.name}</b> · {debutPosition} · Camisa {context.avatar.number}</p>}
          <div className="special3d-score" aria-label={'Seu time ' + homeScore + ', rival ' + awayScore + ', minuto ' + context.minute}>
            <span>{context.minute}&prime;</span><b><ConfirmedScore home={homeScore} away={awayScore} separator=" × " /></b>
          </div>
          <strong>{finished ? result : instruction}</strong>
          <span className="special3d-attempts"><span>Tentativas </span><b aria-label={checkpoint.attemptsUsed + ' tentativas usadas de ' + attemptsAllowed}>{checkpoint.attemptsUsed}/{attemptsAllowed}</b></span>
          {checkpoint.phase !== 'result' && <button type="button" disabled={leaving || paused} autoFocus={!paused && checkpoint.phase === 'intro'} onClick={pauseScene}>Pausar</button>}
        </header>
        <div className="special3d-stage" ref={canvas} tabIndex={-1} role="region" aria-label="Campo de futebol"
          aria-describedby="special3d-assistive"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={() => { dragging.current = false; cameraDrag.current = null; setGesture(null); }}>
          {gesture && <svg className="special3d-preview" aria-hidden="true">
            <polyline points={gesture.points.map((point) => point.x + ',' + point.y).join(' ')}
              fill="none" stroke="#f6da91" strokeWidth="3" strokeDasharray="8 6" />
          </svg>}
          {unsupported && !paused && <div className="special3d-intro" role="alert">
            <h3>Gráficos 3D indisponíveis</h3>
            <p>Abra o lance em um navegador com WebGL2 para continuar da mesma tentativa.</p>
            <button type="button" disabled={leaving} onClick={exit} aria-label="Sair e manter checkpoint">Voltar com o lance salvo</button>
          </div>}
          {!unsupported && !paused && checkpoint.phase === 'intro' && <div className={debutPosition ? 'special3d-intro special3d-intro--debut' : 'special3d-intro'}>
            <h3>{title}</h3>
            <p>{goalkeeper ? 'Passe ao companheiro e defenda o cruzamento.' : director.template === 'cross-header'
              ? 'Espere a bola chegar e cabeceie para o gol.' : director.template === 'shot-block'
                ? 'Mire na abertura entre o bloqueador e o goleiro.' : 'Passe ao companheiro e finalize quando receber a bola.'}</p>
            {debutPosition && <p id="debut-intro-hint">Entre em campo para pular a apresentação e iniciar o lance.</p>}
            <button type="button" aria-describedby={debutPosition ? "debut-intro-hint" : undefined} disabled={animationStatus !== 'ready'} onClick={enterField}>{animationStatus === 'loading'
              ? 'Carregando o campo…' : animationStatus === 'error' ? 'Campo indisponível' : 'Entrar em campo'}</button>
          </div>}
          {paused && checkpoint.phase !== 'result' && <div className="special3d-intro special3d-pause">
            <h3 tabIndex={-1}>Jogo pausado</h3>
            <p>Retome da mesma tentativa ou volte à carreira.</p>
            {pauseSaving && <p role="status">Salvando a posição do lance.</p>}
            {resumeSeconds > 0 && <p role="status">Retomando em {resumeSeconds}.</p>}
            <button type="button" autoFocus disabled={unsupported || graphicsLost || pauseSaving || animationStatus !== 'ready' || leaving || resumeSeconds > 0} onClick={resumeScene}>Retomar</button>
            <button type="button" className="special3d-secondary" disabled={leaving} onClick={exit} aria-label="Sair e manter checkpoint">{leaving ? 'Salvando…' : 'Sair e salvar'}</button>
            <div className="special3d-preferences">
              {canFullscreen && <button type="button" className="special3d-secondary" onClick={toggleFullscreen}>{fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}</button>}
              {!unsupported && <button type="button" className="special3d-secondary" onClick={() => setQuality((value) => value === 'high' ? 'low' : 'high')}>Qualidade {quality === 'high' ? 'alta' : 'baixa'}</button>}
            </div>
          </div>}
        </div>
        <div className="special3d-feedback">
          <p className="special3d-message" role="status">{message}</p>
          {gesture && <span aria-hidden="true">Força {gesture.forcePct}%</span>}
        </div>
        <p id="special3d-assistive" className="special3d-sr-only">Use as setas para ajustar mira e força, Espaço para jogar e Escape para pausar. Os controles abaixo também funcionam por toque.</p>
        {active && !unsupported && !paused && <div className="special3d-controls" aria-label="Controles do lance">
          <label>Direção <input type="range" min="-4" max="4" step="0.1" value={aim} aria-valuetext={aimDescription} onChange={(event) => setAim(Number(event.target.value))} /></label>
          <label>Força <input type="range" min="0.2" max="1" step="0.05" value={force} aria-valuetext={Math.round(force * 100) + '%'} onChange={(event) => setForce(Number(event.target.value))} /></label>
          <button type="button" disabled={Boolean(checkpoint.advanceMotion)} onClick={() => take({ x: aim, force, curve })}>{actionLabel}</button>
          <details className="special3d-extra">
            <summary>Ajuda e câmera</summary>
            <p>{checkpoint.phase === 'keeperRead' ? 'Arraste do goleiro na direção do cruzamento.' : 'Arraste a partir da bola ou use os controles acima.'}
              {canAdvance && ' Toque até ' + MAX_ADVANCE_DISTANCE + ' m da bola ou pressione M para avançar.'}
              {context.assistedRetry && checkpoint.attemptsUsed > 0 && ' Segunda tentativa assistida.'}</p>
            <div className="special3d-preferences">
              <button type="button" className="special3d-secondary" aria-label="Girar câmera para a esquerda" onClick={() => { cameraYaw.current = Math.max(-1.2, cameraYaw.current - .3); }}>← Câmera</button>
              <button type="button" className="special3d-secondary" aria-label="Girar câmera para a direita" onClick={() => { cameraYaw.current = Math.min(1.2, cameraYaw.current + .3); }}>Câmera →</button>
              {canAdvance && <button type="button" className="special3d-secondary" onClick={moveForward}>Avançar com a bola</button>}
            </div>
          </details>
        </div>}
        {checkpoint.phase === 'replay' && !paused && <div className="special3d-result">
          <button type="button" onClick={() => persist({ ...state.current, phase: 'result', replayUntil: 0 })}>Pular replay</button>
        </div>}
        {checkpoint.phase === 'result' && <div className="special3d-result">
          <h3>{result}</h3>
          <p>Placar {homeScore} × {awayScore}. {checkpoint.actions.map((action) => labels[action]).join(' · ')}.</p>
          <button type="button" disabled={leaving} onClick={exit}>{leaving ? 'Salvando…' : isTrainingProof ? 'Voltar ao treino' : 'Voltar à carreira'}</button>
          {isTrainingProof && <button type="button" className="special3d-secondary" disabled={leaving}
            onClick={() => { persist(newCheckpoint(context)); setAim(0); setForce(.9); resumeScene(); }}>Reiniciar prova</button>}
        </div>}
      </>}
    </section>
  </dialog>;
}
