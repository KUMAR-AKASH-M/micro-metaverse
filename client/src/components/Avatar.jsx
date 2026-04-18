// client/src/components/Avatar.jsx
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils';
import * as THREE from 'three';
import cesiumManUrl from '../assets/CesiumMan.glb';

export default function Avatar({ isMe, isMoving = false, bearing = 0 }) {
  const groupRef = useRef();
  
  // Load the GLTF safely
  const gltf = useLoader(GLTFLoader, cesiumManUrl);
  
  // Clone the scene so multiple players can render independent meshes and skeletons
  const clonedScene = useMemo(() => clone(gltf.scene), [gltf.scene]);
  
  // Animation mixer references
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

  // Adjust animation playback based on movement state
  useEffect(() => {
    if (walkAction.current) {
      // If moving, play animation normally (timeScale = 1)
      // Otherwise pause it (timeScale = 0)
      walkAction.current.setEffectiveTimeScale(isMoving ? 10 : 0);
    }
  }, [isMoving]);

  // Adjust materials to distinguish "me" vs "others" 
  useEffect(() => {
    clonedScene.traverse((child) => {
      if (child.isMesh && child.material) {
         // Create a unique material instance so we don't tint everyone sharing the parent model
         child.material = child.material.clone();
         if (isMe) {
            child.material.emissive.set('#1e3a8a'); // Dark blue tint for me
         } else {
            child.material.emissive.set('#7f1d1d'); // Dark red tint for others
         }
      }
    });
  }, [clonedScene, isMe]);

  useFrame((state, delta) => {
    if (mixer.current) {
      mixer.current.update(delta);
    }
    if (!groupRef.current) return;
    
    // Convert map bearing (0=North) to Three.js Y rotation. 
    // Mapbox bearing clockwise from North.
    const targetY = bearing * -(Math.PI / 180);
    
    // Shortest path interpolation to turn the character smoothly
    let currentY = groupRef.current.rotation.y;
    let diff = targetY - currentY;
    
    const PI2 = Math.PI * 2;
    while (diff < -Math.PI) diff += PI2;
    while (diff > Math.PI) diff -= PI2;
    
    // Rotate character 15% towards target rotation every frame
    groupRef.current.rotation.y += diff * 0.15;
  });

  return (
    <group ref={groupRef} position={[0, 0, 0]}  >
       {/* Scale the model to fit well within the map environment */}
       <primitive object={clonedScene} scale={2.5} rotation={[0, Math.PI, 0]} />
    </group>
  );
}