// client/src/components/Avatar.jsx
// Procedural low-poly character (Gemini spec 2026-12-21): pivot-first rig,
// backpack + cap silhouette for back/above map camera, per-user colors,
// phase-driven walk swing. No external GLB asset.
import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

function palette(seed, isMe) {
  let h = 0;
  const s = String(seed || (isMe ? 'me' : 'guest'));
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = isMe ? 217 : h % 360;
  const c = (hueDeg, sat, light) => new THREE.Color().setHSL((((hueDeg % 360) + 360) % 360) / 360, sat, light);
  return {
    torso: c(hue, 0.72, 0.5),
    accent: c(hue + 180, 0.75, 0.55),
    cap: c(hue + 30, 0.7, 0.42),
    legs: new THREE.Color('#232a38'),
    shoes: new THREE.Color('#11151d'),
    skin: new THREE.Color('#e0aa82'),
  };
}

export default function Avatar({ isMe, isMoving = false, bearing = 0, seed = '' }) {
  const rootRef = useRef();
  const pelvisRef = useRef();
  const torsoRef = useRef();
  const headRef = useRef();
  const armLRef = useRef();
  const armRRef = useRef();
  const legLRef = useRef();
  const legRRef = useRef();
  const phaseRef = useRef(0);
  const speedRef = useRef(0);
  const colors = useMemo(() => palette(seed, isMe), [seed, isMe]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    speedRef.current = THREE.MathUtils.damp(speedRef.current, isMoving ? 1 : 0, 8, dt);
    const speed = speedRef.current;
    if (speed > 0.02) phaseRef.current += dt * (4.5 + speed * 5.5);
    const phase = phaseRef.current;
    const swing = Math.sin(phase) * speed;
    if (legLRef.current) legLRef.current.rotation.x = swing * 0.62;
    if (legRRef.current) legRRef.current.rotation.x = -swing * 0.62;
    if (armLRef.current) armLRef.current.rotation.x = -swing * 0.42;
    if (armRRef.current) armRRef.current.rotation.x = swing * 0.42;
    if (pelvisRef.current) {
      pelvisRef.current.position.y = 0.92 + Math.abs(Math.sin(phase)) * 0.055 * speed;
      pelvisRef.current.rotation.y = swing * 0.08;
    }
    if (torsoRef.current) torsoRef.current.rotation.x = 0.09 * speed;
    if (headRef.current) headRef.current.position.y = 0.68 + Math.sin(state.clock.elapsedTime * 2) * 0.015 * (1 - speed);
    if (rootRef.current) {
      const targetY = bearing * -(Math.PI / 180);
      let diff = targetY - rootRef.current.rotation.y;
      const PI2 = Math.PI * 2;
      while (diff < -Math.PI) diff += PI2;
      while (diff > Math.PI) diff -= PI2;
      rootRef.current.rotation.y += diff * Math.min(1, dt * 10);
    }
  });

  const mat = (color, rough = 0.75) => (
    <meshStandardMaterial color={color} roughness={rough} metalness={0.05} />
  );

  return (
    <group ref={rootRef} scale={4.2}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.34, 0.44, 32]} />
        <meshBasicMaterial color={colors.accent} transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.34, 32]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.28} />
      </mesh>
      <group ref={pelvisRef} position={[0, 0.92, 0]}>
        <group ref={torsoRef}>
          <mesh position={[0, 0.34, 0]}>
            <capsuleGeometry args={[0.22, 0.44, 6, 12]} />
            {mat(colors.torso)}
          </mesh>
          <mesh position={[0, 0.36, -0.27]}>
            <boxGeometry args={[0.34, 0.42, 0.16]} />
            {mat(colors.accent)}
          </mesh>
          <mesh position={[0, 0.52, -0.36]}>
            <boxGeometry args={[0.2, 0.1, 0.04]} />
            {mat(colors.cap)}
          </mesh>
        </group>
        <group ref={headRef} position={[0, 0.68, 0]}>
          <mesh position={[0, 0.14, 0]} scale={[1, 1.08, 0.96]}>
            <sphereGeometry args={[0.2, 16, 14]} />
            {mat(colors.skin, 0.65)}
          </mesh>
          <mesh position={[0, 0.27, 0]}>
            <sphereGeometry args={[0.21, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            {mat(colors.cap)}
          </mesh>
          <mesh position={[0, 0.25, 0.22]} rotation={[0.15, 0, 0]}>
            <boxGeometry args={[0.26, 0.035, 0.18]} />
            {mat(colors.cap)}
          </mesh>
          <mesh position={[0, 0.46, 0]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshStandardMaterial color={colors.accent} emissive={colors.accent} emissiveIntensity={0.9} />
          </mesh>
        </group>
        <group ref={armLRef} position={[-0.3, 0.56, 0]}>
          <mesh position={[0, -0.25, 0]}>
            <capsuleGeometry args={[0.075, 0.36, 4, 10]} />
            {mat(colors.torso)}
          </mesh>
          <mesh position={[0, -0.52, 0]}>
            <sphereGeometry args={[0.07, 10, 10]} />
            {mat(colors.skin, 0.65)}
          </mesh>
        </group>
        <group ref={armRRef} position={[0.3, 0.56, 0]}>
          <mesh position={[0, -0.25, 0]}>
            <capsuleGeometry args={[0.075, 0.36, 4, 10]} />
            {mat(colors.torso)}
          </mesh>
          <mesh position={[0, -0.52, 0]}>
            <sphereGeometry args={[0.07, 10, 10]} />
            {mat(colors.skin, 0.65)}
          </mesh>
        </group>
        <group ref={legLRef} position={[-0.125, 0, 0]}>
          <mesh position={[0, -0.42, 0]}>
            <capsuleGeometry args={[0.095, 0.52, 4, 10]} />
            {mat(colors.legs, 0.85)}
          </mesh>
          <mesh position={[0, -0.88, 0.05]}>
            <boxGeometry args={[0.14, 0.09, 0.3]} />
            {mat(colors.shoes, 0.6)}
          </mesh>
        </group>
        <group ref={legRRef} position={[0.125, 0, 0]}>
          <mesh position={[0, -0.42, 0]}>
            <capsuleGeometry args={[0.095, 0.52, 4, 10]} />
            {mat(colors.legs, 0.85)}
          </mesh>
          <mesh position={[0, -0.88, 0.05]}>
            <boxGeometry args={[0.14, 0.09, 0.3]} />
            {mat(colors.shoes, 0.6)}
          </mesh>
        </group>
      </group>
    </group>
  );
}
