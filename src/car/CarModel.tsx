import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { TUNING } from '../game/tuning';

export interface CarModelHandle {
  syncVisuals: (
    suspLengths: readonly [number, number, number, number],
    steerAngles: readonly [number, number, number, number],
    wheelRots: readonly [number, number, number, number],
    flareTailLights: boolean,
    isBoosting: boolean
  ) => void;
}

interface CarModelProps {
  /** Optional hex color override for the cloned `paint` material (used for AI rivals) */
  paintColor?: string;
}

const WHEEL_NAMES = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'] as const;
const WHEEL_SPIN_NAMES = [
  'wheel_FL_spin',
  'wheel_FR_spin',
  'wheel_RL_spin',
  'wheel_RR_spin',
] as const;

const GROUND_ORIGIN_OFFSET = 0.80;
const SHADOW_ROOT_NAMES = new Set(['body', 'cabin', ...WHEEL_NAMES]);

function isUnderShadowRoot(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (SHADOW_ROOT_NAMES.has(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

export const CarModel = forwardRef<CarModelHandle, CarModelProps>(function CarModel(
  { paintColor },
  ref
) {
  const { scene } = useGLTF('/models/car.glb');

  const rig = useMemo(() => {
    const root = scene.clone(true);
    const clonedMaterials: THREE.Material[] = [];
    const materialMap = new Map<THREE.Material, THREE.Material>();

    let taillightMat: THREE.MeshStandardMaterial | null = null;
    let boostGlowMat: THREE.MeshStandardMaterial | null = null;

    const cloneMat = (mat: THREE.Material): THREE.Material => {
      const existing = materialMap.get(mat);
      if (existing) return existing;
      const copy = mat.clone();
      materialMap.set(mat, copy);
      clonedMaterials.push(copy);

      if (copy instanceof THREE.MeshStandardMaterial) {
        if (copy.name === 'paint' && paintColor) {
          copy.color.set(paintColor);
        } else if (copy.name === 'taillight') {
          taillightMat = copy;
        } else if (copy.name === 'boost_glow') {
          boostGlowMat = copy;
        }
      }
      return copy;
    };

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(cloneMat);
        } else if (obj.material) {
          obj.material = cloneMat(obj.material);
        }
        const casts = isUnderShadowRoot(obj);
        obj.castShadow = casts;
        obj.receiveShadow = casts;
      }
    });

    const steerNodes = WHEEL_NAMES.map((name) => root.getObjectByName(name) ?? null);
    const spinNodes = WHEEL_SPIN_NAMES.map((name) => root.getObjectByName(name) ?? null);

    return {
      root,
      steerNodes,
      spinNodes,
      taillightMat: taillightMat as THREE.MeshStandardMaterial | null,
      boostGlowMat: boostGlowMat as THREE.MeshStandardMaterial | null,
      clonedMaterials,
    };
  }, [scene, paintColor]);

  useEffect(() => {
    return () => {
      rig.clonedMaterials.forEach((m) => m.dispose());
    };
  }, [rig]);

  useImperativeHandle(
    ref,
    () => ({
      syncVisuals(suspLengths, steerAngles, wheelRots, flareTailLights, isBoosting) {
        const mountY = TUNING.wheels.connectionY;
        for (let i = 0; i < 4; i++) {
          const steerNode = rig.steerNodes[i];
          const spinNode = rig.spinNodes[i];
          if (steerNode) {
            steerNode.position.y = mountY - suspLengths[i] + GROUND_ORIGIN_OFFSET;
            steerNode.rotation.y = steerAngles[i];
          }
          if (spinNode) {
            spinNode.rotation.x = wheelRots[i];
          }
        }
        if (rig.taillightMat) {
          rig.taillightMat.emissiveIntensity = flareTailLights ? 3.4 : 1.3;
        }
        if (rig.boostGlowMat) {
          rig.boostGlowMat.emissiveIntensity = isBoosting ? 4.0 : 0.25;
        }
      },
    }),
    [rig]
  );

  return <primitive object={rig.root} position={[0, -GROUND_ORIGIN_OFFSET, 0]} />;
});

useGLTF.preload('/models/car.glb');
