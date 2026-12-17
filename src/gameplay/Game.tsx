import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, useAnimations, useGLTF } from '@react-three/drei';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import manifest from '../../data/assets.json';

type Phase = 'explore' | 'arrival' | 'resolved';
type Asset = { id: string; file: string };
const resources = (manifest.assets as Asset[]);
function assetUrl(id: string) {
 const asset = resources.find(a => a.id === id);
 if (!asset) throw new Error('Recurso no encontrado: ' + id);
 return import.meta.env.BASE_URL + asset.file.replace(/^\/+/, '').replace(/^public\//, '');
}
function Model({ id, position = [0, 0, 0], rotation = 0, animate = false, onClick }: {
 id: string; position?: [number, number, number]; rotation?: number; animate?: boolean; onClick?: () => void;
}) {
 const { scene, animations } = useGLTF(assetUrl(id));
 const model = useMemo(() => cloneSkeleton(scene), [scene]);
 const { actions } = useAnimations(animations, model);
 useEffect(() => {
  if (!animate) return;
  const idle = actions.Idle;
  idle?.reset().play();
  return () => { idle?.stop(); };
 }, [actions, animate]);
 return <group position={position} rotation={[0, rotation, 0]} onClick={onClick ? e => { e.stopPropagation(); onClick(); } : undefined}>
  <primitive object={model}/>
 </group>;
}

const movementKeys = new Set<string>();
type Person = { id: string; name: string; position: [number,number,number]; rotation: number };
const playerPosition = new THREE.Vector3(-3.2,0,1.8);
const interactionRadius = 1.65;
function collides(x:number,z:number, people:Person[]) {
 // Desk cluster footprint plus a small player-radius margin.
 if (Math.abs(x) < 2.83 && Math.abs(z) < 1.43) return true;
 return people.some(person => Math.hypot(x-person.position[0],z-person.position[2]) < .43);
}
const movementKeyNames = new Set(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright']);
function Player({ paused, people }: { paused: boolean; people: Person[] }) {
 const { scene, animations } = useGLTF(assetUrl('char.sabri.001'));
 const model = useMemo(() => cloneSkeleton(scene), [scene]);
 const { actions } = useAnimations(animations, model);
 const ref = useRef<THREE.Group>(null);
 const walking = useRef(false);
 useEffect(() => { playerPosition.set(-3.2, 0, 1.8); }, []);
 useEffect(() => { if (paused) movementKeys.clear(); }, [paused]);
 useEffect(() => {
  const down = (event: KeyboardEvent) => {
   if (paused || event.altKey || event.ctrlKey || event.metaKey) return;
   if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
   const key = event.key.toLowerCase();
   if (movementKeyNames.has(key)) { event.preventDefault(); movementKeys.add(key); }
  };
  const up = (event: KeyboardEvent) => { movementKeys.delete(event.key.toLowerCase()); };
  const blur = () => movementKeys.clear();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); movementKeys.clear(); };
 }, [paused]);
 useEffect(() => { actions.Idle?.reset().fadeIn(.2).play(); return () => { actions.Idle?.stop(); actions.Walk?.stop(); }; }, [actions]);
 useFrame((_, delta) => {
  const group = ref.current;
  if (!group) return;
  const forward = Number(movementKeys.has('w') || movementKeys.has('arrowup')) - Number(movementKeys.has('s') || movementKeys.has('arrowdown'));
  const right = Number(movementKeys.has('d') || movementKeys.has('arrowright')) - Number(movementKeys.has('a') || movementKeys.has('arrowleft'));
  const active = !paused && (forward !== 0 || right !== 0);
  if (active !== walking.current) {
   const from = actions[walking.current ? 'Walk' : 'Idle'];
   const to = actions[active ? 'Walk' : 'Idle'];
   from?.fadeOut(.16);
   to?.reset().fadeIn(.16).play();
   walking.current = active;
  }
  if (!active) return;
  const length = Math.hypot(forward, right);
  const dx = (right - forward) / Math.SQRT2 / length;
  const dz = (-right - forward) / Math.SQRT2 / length;
  const speed = Math.min(delta, .05) * 2.2;
  const x = THREE.MathUtils.clamp(group.position.x + dx * speed, -7.75, 7.75);
  const z = THREE.MathUtils.clamp(group.position.z + dz * speed, -6.75, 6.75);
  // Resolve axes separately to allow sliding alongside obstacles.
  if (!collides(x,group.position.z,people)) group.position.x=x;
  if (!collides(group.position.x,z,people)) group.position.z=z;
  playerPosition.copy(group.position);
  const angle = Math.atan2(dx, dz);
  const diff = Math.atan2(Math.sin(angle - group.rotation.y), Math.cos(angle - group.rotation.y));
  group.rotation.y += diff * Math.min(1, delta * 12);
 });
 return <group ref={ref} position={[-3.2,0,1.8]}><primitive object={model}/></group>;
}
function ExtendedFloor() {
 const { scene } = useGLTF(assetUrl('env.floor.001'));
 const model = useMemo(() => {
  const copy = scene.clone(true);
  copy.traverse(object => {
   if (!(object instanceof THREE.Mesh)) return;
   const materials = Array.isArray(object.material) ? object.material : [object.material];
   const updated = materials.map(material => {
    const next = material.clone();
    if (next instanceof THREE.MeshStandardMaterial && next.map) {
     next.map = next.map.clone();
     next.map.wrapS = THREE.RepeatWrapping;
     next.map.wrapT = THREE.RepeatWrapping;
     next.map.repeat.multiplyScalar(12);
     next.map.needsUpdate = true;
    }
    return next;
   });
   object.material = Array.isArray(object.material) ? updated : updated[0];
  });
  return copy;
 }, [scene]);
 return <group scale={[12,1,12]}><primitive object={model}/></group>;
}

const options = [
 { text: 'Escucharlo y ofrecer una solución', reaction: 'El visitante se tranquiliza. ¡Encuentro resuelto!', points: 2 },
 { text: 'Pedirle que espere un momento', reaction: 'El visitante acepta esperar. Encuentro resuelto.', points: 1 },
 { text: 'Decirle que vuelva mañana', reaction: 'El visitante se retira molesto. Encuentro resuelto.', points: 0 }
];
// Expanded playable limits: four additional metres in every direction.
const colleagues: Person[] = [
 { id: 'char.ricardo_uruguayo.001', name: 'Ricardo Uruguayo', position: [-1.75, 0, -1.75], rotation: 0 },
 { id: 'char.david.001', name: 'David', position: [-0.5, 0, 1.85], rotation: Math.PI },
 { id: 'char.nicolas.001', name: 'Nicolás', position: [0.8, 0, -1.75], rotation: 0 },
 { id: 'char.padre_conrado.001', name: 'Padre Conrado', position: [2.05, 0, 1.85], rotation: Math.PI },
 { id: 'char.kelly.001', name: 'Kelly', position: [3.25, 0, -1.55], rotation: -0.7 }
];
const visitor: Person = { id: 'char.gaston.001', name: 'Gastón', position:[3.1,0,2.15], rotation:-1.4 };
const withVisitor = [...colleagues, visitor];
const lines: Record<string,string> = {
 'char.ricardo_uruguayo.001': 'Dejé los planos sobre la mesa. Si escuchás el timbre, hay alguien en la entrada.',
 'char.david.001': '¿Dejaste la luz del pasillo prendida? Desde acá juraría que vi pasar a alguien.',
 'char.nicolas.001': 'La compu volvió a quedar encendida. No toques nada: quiero ver si aparece el mismo mensaje.',
 'char.padre_conrado.001': 'Con esta luz, hasta el escritorio parece otro lugar. Andá despacio.',
 'char.kelly.001': 'Si llega Gastón, preguntale qué pasó. Se fue sin terminar de contarme.',
};
function nearest(people: Person[]) {
 let result: Person | null = null;
 let distance = interactionRadius;
 for (const person of people) {
  const next = Math.hypot(playerPosition.x - person.position[0], playerPosition.z - person.position[2]);
  if (next < distance) { distance = next; result = person; }
 }
 return result;
}
function Office({ people, nearby, paused }: { people: Person[]; nearby: Person | null; paused: boolean }) {
 return <group>
  <ExtendedFloor/>
  <Player people={people} paused={paused}/>
  <Model id="env.desk_cluster.001"/>
  {people.map(person => <Model key={person.id} id={person.id} position={person.position} rotation={person.rotation} animate/>)}
  {!paused && nearby && <Html position={[nearby.position[0], 2.05, nearby.position[2]]} center>
   <span className="speaker-tag" aria-hidden="true"><kbd>E</kbd> {nearby.name}</span>
  </Html>}
 </group>;
}
export default function Game() {
 const [phase,setPhase] = useState<Phase>('explore');
 const [nearby,setNearby] = useState<Person|null>(null);
 const [speaker,setSpeaker] = useState<Person|null>(null);
 const [met,setMet] = useState<string[]>([]);
 const [score,setScore] = useState(0);
 const [round,setRound] = useState(1);
 const [reaction,setReaction] = useState('');
 const people = phase==='explore' ? colleagues : withVisitor;
 const objective = phase==='arrival' ? 'Acercate a Gastón y hablale.'
  : phase==='resolved' ? 'Visita resuelta.'
  : met.length ? 'Atendé el timbre cuando estés listo.' : 'Acercate a alguien de la oficina y hablale.';
 useEffect(() => {
  const update = () => setNearby(nearest(people));
  update();
  const timer = window.setInterval(update, 80);
  return () => window.clearInterval(timer);
 },[people]);
 function talk() {
  const target = nearest(people);
  if (!target || speaker || phase==='resolved') return;
  setSpeaker(target);
  if (target.id!==visitor.id) setMet(prev=>prev.includes(target.id) ? prev : [...prev,target.id]);
 }
 useEffect(() => {
  const interact=(event:KeyboardEvent)=>{
   if(event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
   if(event.key==='Escape' && speaker?.id!==visitor.id) { setSpeaker(null); return; }
   if(event.key.toLowerCase()!=='e') return;
   if(event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))) return;
   event.preventDefault();
   if (speaker && speaker.id!==visitor.id) setSpeaker(null);
   else if (!speaker) talk();
  };
  window.addEventListener('keydown',interact);
  return ()=>window.removeEventListener('keydown',interact);
 },[people,phase,speaker]);
 function choose(index: number) {
  const result = options[index];
  setScore(s=>s+result.points); setReaction(result.reaction); setSpeaker(null); setPhase('resolved');
 }
 function next() {
  setRound(r=>r+1); setMet([]); setPhase('explore'); setReaction('');
 }
 return <div className="game">
  <div className="gamecanvas">
   <Canvas orthographic camera={{position:[8, 8, 10], zoom:65, near:0.1, far:100}} fallback={<p className="game-fallback">Para jugar, abrí SABRI en un navegador con WebGL habilitado.</p>}>
    <color attach="background" args={['#10131a']}/>
    <ambientLight intensity={1.7}/><directionalLight position={[3,8,4]} intensity={2.2}/>
    <Suspense fallback={<Html center><span className="hint">Cargando oficina y personajes…</span></Html>}>
     <Office people={people} nearby={nearby} paused={!!speaker || phase==='resolved'}/>
    </Suspense>
    <OrbitControls makeDefault target={[0,.5,0]} enableRotate={false} enablePan={false} enableZoom zoomToCursor minZoom={35} maxZoom={170} enableDamping={false}/>
   </Canvas>
   <div className="gamevignette" aria-hidden="true"/>
  </div>
  <section className="gamehud briefing" aria-label="Objetivo actual">
   <div className="game-kicker">OFICINA / TURNO {String(round).padStart(2,'0')}</div>
   <h2 aria-live="polite">{objective}</h2>
   <div className="game-stats">{met.length}/{colleagues.length} colegas · {score} puntos</div>
   {!speaker && phase==='explore' && met.length>0 && <button onClick={()=>setPhase('arrival')}>Atender el timbre</button>}
  </section>
  {!speaker && phase!=='resolved' && nearby && <button className="talk-button" onClick={talk}><kbd>E</kbd> Hablar con {nearby.name}</button>}
  {(speaker || phase==='resolved') && <section className="gamehud conversation" aria-label="Conversación" aria-live="polite">
   <div className="game-kicker">{speaker?.name ?? 'VISITA'}</div>
   <p>{phase==='resolved' ? reaction : speaker?.id===visitor.id
    ? 'Sabri, hay un visitante esperando y nadie encuentra sus planos. ¿Qué hacemos?'
    : lines[speaker?.id ?? '']}</p>
   {speaker?.id===visitor.id ? <div className="choices">{options.map((o,i)=><button key={o.text} onClick={()=>choose(i)}>{o.text}</button>)}</div>
    : phase==='resolved' ? <button onClick={next}>Siguiente turno</button>
    : <button onClick={()=>setSpeaker(null)}>Cerrar <kbd>E / Esc</kbd></button>}
  </section>}
  <div className="gamecontrols"><kbd>WASD</kbd> Mover · <kbd>E</kbd> Hablar · Rueda: zoom</div>
 </div>;
}
