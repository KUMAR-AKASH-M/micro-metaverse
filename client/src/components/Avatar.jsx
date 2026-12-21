// client/src/components/Avatar.jsx
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils';
import * as THREE from 'three';
import cesiumManUrl from '../assets/CesiumMan.glb';

export default function Avatar({ isMe, isMoving = false, bearing = 0 }) {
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

    // Clone materials per avatar instance so tints don't collide; track for disposal.
    const clonedMaterials = [];
    const tint = (mat) => {
      const copy = mat.clone();
      copy.emissive = new THREE.Color(isMe ? '#041b4a' : '#1a0a38');
      copy.emissiveIntensity = isMe ? 0.5 : 0.4;
      clonedMaterials.push(copy);
      return copy;
    };

    clonedScene.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      child.material = Array.isArray(child.material)
        ? child.material.map(tint)
        : tint(child.material);
    });

    return () => {
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      walkRef.current  = null;
      for (const mat of clonedMaterials) {
        mat.dispose();
      }
    };
  }, [clonedScene, isMe]); // eslint-disable-line react-hooks/exhaustive-deps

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
    </group>
  );
}