'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { avatarPalette, defaultAvatarIdentity, parseAvatarIdentity } from '@/game/avatar';
import { beginGesture, newCheckpoint, parseCheckpoint, sceneModifiers, seedValue, stepSpecial, type FrozenMoment, type Gesture, type MatchMomentResult, type SpecialCheckpoint } from '@/game/special3d';
import './special3d-scene.css';

type Rig = { root: THREE.Group; leftLeg: THREE.Bone; rightLeg: THREE.Bone; leftArm: THREE.Bone; rightArm: THREE.Bone; torso: THREE.Bone };
const labels: Record<string, string> = { received: 'Passe recebido', intercepted: 'Passe interceptado', goal: 'GOL!', saved: 'Boa defesa', blocked: 'Chute bloqueado', post: 'Na trave', wide: 'Para fora', short: 'Força insuficiente', keeperCatch: 'Cruzamento encaixado!', keeperMiss: 'Não conseguiu encaixar' };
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
  shape(torso, new THREE.CapsuleGeometry(.25, .45, 5, 10), shirt, 0, .18, 0);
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
  for (const arm of [leftArm, rightArm]) { shape(arm, new THREE.CapsuleGeometry(.085, .27, 4, 8), shirt, 0, -.2, 0); shape(arm, new THREE.CapsuleGeometry(.065, .15, 4, 8), goalkeeper ? glove : skin, 0, -.48, 0); if (goalkeeper) shape(arm, new THREE.BoxGeometry(.16, .13, .12), glove, 0, -.57, .03); if (appearance.accessory === 'munhequeira') shape(arm, new THREE.CylinderGeometry(.071, .071, .045, 10), new THREE.MeshStandardMaterial({ color: '#dcc47b', roughness: .7 }), 0, -.41, 0); }
  const leftLeg = bone(hips, -.13, -.18), rightLeg = bone(hips, .13, -.18);
  for (const leg of [leftLeg, rightLeg]) { shape(leg, new THREE.CapsuleGeometry(.095, .32, 4, 8), shorts, 0, -.24, 0); shape(leg, new THREE.CapsuleGeometry(.075, .27, 4, 8), socks, 0, -.64, 0); shape(leg, new THREE.BoxGeometry(.16, .11, .32), shorts, 0, -.87, -.09); }
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d'); if (ctx) { ctx.fillStyle = '#ffffff'; ctx.font = 'bold 92px Arial'; ctx.textAlign = 'center'; ctx.fillText(String(spec.number), 64, 94); }
  const number = new THREE.Mesh(new THREE.PlaneGeometry(.22, .22), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false })); number.position.set(0, .21, .26); torso.add(number);
  const backNumber = number.clone(); backNumber.rotation.y = Math.PI; backNumber.position.z = -.26; torso.add(backNumber);
  return { root, torso, leftLeg, rightLeg, leftArm, rightArm };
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
export default function Special3DScene({ context, onClose }: { context: FrozenMoment; onClose: (result?: MatchMomentResult) => void }) {
  const goalkeeper = context.role === 'keeper';
  const initial = useCallback(() => { try { const raw = localStorage.getItem(CHECKPOINT_PREFIX + context.momentId); return raw ? parseCheckpoint(raw, context) : newCheckpoint(context); } catch { return newCheckpoint(context); } }, [context]);
  const [checkpoint, setCheckpoint] = useState<SpecialCheckpoint>(initial);
  const state = useRef(checkpoint); const canvas = useRef<HTMLDivElement>(null); const rendererRef = useRef<THREE.WebGLRenderer | null>(null); const ballRef = useRef<THREE.Mesh | null>(null); const rigs = useRef<Rig[]>([]);
  const ballScreen = useRef<{ x: number; y: number } | null>(null); const cameraRef = useRef<THREE.PerspectiveCamera | null>(null); const dragging = useRef(false);
  const [paused, setPaused] = useState(() => checkpoint.phase !== 'intro' && checkpoint.phase !== 'result'); const pausedRef = useRef(paused); const [quality, setQuality] = useState<'high' | 'low'>('high'); const [unsupported, setUnsupported] = useState(false);
  const [fps, setFps] = useState(0); const [aim, setAim] = useState(0); const [force, setForce] = useState(.9); const curve = 0; const [gesture, setGesture] = useState<{ x: number; y: number; forcePct: number; points: Array<{ x: number; y: number }> } | null>(null);
  const [message, setMessage] = useState('A câmera apresenta seu atleta. O tutorial pausa antes do primeiro gesto.');
  const persist = useCallback((next: SpecialCheckpoint) => { state.current = next; setCheckpoint(next); try { localStorage.setItem(CHECKPOINT_PREFIX + context.momentId, JSON.stringify(next)); } catch { pausedRef.current = true; setPaused(true); setMessage('Não foi possível salvar a jogada. Libere espaço antes de continuar.'); } }, [context.momentId]);
  useEffect(() => { const pause = () => { pausedRef.current = true; setPaused(true); dragging.current = false; setGesture(null); try { localStorage.setItem(CHECKPOINT_PREFIX + context.momentId, JSON.stringify(state.current)); } catch { setMessage('Não foi possível salvar a jogada. Libere espaço antes de continuar.'); } }; const hidden = () => { if (document.hidden) pause(); }; document.addEventListener('visibilitychange', hidden); window.addEventListener('blur', pause); window.addEventListener('orientationchange', pause); return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', pause); window.removeEventListener('orientationchange', pause); }; }, [context.momentId]);
  useEffect(() => {
    if (!canvas.current) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: quality === 'high', powerPreference: quality === 'low' ? 'low-power' : 'high-performance' }); } catch { queueMicrotask(() => setUnsupported(true)); return; }
    rendererRef.current = renderer; renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'low' ? 1 : 1.6)); renderer.shadowMap.enabled = quality === 'high'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    canvas.current.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#132631'); scene.fog = new THREE.Fog('#132631', 75, 130);
    const camera = new THREE.PerspectiveCamera(47, 1, .1, 180); camera.position.set(0, goalkeeper ? 8 : 12, goalkeeper ? -54 : 28); camera.lookAt(0, 1, goalkeeper ? -30 : -12); cameraRef.current = camera;
    scene.add(new THREE.HemisphereLight('#b5d2ee', '#284532', 2.1)); const sunlight = new THREE.DirectionalLight('#fff1cf', 2.6); sunlight.position.set(-11, 25, 8); sunlight.castShadow = quality === 'high'; sunlight.shadow.mapSize.set(1024, 1024); sunlight.shadow.camera.left = -35; sunlight.shadow.camera.right = 35; sunlight.shadow.camera.top = 45; sunlight.shadow.camera.bottom = -55; scene.add(sunlight);
    field(scene, quality);
    const athlete = rig(context.avatar, false, goalkeeper); athlete.root.position.set(0, 0, goalkeeper ? -46.7 : 8.7); scene.add(athlete.root);
    const receiver = rig({ ...context.avatar, number: 10 }); receiver.root.position.set(0, 0, goalkeeper ? -19 : -12); scene.add(receiver.root);
    const defender = rig(context.avatar, true); defender.root.position.set(goalkeeper ? 2 + seedValue(context.seed, 42) * 1.2 : 1.1 + seedValue(context.seed, 2) * 2.2, 0, goalkeeper ? -29 : -4); scene.add(defender.root);
    const blocker = rig(context.avatar, true); blocker.root.position.set(-1.4 + (seedValue(context.seed, 3) - .5) * 2, 0, -27); blocker.root.visible = !goalkeeper; scene.add(blocker.root);
    const keeper = rig({ ...context.avatar, shirt: '#e2ad45', shorts: '#282f3b', number: 1 }, false, true); keeper.root.position.set(0, 0, -46.7); keeper.root.visible = !goalkeeper; scene.add(keeper.root);
    rigs.current = [athlete, receiver, defender, blocker, keeper];
    const ball = new THREE.Mesh(new THREE.SphereGeometry(.11, 20, 14), new THREE.MeshStandardMaterial({ color: '#f8f6ed', roughness: .75 })); ball.castShadow = true; scene.add(ball); ballRef.current = ball;
    const resize = () => { if (!canvas.current) return; const width = canvas.current.clientWidth, height = canvas.current.clientHeight; if (!width || !height) return; camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); };
    const observer = new ResizeObserver(resize); observer.observe(canvas.current); resize();
    const contextLost = (event: Event) => { event.preventDefault(); pausedRef.current = true; setPaused(true); saveFrame(state.current); setMessage('Gráficos pausados. Recarregue a página para restaurar a cena sem perder a tentativa.'); };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    let raf = 0, last = performance.now(), accumulator = 0, frames = 0, lastFps = last, lastSave = last, prior = state.current;
    const saveFrame = (next: SpecialCheckpoint) => { try { localStorage.setItem(CHECKPOINT_PREFIX + context.momentId, JSON.stringify(next)); } catch { pausedRef.current = true; setPaused(true); setMessage('Não foi possível salvar a jogada. Libere espaço antes de continuar.'); } };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const delta = Math.min((now - last) / 1000, .1); last = now;
      if (!pausedRef.current) {
        accumulator += delta;
        while (accumulator >= 1 / 120) { const previous = state.current; const next = stepSpecial(previous, 1 / 120); prior = previous; state.current = next; accumulator -= 1 / 120;
          if (next.phase !== previous.phase || next.actions.length !== previous.actions.length) { setCheckpoint(next); setMessage(next.phase === 'keeperRead' ? 'Reposição recebida. Observe o cruzamento e escolha seu mergulho.' : next.actions.length > previous.actions.length ? labels[next.actions.at(-1)!] : next.phase === 'shot' ? 'Passe recebido. Arraste da bola para finalizar.' : next.phase === 'result' ? labels[next.result?.outcome ?? 'short'] : ''); saveFrame(next); }
        }
        if (now - lastSave > 400) { lastSave = now; if (state.current.phase.startsWith('flight') || state.current.phase === 'keeperRead') saveFrame(state.current); }
      }
      const current = state.current; const alpha = Math.min(1, accumulator * 120); ball.position.set(THREE.MathUtils.lerp(prior.ball.x, current.ball.x, alpha), THREE.MathUtils.lerp(prior.ball.y, current.ball.y, alpha), THREE.MathUtils.lerp(prior.ball.z, current.ball.z, alpha));
      if (goalkeeper) athlete.root.position.x = THREE.MathUtils.lerp(prior.keeperX, current.keeperX, alpha);
      else keeper.root.position.x = THREE.MathUtils.lerp(prior.keeperX, current.keeperX, alpha);
      defender.root.position.x = goalkeeper ? 2 + seedValue(context.seed, 42) * 1.2 : 1.1 + seedValue(context.seed, 2) * 2.2 + Math.sin(current.elapsed * 2) * .25;
      blocker.root.position.x = -1.4 + (seedValue(context.seed, 3) - .5) * 2 + Math.sin(current.elapsed * 1.5) * .25;
      const movement = current.phase.startsWith('flight') ? Math.sin(now * .012) * .26 : Math.sin(now * .002) * .02;
      athlete.leftLeg.rotation.x = movement; athlete.rightLeg.rotation.x = -movement; athlete.leftArm.rotation.x = -movement * .7; athlete.rightArm.rotation.x = movement * .7; athlete.torso.rotation.y = current.phase === 'shot' ? .08 : 0;
      athlete.root.rotation.z = goalkeeper && current.phase === 'flightSave' ? -Math.sign(current.keeperTarget) * .24 : 0;
      if (goalkeeper && (current.phase === 'keeperRead' || current.phase === 'flightSave')) { athlete.leftArm.rotation.z = -.65; athlete.rightArm.rotation.z = .65; } else { athlete.leftArm.rotation.z = 0; athlete.rightArm.rotation.z = 0; }
      receiver.leftLeg.rotation.x = movement * .7; receiver.rightLeg.rotation.x = -movement * .7; keeper.leftArm.rotation.z = -.6; keeper.rightArm.rotation.z = .6;
      const attacking = ['shot', 'flightShot', 'replay', 'result'].includes(current.phase);
      const target = goalkeeper ? new THREE.Vector3(0, 1.2, current.phase === 'keeperDistribution' || current.phase === 'flightDistribution' ? -20 : -37)
        : attacking ? new THREE.Vector3(0, 1.2, Math.max(-45, current.ball.z - 10)) : new THREE.Vector3(0, 1, -10);
      if (!dragging.current) { if (goalkeeper) camera.position.lerp(new THREE.Vector3(0, current.phase === 'keeperRead' || current.phase === 'flightSave' ? 6 : 8, -54), .035);
        else if (current.phase === 'intro') camera.position.lerp(new THREE.Vector3(3, 7, 16), .018);
        else if (attacking) camera.position.lerp(new THREE.Vector3(0, 6, Math.max(-32, current.ball.z + 17)), .055);
        else camera.position.lerp(new THREE.Vector3(0, 7, 16), .03);
        camera.lookAt(target); }
      const projected = (goalkeeper && current.phase === 'keeperRead' ? athlete.root.position.clone().add(new THREE.Vector3(0, 1, 0)) : ball.position.clone()).project(camera);
      const bounds = renderer.domElement.getBoundingClientRect();
      ballScreen.current = { x: (projected.x + 1) * bounds.width / 2, y: (1 - projected.y) * bounds.height / 2 };
      if (!renderer.getContext().isContextLost()) renderer.render(scene, camera);
      frames++; if (now - lastFps >= 1000) { setFps(Math.round(frames * 1000 / (now - lastFps))); frames = 0; lastFps = now; }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); observer.disconnect(); renderer.domElement.removeEventListener('webglcontextlost', contextLost); renderer.dispose(); renderer.domElement.remove(); scene.traverse((object) => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; for (const material of materials) { if (material instanceof THREE.MeshBasicMaterial && material.map) material.map.dispose(); material.dispose(); } } }); rendererRef.current = null; cameraRef.current = null; };
  }, [context, goalkeeper, quality]);
  const take = useCallback((input: Gesture) => { if (pausedRef.current) return; const next = beginGesture(state.current, input); if (next !== state.current) { persist(next); setMessage(next.phase === 'flightSave' ? 'Mergulho iniciado. Acompanhe o cruzamento.' : 'A bola está em jogo.'); } }, [persist]);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => { if (pausedRef.current || !['pass', 'shot', 'keeperDistribution', 'keeperRead'].includes(state.current.phase)) return; const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; const origin = ballScreen.current; if (!origin || Math.hypot(x - origin.x, y - origin.y) > Math.max(44, rect.width * .075)) { setMessage(state.current.phase === 'keeperRead' ? 'Comece o mergulho sobre seu goleiro.' : 'Comece o gesto sobre a bola.'); return; } dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); setGesture({ x, y, forcePct: 0, points: [{ x, y }] }); };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => { if (!gesture) return; const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; setGesture({ ...gesture, forcePct: Math.min(100, Math.round(Math.hypot(x - gesture.x, y - gesture.y) / (rect.height * .45) * 100)), points: [...gesture.points.slice(-12), { x, y }] }); };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => { if (!gesture) return; const rect = event.currentTarget.getBoundingClientRect(); const endX = event.clientX - rect.left, endY = event.clientY - rect.top; const dx = endX - gesture.x, dy = endY - gesture.y; const middle = gesture.points[Math.floor(gesture.points.length / 2)] ?? { x: gesture.x, y: gesture.y }; const bend = middle.x - (gesture.x + endX) / 2; dragging.current = false; setGesture(null); if (Math.hypot(dx, dy) < 25 || !cameraRef.current) return; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(endX / rect.width * 2 - 1, 1 - endY / rect.height * 2), cameraRef.current); const phase = state.current.phase; const planeZ = phase === 'pass' ? -12 : phase === 'keeperDistribution' ? -19 : phase === 'keeperRead' ? -46.7 : -48; const target = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ), new THREE.Vector3()); if (!target) return; take({ x: Math.max(-5, Math.min(5, goalkeeper ? -target.x : target.x)), force: Math.min(1, Math.hypot(dx, dy) / (rect.height * .45)), curve: Math.max(-1, Math.min(1, bend / rect.width * 7)) }); };
  const start = () => { pausedRef.current = false; setPaused(false); persist({ ...state.current, phase: goalkeeper ? 'keeperDistribution' : 'pass' }); setMessage(goalkeeper ? 'Comece na bola e distribua ao companheiro. Depois observe o cruzamento e encaixe.' : 'Comece na bola e arraste até o companheiro. Depois finalize.'); };
  const exit = () => onClose(state.current.phase === 'result' ? state.current.result : undefined);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { pausedRef.current = true; setPaused(true); } if (event.key === 'ArrowLeft') setAim((value) => Math.max(-4, value - .4)); if (event.key === 'ArrowRight') setAim((value) => Math.min(4, value + .4)); if (event.key === 'ArrowUp') setForce((value) => Math.min(1, value + .05)); if (event.key === 'ArrowDown') setForce((value) => Math.max(.2, value - .05)); if (event.key === ' ' && !pausedRef.current && ['pass', 'shot', 'keeperDistribution', 'keeperRead'].includes(state.current.phase)) { event.preventDefault(); take({ x: aim, force, curve }); } }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [aim, force, curve, take]);
  const active = ['pass', 'shot', 'keeperDistribution', 'keeperRead'].includes(checkpoint.phase); const modifiers = sceneModifiers(context);
  const attemptsAllowed = context.maxAttempts ?? 2;
  const isTrainingProof = context.momentId.startsWith('proof:');
  const instruction = goalkeeper
    ? checkpoint.phase === 'keeperRead' || checkpoint.phase === 'flightSave' ? 'Encaixe o cruzamento' : 'Distribua a bola'
    : ['shot', 'flightShot'].includes(checkpoint.phase) ? 'Finalize a jogada' : 'Encontre o companheiro';
  const actionLabel = checkpoint.phase === 'keeperDistribution' ? 'REPOR' : checkpoint.phase === 'keeperRead' ? 'MERGULHAR' : checkpoint.phase === 'pass' ? 'PASSAR' : 'CHUTAR';
  const phaseLabel = checkpoint.phase === 'result' ? labels[checkpoint.result?.outcome ?? 'short'] : checkpoint.phase === 'keeperDistribution' ? 'REPOSIÇÃO' : checkpoint.phase === 'keeperRead' ? 'ENCAIXE' : checkpoint.phase === 'shot' ? 'CHUTE' : checkpoint.phase === 'pass' ? 'PASSE' : 'MOMENTO ESPECIAL';
  return <div className="special3d-overlay" role="dialog" aria-modal="true" aria-label="Prova técnica de momento especial 3D"><section className="special3d-shell">
    <header><div><small>O REI · PROVA TÉCNICA 3D</small><h2>{context.avatar.name} · camisa {context.avatar.number}</h2><p>{context.minute}&apos; · Seu time {context.homeGoals} × {context.awayGoals} Rival · {['result', 'replay'].includes(checkpoint.phase) ? 'Lance encerrado' : instruction}</p></div><button onClick={exit} aria-label="Sair e manter checkpoint">Sair e salvar ×</button></header>
    <div className="special3d-stage" ref={canvas} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { dragging.current = false; setGesture(null); pausedRef.current = true; setPaused(true); }}>
      {gesture && <svg className="special3d-preview" aria-hidden="true"><polyline points={gesture.points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#e1b85f" strokeWidth="3" strokeDasharray="8 6" /><text x="12" y="28" fill="#fff" fontSize="18" fontWeight="700">Força {gesture.forcePct}%</text></svg>}
      {unsupported && <div className="special3d-fallback" role="alert">Este aparelho não oferece WebGL2. A jogada está preservada; use um navegador com aceleração gráfica para continuar.</div>}
      {!unsupported && checkpoint.phase === 'intro' && <div className="special3d-intro"><b>O lance é seu.</b><p>{goalkeeper ? `Reponha a bola ao companheiro. Depois acompanhe o cruzamento e mergulhe para encaixar. Você tem ${attemptsAllowed} ${attemptsAllowed === 1 ? 'tentativa' : 'tentativas'}.` : `Observe o posicionamento. Passe e depois chute. Você tem ${attemptsAllowed} ${attemptsAllowed === 1 ? 'tentativa' : 'tentativas'}; nenhum resultado é decidido fora do campo.`}</p><button onClick={start}>ENTRAR EM CAMPO</button></div>}
      {!unsupported && paused && <div className="special3d-intro"><b>Jogo pausado</b><p>Sua tentativa está salva.</p><button onClick={() => { pausedRef.current = false; setPaused(false); }}>RETOMAR</button></div>}
    </div>
    <div className="special3d-hud"><strong>{phaseLabel}</strong><span>Tentativas {checkpoint.attemptsUsed}/{attemptsAllowed}</span><span>{fps} FPS</span><button onClick={() => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current); }}>{paused ? 'Retomar' : 'Pausar'}</button><button onClick={() => setQuality((value) => value === 'high' ? 'low' : 'high')}>Qualidade {quality === 'high' ? 'alta' : 'baixa'}</button></div>
    <p className="special3d-message" role="status">{message}</p>
    {active && !unsupported && <div className="special3d-controls"><label>Direção <input type="range" min="-4" max="4" step="0.1" value={aim} onChange={(event) => setAim(Number(event.target.value))} /></label><label>Força {Math.round(force * 100)}% <input type="range" min="0.2" max="1" step="0.05" value={force} onChange={(event) => setForce(Number(event.target.value))} /></label><button disabled={paused} onClick={() => take({ x: aim, force, curve })}>{actionLabel}</button><p>{checkpoint.phase === 'keeperRead' ? 'Arraste a partir do goleiro na direção do cruzamento, ou ajuste a direção e a força do mergulho e confirme.' : 'Arraste a partir da bola, ou ajuste direção e força e confirme.'} Teclado: ← →, ↑ ↓, Espaço. Raio {modifiers.targetRadius.toFixed(2)} m.{context.assistedRetry && checkpoint.attemptsUsed > 0 ? ' Segunda tentativa assistida.' : ''}</p></div>}
    {checkpoint.phase === 'replay' && <div className="special3d-result"><b>{labels[checkpoint.result?.outcome ?? 'short']}</b><button onClick={() => persist({ ...state.current, phase: 'result', replayUntil: 0 })}>PULAR REPLAY</button></div>}
    {checkpoint.phase === 'result' && <div className="special3d-result"><b>{labels[checkpoint.result?.outcome ?? 'short']}</b><p>Placar: {context.homeGoals + (checkpoint.result?.scoreDelta.home ?? 0)} × {context.awayGoals}. Ações: {checkpoint.actions.map((action) => labels[action]).join(' · ')}.</p><button onClick={exit}>{isTrainingProof ? 'VOLTAR AO TREINO' : 'VOLTAR À CARREIRA'}</button>{isTrainingProof && <button onClick={() => { const next = newCheckpoint(context); persist(next); setAim(0); setForce(.9); pausedRef.current = false; setPaused(false); }}>REINICIAR PROVA</button>}</div>}
  </section></div>;
}
