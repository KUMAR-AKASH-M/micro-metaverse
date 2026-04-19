// client/src/components/Avatar.jsx
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils';
import * as THREE from 'three';
import cesiumManUrl from '../assets/CesiumMan.glb';

export default function Avatar({ isMe, isMoving = false, bearing = 0, name = '' }) {
  const groupRef = useRef();

  const gltf = useLoader(GLTFLoader, cesiumManUrl);
  const clonedScene = useMemo(() => clone(gltf.scene), [gltf.scene]);

  const mixer = useRef();
  const walkAction = useRef();

  // Setup animations
  useEffect(() => {
    if (gltf.animations && gltf.animations.length) {
      mixer.current = new THREE.AnimationMixer(clonedScene);
      walkAction.current = mixer.current.clipAction(gltf.animations[0]);
      walkAction.current.play();
    }
    return () => {
      if (mixer.current) mixer.current.stopAllAction();
    };
  }, [clonedScene, gltf.animations]);

  // Walk animation speed
  useEffect(() => {
    if (walkAction.current) {
      walkAction.current.setEffectiveTimeScale(isMoving ? 10 : 0);
    }
  }, [isMoving]);

  // Tint: blue for me, purple for others
  useEffect(() => {
    clonedScene.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material = child.material.clone();
        if (isMe) {
          child.material.emissive.set('#0a2a5e');
          child.material.emissiveIntensity = 0.6;
        } else {
          child.material.emissive.set('#3d0d6b');
          child.material.emissiveIntensity = 0.5;
        }
      }
    });
  }, [clonedScene, isMe]);

  useFrame((_, delta) => {
    if (mixer.current) mixer.current.update(delta);
    if (!groupRef.current) return;

    const targetY = bearing * -(Math.PI / 180);
    let currentY = groupRef.current.rotation.y;
    let diff = targetY - currentY;
    const PI2 = Math.PI * 2;
    while (diff < -Math.PI) diff += PI2;
    while (diff > Math.PI) diff -= PI2;
    groupRef.current.rotation.y += diff * 0.15;
  });

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      <primitive object={clonedScene} scale={2.5} rotation={[0, Math.PI, 0]} />

      {/* Floating name label */}
      {name && (
        <Html
          position={[0, 7.5, 0]}
          center
          distanceFactor={12}
          zIndexRange={[100, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              background: isMe ? 'rgba(0,212,170,0.12)' : 'rgba(8,11,20,0.88)',
              backdropFilter: 'blur(8px)',
              border: `1px solid ${isMe ? 'rgba(0,212,170,0.6)' : 'rgba(79,142,247,0.45)'}`,
              color: isMe ? '#00d4aa' : '#e2ebff',
              fontFamily: "'Inter', sans-serif",
              fontSize: '12px',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: '999px',
              whiteSpace: 'nowrap',
              boxShadow: isMe
                ? '0 2px 12px rgba(0,212,170,0.3)'
                : '0 2px 12px rgba(0,0,0,0.6)',
              letterSpacing: '0.3px',
              userSelect: 'none',
            }}
          >
            {name}
          </div>
        </Html>
      )}
    </group>
  );
}