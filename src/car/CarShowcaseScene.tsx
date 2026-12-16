import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CarModel } from './CarModel';
import { useGameStore } from '../game/store';

interface CarShowcaseSceneProps {
  onShadersWarmed: () => void;
}

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3(0, 0.78, 0);

/**
 * Seamless automotive studio infinity backdrop (eliminates hard horizon cut).
 * Deep navy/charcoal zenith -> subtle sodium-orange dusk studio glow behind the car -> dark charcoal floor.
 */
function createStudioBackdropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#0c1324') },
      uMidColor: { value: new THREE.Color('#161e33') },
      uGlowColor: { value: new THREE.Color('#3a2420') },
      uFloorColor: { value: new THREE.Color('#0b0f1a') },
      uGlowDir: { value: new THREE.Vector3(-0.35, 0.08, -0.93).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uGlowColor;
      uniform vec3 uFloorColor;
      uniform vec3 uGlowDir;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;

        // Smooth seamless cyclorama gradient with zero hard horizon seam
        vec3 col = mix(uFloorColor, uMidColor, smoothstep(-0.18, 0.14, h));
        col = mix(col, uTopColor, smoothstep(0.14, 0.72, h));

        // Subtle warm sodium-dusk studio backlight glow behind the car
        float backGlow = pow(max(dot(d, uGlowDir), 0.0), 4.0) * smoothstep(-0.1, 0.35, h + 0.15);
        col += uGlowColor * backGlow * 1.15;

        // Subtle cold-cyan rim accent on opposite studio wall
        float cyanGlow = pow(max(dot(d, normalize(vec3(0.6, 0.12, -0.78))), 0.0), 6.0);
        col += vec3(0.05, 0.14, 0.22) * cyanGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Lightweight 3D Studio & Dusk Intro scene (reuses CarModel; track is NOT rendered here).
 *   - Intro: slow dramatic camera push toward the car at dusk
 *   - Showcase: car centered vertically in full-bleed studio with draggable turntable
 */
export function CarShowcaseScene({ onShadersWarmed }: CarShowcaseSceneProps) {
  const { gl, scene, camera } = useThree();
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const playerPaint = useGameStore((s) => s.playerPaint);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);

  const turntableRef = useRef<THREE.Group | null>(null);
  const yawRef = useRef(0.62);
  const velYawRef = useRef(0);
  const isDraggingRef = useRef(false);
  const activePointerId = useRef<number | null>(null);
  const lastClientX = useRef(0);
  const introElapsedRef = useRef(0);
  const warmedRef = useRef(false);

  const backdropMat = useMemo(() => createStudioBackdropMaterial(), []);

  useEffect(() => {
    return () => {
      backdropMat.dispose();
    };
  }, [backdropMat]);

  // Compile shaders once while loading screen is up so first frame never stutters
  useEffect(() => {
    if (warmedRef.current) return;
    const id = window.setTimeout(() => {
      try {
        gl.compile(scene, camera);
      } catch {
        // Ignore if context lost
      }
      warmedRef.current = true;
      onShadersWarmed();
    }, 120);
    return () => window.clearTimeout(id);
  }, [gl, scene, camera, onShadersWarmed]);

  useEffect(() => {
    if (sessionPhase === 'intro') {
      introElapsedRef.current = 0;
      yawRef.current = 0.48;
    }
  }, [sessionPhase]);

  // Mouse & Touch drag rotation on the WebGL canvas during Showcase
  useEffect(() => {
    if (sessionPhase !== 'showcase') {
      isDraggingRef.current = false;
      activePointerId.current = null;
      return;
    }

    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      if (activePointerId.current !== null) return;
      activePointerId.current = e.pointerId;
      isDraggingRef.current = true;
      lastClientX.current = e.clientX;
      velYawRef.current = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (!isDraggingRef.current || e.pointerId !== activePointerId.current) return;
      const dx = e.clientX - lastClientX.current;
      lastClientX.current = e.clientX;
      const deltaYaw = dx * 0.0085;
      yawRef.current += deltaYaw;
      velYawRef.current = deltaYaw * 30;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId.current) return;
      isDraggingRef.current = false;
      activePointerId.current = null;
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gl.domElement, sessionPhase]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const phase = useGameStore.getState().sessionPhase;

    if (phase === 'intro') {
      if (audioUnlocked) {
        introElapsedRef.current = Math.min(4.2, introElapsedRef.current + dt);
      }
      const t = Math.min(1, introElapsedRef.current / 4.0);
      const ease = 1 - Math.pow(1 - t, 3);

      _camPos.set(
        THREE.MathUtils.lerp(4.8, 0.2, ease),
        THREE.MathUtils.lerp(1.25, 1.32, ease),
        THREE.MathUtils.lerp(9.2, 5.5, ease)
      );
      camera.position.copy(_camPos);
      _camTarget.set(0, 0.72, 0);
      camera.lookAt(_camTarget);

      if (turntableRef.current) {
        yawRef.current += dt * 0.14;
        turntableRef.current.rotation.y = yawRef.current;
      }
    } else {
      // Showcase camera: hero car centered dead-center vertically in the full-bleed studio
      const isCompact = window.innerWidth < 800;
      const dist = isCompact ? 6.0 : 5.45;
      _camPos.set(0.0, 1.32, dist);
      camera.position.lerp(_camPos, 1 - Math.exp(-6 * dt));
      _camTarget.set(0, 0.72, 0);
      camera.lookAt(_camTarget);

      if (turntableRef.current) {
        if (!isDraggingRef.current) {
          if (Math.abs(velYawRef.current) > 0.02) {
            yawRef.current += velYawRef.current * dt;
            velYawRef.current *= Math.exp(-5 * dt);
          } else {
            yawRef.current += dt * 0.22;
          }
        }
        turntableRef.current.rotation.y = yawRef.current;
      }
    }

    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - 42) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, 42, 1 - Math.exp(-8 * dt));
      camera.updateProjectionMatrix();
    }
  });

  return (
    <group>
      {/* Seamless studio infinity dome — fills 100% of screen with no hard horizon edge */}
      <color attach="background" args={['#0d1424']} />
      <fog attach="fog" args={['#101728', 10, 34]} />

      <mesh material={backdropMat}>
        <sphereGeometry args={[48, 32, 24]} />
      </mesh>

      {/* Studio key + warm sodium-orange dusk rim + subtle cold-cyan fill */}
      <hemisphereLight args={['#52658f', '#101522', 1.15]} />
      <directionalLight
        position={[5, 8, 6]}
        intensity={2.6}
        color="#f2f6ff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
      />
      {/* Warm sodium-orange sunset rim light */}
      <directionalLight position={[-7, 3.4, -5]} intensity={3.4} color="#ff8e42" />
      {/* Subtle cold-cyan edge fill */}
      <pointLight position={[5.5, 2.4, -3.5]} intensity={16} distance={20} color="#38bdf8" />
      {/* Overhead brass-warm studio softbox accent */}
      <pointLight position={[0, 4.6, 1.2]} intensity={12} distance={16} color="#ffdcb0" />

      {/* Wide dark reflective studio floor fading smoothly into studio fog */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[44, 64]} />
        <meshStandardMaterial color="#101522" roughness={0.24} metalness={0.76} />
      </mesh>

      {/* Turntable platform & glowing sodium/cyan accent rings */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <cylinderGeometry args={[3.15, 3.35, 0.03, 48]} />
        <meshStandardMaterial color="#171e2e" roughness={0.3} metalness={0.65} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
        <ringGeometry args={[3.06, 3.16, 64]} />
        <meshStandardMaterial
          color="#f97316"
          emissive="#f97316"
          emissiveIntensity={1.6}
          roughness={0.3}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
        <ringGeometry args={[3.65, 3.7, 64]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={0.85}
          roughness={0.3}
        />
      </mesh>

      {/* Hero Car Model (reuses exact car.glb + chosen playerPaint) */}
      <group ref={turntableRef} position={[0, 0.83, 0]}>
        <Suspense fallback={null}>
          <CarModel paintColor={playerPaint} />
        </Suspense>
      </group>
    </group>
  );
}
