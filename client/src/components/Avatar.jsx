// client/src/components/Avatar.jsx
import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';

export default function Avatar({ isMe, isMoving = false }) {
  const meshRef = useRef();
  const offsetRef = useRef(Math.random() * Math.PI * 2);
  
  // Animate avatar with a more active motion while the player is moving
  useFrame(({ clock }) => {
    if (!meshRef.current) return;

    const elapsed = clock.getElapsedTime() + offsetRef.current;
    const bobAmplitude = isMoving ? 0.25 : 0.08;
    const bobSpeed = isMoving ? 10 : 3;

    meshRef.current.rotation.y += isMoving ? 0.04 : 0.015;
    meshRef.current.position.y = 2 + Math.sin(elapsed * bobSpeed) * bobAmplitude;
  });

  return (
    <mesh ref={meshRef} position={[0, 2, 0]}>
      <sphereGeometry args={[3, 18, 18]} />
      <meshStandardMaterial 
        color={isMe ? '#3b82f6' : '#ef4444'} 
        wireframe={true} 
      />
    </mesh>
  );
}