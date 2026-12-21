// client/src/components/Avatar.jsx
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils';
import * as THREE from 'three';
import cesiumManUrl from '../assets/CesiumMan.glb';

export default function Avatar({ isMe, isMoving = false, bearing = 0, name = '', emoji = '' }) {
  const groupRef = useRef();
  const gltf     = useLoader(GLTFLoader, cesiumManUrl);

  // Stable cloned scene per instance
  const clonedScene = useMemo(() => clone(gltf.scene), [gltf.scene]);

  const mixerRef     = useRef(null);
  const walkRef      = useRef(null);
  const isMovingRef  = useRef(isMoving);

  // Keep isMoving ref in sync without re-running setup
  useEffect(() => {
    isMovingRef.current = isMoving;
    if (walkRef.current) {
      walkRef.current.setEffectiveTimeScale(isMoving ? 8 : 0);
    }
  }, [isMoving]);

  // Setup mixer & tint — runs once per clonedScene instance
  useEffect(() => {
    // Animation mixer
    if (gltf.animations?.length) {
      const mixer = new THREE.AnimationMixer(clonedScene);
      const action = mixer.clipAction(gltf.animations[0]);
      action.setEffectiveTimeScale(isMovingRef.current ? 8 : 0);
      action.play();
      mixerRef.current = mixer;
      walkRef.current  = action;
    }

    // Material tint
    clonedScene.traverse(child => {
      if (child.isMesh && child.material) {
        child.material = child.material.clone();
        child.material.emissive = new THREE.Color(isMe ? '#041b4a' : '#1a0a38');
        child.material.emissiveIntensity = isMe ? 0.5 : 0.4;
      }
    });

    return () => {
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      walkRef.current  = null;
    };
  }, [clonedScene]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, delta) => {
    mixerRef.current?.update(delta);
    if (!groupRef.current) return;

    // Smooth bearing rotation
    const targetY  = bearing * -(Math.PI / 180);
    let   diff     = targetY - groupRef.current.rotation.y;
    const PI2      = Math.PI * 2;
    while (diff < -Math.PI) diff += PI2;
    while (diff >  Math.PI) diff -= PI2;
    groupRef.current.rotation.y += diff * 0.14;
  });

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      <primitive object={clonedScene} scale={4.5} position={[0, 0.1, 0]} rotation={[0, Math.PI, 0]} />

      {/* Floating name label — only in Three.js (character view) */}
      {name && (
        <Html
          position={[0, 7.5, 0]}
          center
          distanceFactor={12}
          zIndexRange={[100, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div style={{
            background: 'rgba(10,14,26,0.9)',
            backdropFilter: 'blur(8px)',
            border: `1px solid ${isMe ? 'rgba(34,197,94,0.5)' : 'rgba(148,163,184,0.25)'}`,
            color: isMe ? '#86efac' : '#e2e8f0',
            fontFamily: "'Inter', system-ui, sans-serif",
            fontSize: '11px', fontWeight: 600,
            padding: '3px 9px', borderRadius: '6px',
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
            letterSpacing: '0.01em',
            userSelect: 'none',
          }}>
            {emoji ? `${emoji} ${name}` : name}
          </div>
        </Html>
      )}
    </group>
  );
}