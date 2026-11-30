/* eslint-disable react/no-unknown-property -- react-three-fiber nutzt three.js-Props (position, args, …) */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { Asset } from 'expo-asset';
import { isDevice } from 'expo-device';
import { File } from 'expo-file-system';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyFetusMaterial, FETUS_3D_BACKGROUND, FETUS_CAMERA, FETUS_HEMISPHERE, FETUS_LIGHTS } from './fetusAppearance';

/**
 * Echtzeit-3D-Fötus: mit dem Finger drehen, mit zwei Fingern zoomen, antippen -> der getroffene
 * Körperteil zuckt kurz (Hand, Fuß, Bein, Kopf, Rumpf). Das Modell (GLB) trägt die Fötushaltung als
 * Ruhepose; Bewegungen sind gedämpfte Federn auf einzelnen Knochen relativ zu dieser Pose.
 */
type Props = { model: number; week: number; loadErrorLabel: string; onTapPart?: (part: BodyPart) => void };
export type BodyPart = 'hand' | 'arm' | 'foot' | 'leg' | 'head' | 'body';

type Twitch = { bone: THREE.Bone; axis: THREE.Vector3; amp: number; freq: number; decay: number; t: number; delay: number };
type ApiRef = { pick: (x: number, y: number, w: number, h: number) => BodyPart | null };

const DEG = Math.PI / 180;
const FETUS_MOTION_RATE = 0.4;
const FRAME_INTERVAL = 1000 / 30;
const AUTOMATIC_FRAMES = isDevice || Platform.OS === 'web';
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

function originalBoneName(bone: THREE.Bone): string {
  return typeof bone.userData.name === 'string' ? bone.userData.name : bone.name;
}

function partOf(boneName: string): BodyPart {
  const n = boneName.toLowerCase();
  if (/finger|metacarpal|wrist/.test(n)) return 'hand';
  if (/lowerarm|upperarm|shoulder|clavicle/.test(n)) return 'arm';
  if (/toe|foot/.test(n)) return 'foot';
  if (/lowerleg|upperleg|pelvis/.test(n)) return 'leg';
  if (/head|neck|jaw|oris|levator|orbicularis|oculi|temporalis|risorius|special|tongue|eye/.test(n)) return 'head';
  return 'body';
}

/** Welche Knochen bei welchem Körperteil wie zucken (Winkel in Grad um lokale Achsen). */
function twitchesFor(part: BodyPart, side: 'L' | 'R', bones: Map<string, THREE.Bone>): Omit<Twitch, 't'>[] {
  const b = (name: string) => bones.get(name.replace('*', side));
  const out: Omit<Twitch, 't'>[] = [];
  const add = (name: string, axis: THREE.Vector3, deg: number, freq = 9, decay = 4.2, delay = 0) => {
    const bone = b(name);
    if (bone) out.push({ bone, axis, amp: deg * DEG, freq, decay, delay });
  };
  switch (part) {
    case 'hand':
      add('lowerarm01.*', X, -14, 10, 4.5);
      add('wrist.*', X, -22, 12, 5, 0.03);
      for (const f of [2, 3, 4, 5]) for (const j of [1, 2, 3]) add(`finger${f}-${j}.*`, X, -28, 13, 5.5, 0.05);
      add('finger1-2.*', X, -20, 12, 5.5, 0.05);
      break;
    case 'arm':
      add('upperarm01.*', X, -12, 8, 4);
      add('lowerarm01.*', X, -20, 9, 4.5, 0.04);
      add('wrist.*', X, -12, 10, 5, 0.06);
      break;
    case 'foot':
      add('lowerleg01.*', X, -26, 8, 4);
      add('foot.*', X, -22, 10, 4.5, 0.04);
      for (const t of [1, 2, 3, 4, 5]) add(`toe${t}-1.*`, X, -20, 12, 5, 0.06);
      break;
    case 'leg':
      add('upperleg01.*', X, 12, 7, 3.6);
      add('lowerleg01.*', X, -30, 8, 3.8, 0.05);
      add('foot.*', X, -14, 10, 4.5, 0.08);
      break;
    case 'head':
      add('head', Y, side === 'L' ? 16 : -16, 6, 3.2);
      add('neck02', X, -6, 6, 3.2, 0.03);
      break;
    case 'body':
      add('spine03', X, -6, 7, 3.4);
      add('spine01', X, -4, 7, 3.4, 0.03);
      for (const s of ['L', 'R'] as const) {
        const bn = (n: string) => bones.get(n.replace('*', s));
        const ll = bn('lowerleg01.*');
        if (ll) out.push({ bone: ll, axis: X, amp: -12 * DEG, freq: 9, decay: 4.5, delay: 0.05 });
        const la = bn('lowerarm01.*');
        if (la) out.push({ bone: la, axis: X, amp: -10 * DEG, freq: 9, decay: 4.5, delay: 0.05 });
      }
      break;
  }
  return out;
}

function FetusModel({ root, week, apiRef, redrawRef, rot, onTapPart }: {
  root: THREE.Group;
  week: number;
  apiRef: React.MutableRefObject<ApiRef | null>;
  redrawRef: React.MutableRefObject<(() => void) | null>;
  rot: React.MutableRefObject<{ x: number; y: number; vx: number; vy: number; zoom: number; dragging: boolean }>;
  onTapPart?: (p: BodyPart) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  const aspect = useThree((state) => state.size.width / Math.max(state.size.height, 1));
  const invalidate = useThree((state) => state.invalidate);

  const { bounds, skinned, bones, rest } = useMemo(() => {
    let skinned: THREE.SkinnedMesh | null = null;
    const bones = new Map<string, THREE.Bone>();
    const rest = new Map<THREE.Bone, THREE.Quaternion>();
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) applyFetusMaterial(mesh);
      if (mesh.isSkinnedMesh && mesh.name === 'Fetus') {
        skinned = mesh;
        mesh.frustumCulled = false;
      }
      const bone = o as THREE.Bone;
      if (bone.isBone) {
        // GLTFLoader stores the original name here before stripping periods from node names.
        bones.set(originalBoneName(bone), bone);
        rest.set(bone, bone.quaternion.clone());
      }
    });
    const bounds = new THREE.Box3().setFromObject(skinned ?? root, true);
    return { bounds, skinned: skinned as THREE.SkinnedMesh | null, bones, rest };
  }, [root]);

  const dimensions = bounds.getSize(new THREE.Vector3());
  const viewportHeight = 2 * FETUS_CAMERA.position[2] * Math.tan(FETUS_CAMERA.fov * DEG / 2);
  const scale = Math.min(viewportHeight * (week === 22 ? 0.68 : 0.61) / dimensions.y,
    viewportHeight * Math.max(aspect, 0.1) * 0.87 / dimensions.x);
  const center = bounds.getCenter(new THREE.Vector3()).multiplyScalar(-scale);

  const twitches = useRef<Twitch[]>([]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const clock = useRef(0);
  const nextFrame = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    redrawRef.current = () => invalidate();
    return () => {
      redrawRef.current = null;
      if (nextFrame.current !== null) clearTimeout(nextFrame.current);
    };
  }, [invalidate, redrawRef]);

  useEffect(() => {
    apiRef.current = {
      pick: (x, y, w, h) => {
        if (!skinned) return null;
        raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), camera);
        const hit = raycaster.intersectObject(skinned, false)[0];
        if (!hit || !hit.face) return null;
        const geo = skinned.geometry;
        const si = geo.getAttribute('skinIndex');
        const sw = geo.getAttribute('skinWeight');
        let best = -1;
        let bestW = -1;
        for (const v of [hit.face.a, hit.face.b, hit.face.c]) {
          for (let k = 0; k < 4; k++) {
            const wv = sw.getComponent(v, k);
            if (wv > bestW) { bestW = wv; best = si.getComponent(v, k); }
          }
        }
        const bone = skinned.skeleton.bones[best];
        if (!bone) return null;
        const name = originalBoneName(bone);
        const part = partOf(name);
        const side: 'L' | 'R' = name.endsWith('.R') ? 'R' : 'L';
        for (const tw of twitchesFor(part, side, bones)) twitches.current.push({ ...tw, t: 0 });
        onTapPart?.(part);
        return part;
      },
    };
    return () => { apiRef.current = null; };
  }, [apiRef, skinned, bones, camera, raycaster, onTapPart]);

  useFrame((_, dt) => {
    const frameDelta = Math.min(dt, 1 / 20);
    const motionDelta = frameDelta * FETUS_MOTION_RATE;
    clock.current += motionDelta;
    const r = rot.current;
    // Trägheit nach dem Loslassen + sanfte Rückkehr der Neigung
    if (!r.dragging) {
      r.y += r.vy * frameDelta;
      r.x += r.vx * frameDelta;
      r.vy *= Math.pow(0.04, frameDelta);
      r.vx *= Math.pow(0.04, frameDelta);
      r.x *= Math.pow(0.5, frameDelta);
      r.y += 0.06 * motionDelta;
    }
    if (group.current) {
      group.current.rotation.set(r.x, r.y, 0);
      group.current.position.y = -0.075 + Math.sin(clock.current * 0.9) * 0.025;
      group.current.scale.setScalar(r.zoom);
    }
    // Ruhepose + aktive Zuckungen
    rest.forEach((q, bone) => bone.quaternion.copy(q));
    const alive: Twitch[] = [];
    for (const tw of twitches.current) {
      tw.t += motionDelta;
      const t = tw.t - tw.delay;
      if (t < 0) { alive.push(tw); continue; }
      const env = Math.exp(-tw.decay * t);
      if (env < 0.01) continue;
      // Sanfter Ausschlag mit gedämpftem Nachfedern.
      const angle = tw.amp * env * Math.sin(t * tw.freq);
      tw.bone.quaternion.multiply(tmpQ.setFromAxisAngle(tw.axis, angle));
      alive.push(tw);
    }
    twitches.current = alive;
    // leichtes „Atmen“
    const spine = bones.get('spine03');
    if (spine) spine.quaternion.multiply(tmpQ.setFromAxisAngle(X, Math.sin(clock.current * 1.4) * 0.6 * DEG));

    // Schedule the next frame after GL has had a turn to present the current one.
    if (AUTOMATIC_FRAMES && nextFrame.current === null) {
      const started = performance.now();
      nextFrame.current = setTimeout(() => {
        const renderTime = performance.now() - started;
        nextFrame.current = setTimeout(() => {
          nextFrame.current = null;
          invalidate();
        }, Math.max(FRAME_INTERVAL, Math.min(600, renderTime)));
      }, 0);
    }
  });

  return (
    <group ref={group}>
      <group position={center} scale={scale}>
        <primitive object={root} />
      </group>
    </group>
  );
}

function disposeModel(root: THREE.Group) {
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
  });
}

export default function Fetus3DView({ model, week, loadErrorLabel, onTapPart }: Props) {
  const apiRef = useRef<ApiRef | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);
  const rot = useRef({ x: 0.015, y: 0, vx: 0, vy: 0, zoom: 1, dragging: false });
  const size = useRef({ w: 1, h: 1 });
  const zoomStart = useRef(1);
  const [root, setRoot] = useState<THREE.Group | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let loaded: THREE.Group | null = null;
    async function load() {
      const asset = await Asset.fromModule(model).downloadAsync();
      if (!active) return;
      if (!asset.localUri) throw new Error('The model could not be downloaded.');
      const buffer = await new File(asset.localUri).arrayBuffer();
      if (!active) return;
      const { scene } = await new GLTFLoader().parseAsync(buffer, '');
      if (!active) {
        disposeModel(scene);
        return;
      }
      loaded = scene;
      setRoot(scene);
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (loaded) disposeModel(loaded);
    };
  }, [model]);

  const handleTap = useCallback((x: number, y: number) => {
    const part = apiRef.current?.pick(x, y, size.current.w, size.current.h);
    if (part) {
      redrawRef.current?.();
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, []);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .onBegin(() => { rot.current.dragging = true; })
      .onChange((e) => {
        rot.current.y += e.changeX * 0.009;
        rot.current.x = Math.max(-0.9, Math.min(0.9, rot.current.x + e.changeY * 0.006));
        redrawRef.current?.();
      })
      .onFinalize((e) => {
        rot.current.dragging = false;
        rot.current.vy = (e.velocityX ?? 0) * 0.004;
        rot.current.vx = (e.velocityY ?? 0) * 0.002;
        redrawRef.current?.();
      });
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => { zoomStart.current = rot.current.zoom; })
      .onChange((e) => {
        rot.current.zoom = Math.max(0.7, Math.min(2.4, zoomStart.current * e.scale));
        redrawRef.current?.();
      });
    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(250)
      .onEnd((e, ok) => { if (ok) handleTap(e.x, e.y); });
    return Gesture.Exclusive(Gesture.Simultaneous(pan, pinch), tap);
  }, [handleTap]);

  if (failed) {
    return <View style={[styles.fill, styles.center]}><Text style={styles.label}>{loadErrorLabel}</Text></View>;
  }
  if (!root) return <Fetus3DLoading />;

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.fill}
        onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}
      >
        <Canvas
          camera={FETUS_CAMERA}
          frameloop="demand"
          gl={{ antialias: false }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.0;
            gl.outputColorSpace = THREE.SRGBColorSpace;
          }}
        >
          <color attach="background" args={[FETUS_3D_BACKGROUND]} />
          <hemisphereLight args={[...FETUS_HEMISPHERE]} />
          {FETUS_LIGHTS.map((light) => <directionalLight key={light.color} {...light} />)}
          <FetusModel root={root} week={week} apiRef={apiRef} redrawRef={redrawRef} rot={rot} onTapPart={onTapPart} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}

export function Fetus3DLoading() {
  return (
    <View style={[styles.fill, styles.center]}>
      <ActivityIndicator color="#855845" />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: FETUS_3D_BACKGROUND },
  center: { alignItems: 'center', justifyContent: 'center' },
  label: { color: '#442c24', textAlign: 'center', paddingHorizontal: 28 },
});
