import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, useAnimations, useGLTF } from '@react-three/drei';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import manifest from '../../data/assets.json';
import { isInOfficeLight, shadeOffice } from './officeShadow';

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
 const model = useMemo(() => shadeOffice(cloneSkeleton(scene)), [scene]);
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
 const model = useMemo(() => shadeOffice(cloneSkeleton(scene)), [scene]);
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
 const model = useMemo(() => shadeOffice(scene.clone(true), material => {
  if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) return;
  material.map = material.map.clone();
  material.map.wrapS = THREE.RepeatWrapping;
  material.map.wrapT = THREE.RepeatWrapping;
  material.map.repeat.multiplyScalar(12);
  material.map.needsUpdate = true;
 }), [scene]);
 return <group scale={[12,1,12]}><primitive object={model}/></group>;
}

const firstVisit = [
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
// The marker sits above a monitor in the existing desk cluster; the real desk still handles collision.
const deskPc: Person = { id:'office.pc', name:'PC del escritorio', position:[0.65, 0, 0.65], rotation:0 };
const PC_NOTE = 'Nota de Ricardo: los planos SELLADOS van al archivador A-02. B-07 es para borradores.';
const secondVisit = [
 {text:'Archivador A-02', points:2},
 {text:'Archivador B-07', points:0},
 {text:'Bandeja de entrada', points:1},
];
function turnTwoReaction(index: number, foundNote: boolean) {
 if (index === 0) return foundNote ? 'La nota era correcta: los planos quedan archivados en A-02.' : 'Acertaste: A-02 es el archivador de los planos sellados.';
 if (index === 1) return foundNote ? 'La nota decía A-02. Gastón encuentra los planos mezclados con borradores.' : 'Gastón encuentra los planos entre los borradores. Había una nota en la PC.';
 return 'Gastón deja los planos a mano, pero siguen sin archivar.';
}
function interactionLabel(target: Person) {
 return target.id === deskPc.id ? 'Revisar PC del escritorio' : 'Hablar con ' + target.name;
}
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
  if (!isInOfficeLight(person.position[0], person.position[2])) continue;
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
  {!paused && nearby && <Html position={[nearby.position[0], nearby.id === deskPc.id ? 1.45 : 2.05, nearby.position[2]]} center>
   <span className="speaker-tag" aria-hidden="true"><kbd>E</kbd> {nearby.id === deskPc.id ? "Revisar PC" : nearby.name}</span>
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
 const [foundNote,setFoundNote] = useState(false);
 const [session,setSession] = useState(0);
 const people = phase==='explore' ? colleagues : withVisitor;
 const targets = useMemo(() => round === 2 ? [...people, deskPc] : people, [people,round]);
 const objective = phase==='arrival' ? 'Acercate a Gastón y hablale.'
  : phase==='resolved' ? 'Visita resuelta.'
  : round===2 ? 'Atendé el timbre. Si querés, revisá la PC antes.'
  : met.length ? 'Atendé el timbre cuando estés listo.' : 'Acercate a alguien de la oficina y hablale.';
 useEffect(() => {
  const update = () => setNearby(nearest(targets));
  update();
  const timer = window.setInterval(update, 80);
  return () => window.clearInterval(timer);
 },[targets]);
 function talk() {
  const target = nearest(targets);
  if (!target || speaker || phase==='resolved') return;
  setSpeaker(target);
  if (target.id===deskPc.id) setFoundNote(true);
  else if (target.id!==visitor.id) setMet(prev=>prev.includes(target.id) ? prev : [...prev,target.id]);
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
 },[targets,phase,speaker]);
 function choose(index: number) {
  const points = (round === 1 ? firstVisit : secondVisit)[index].points;
  setScore(s=>s+points);
  setReaction(round === 1 ? firstVisit[index].reaction : turnTwoReaction(index, foundNote));
  setSpeaker(null); setPhase('resolved');
 }
 function next() {
  if (round === 2) { setRound(1); setScore(0); setSession(v=>v+1); }
  else setRound(2);
  setFoundNote(false); setMet([]); setPhase('explore'); setReaction('');
 }
 return <div className="game">
  <div className="gamecanvas">
   <Canvas orthographic camera={{position:[8, 8, 10], zoom:65, near:0.1, far:100}} fallback={<p className="game-fallback">Para jugar, abrí SABRI en un navegador con WebGL habilitado.</p>}>
    <color attach="background" args={['#000000']}/>
    <ambientLight intensity={1.7}/><directionalLight position={[3,8,4]} intensity={2.2}/>
    <Suspense fallback={<Html center><span className="hint">Cargando oficina y personajes…</span></Html>}>
     <Office key={session} people={people} nearby={nearby} paused={!!speaker || phase==='resolved'}/>
    </Suspense>
    <OrbitControls makeDefault target={[0,.5,0]} enableRotate={false} enablePan={false} enableZoom zoomToCursor minZoom={35} maxZoom={170} enableDamping={false}/>
   </Canvas>
  </div>
  <section className="gamehud briefing" aria-label="Objetivo actual">
   <div className="game-kicker">OFICINA / TURNO {String(round).padStart(2,'0')}</div>
   <h2 aria-live="polite">{objective}</h2>
   <div className="game-stats">{met.length}/{colleagues.length} colegas · {score} puntos</div>
   {!speaker && phase==='explore' && (met.length>0 || round===2) && <button onClick={()=>setPhase('arrival')}>Atender el timbre</button>}
  </section>
  {!speaker && phase!=='resolved' && nearby && <button className="talk-button" onClick={talk}><kbd>E</kbd> {interactionLabel(nearby)}</button>}
  {(speaker || phase==='resolved') && <section className="gamehud conversation" aria-label="Conversación" aria-live="polite">
   <div className="game-kicker">{speaker?.name ?? 'VISITA'}</div>
   <p>{phase==='resolved' ? reaction : speaker?.id===visitor.id
    ? round === 1
     ? 'Sabri, hay un visitante esperando y nadie encuentra sus planos. ¿Qué hacemos?'
     : 'Sabri, aparecieron los planos sellados del visitante. ¿Dónde los dejamos?'
    : speaker?.id===deskPc.id ? PC_NOTE
    : round===2 && speaker?.id==='char.ricardo_uruguayo.001'
     ? 'Dejé una nota en la PC por si aparecen los planos. Ahí dice dónde archivarlos.'
     : lines[speaker?.id ?? '']}</p>
   {speaker?.id===visitor.id ? <div className="choices">{(round === 1 ? firstVisit : secondVisit).map((o,i)=><button key={o.text} onClick={()=>choose(i)}>{o.text}</button>)}</div>
    : phase==='resolved' ? <button onClick={next}>{round===1 ? "Siguiente turno" : "Volver a jugar"}</button>
    : <button onClick={()=>setSpeaker(null)}>Cerrar <kbd>E / Esc</kbd></button>}
  </section>}
  <div className="gamecontrols"><kbd>WASD</kbd> Mover · <kbd>E</kbd> Hablar · Rueda: zoom</div>
 </div>;
}
