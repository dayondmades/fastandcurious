import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { useGameStore } from '../game/store';
import { TUNING } from '../game/tuning';
import { playerCarState } from '../car/carState';

/**
 * Combined single-pass Movie Grade shader:
 *   - Radial speed blur (high tier only, kicks in >70% top speed & during boost)
 *   - Chromatic aberration pulse (high tier only, boost start ignition pulse)
 *   - Dynamic speed vignette (medium & high tiers)
 *   - Warm golden-hour sunset colour grade & deeper contrast (all tiers)
 */
const MovieGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRadialBlur: { value: 0 },
    uVignette: { value: 0 },
    uChromatic: { value: 0 },
    uWarmth: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uRadialBlur;
    uniform float uVignette;
    uniform float uChromatic;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec3 col;

      // 1. Radial speed blur + boost-start chromatic aberration pulse (High tier)
      if (uRadialBlur > 0.001) {
        vec3 acc = vec3(0.0);
        float blurAmt = uRadialBlur * smoothstep(0.18, 0.72, dist);
        for (int i = 0; i < 6; i++) {
          float t = float(i) / 5.0;
          vec2 sampleUv = vUv - dir * blurAmt * t * 0.14;
          acc += texture2D(tDiffuse, clamp(sampleUv, 0.001, 0.999)).rgb;
        }
        col = acc / 6.0;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      if (uChromatic > 0.0002) {
        vec2 caOffset = dir * uChromatic;
        float r = texture2D(tDiffuse, clamp(vUv + caOffset, 0.001, 0.999)).r;
        float b = texture2D(tDiffuse, clamp(vUv - caOffset, 0.001, 0.999)).b;
        col.r = mix(col.r, r, 0.85);
        col.b = mix(col.b, b, 0.85);
      }

      // 2. Subtle warm golden-hour sunset colour grade (runs in linear HDR before OutputPass ACES + sRGB)
      if (uWarmth > 0.5) {
        col *= vec3(1.03, 1.0, 0.97);
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, 1.08);
      }

      // 3. Dynamic speed vignette (Medium & High tiers)
      if (uVignette > 0.001) {
        float vig = smoothstep(0.36, 0.92, dist);
        col *= 1.0 - vig * uVignette;
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function PostFx() {
  const { gl, scene, camera, size } = useThree();
  const qualityTier = useGameStore((s) => s.qualityTier);

  const pipeline = useMemo(() => {
    const composer = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.width * 0.5), Math.max(1, size.height * 0.5)),
      0.22, // subtle bloom strength (tail lights, flames, lamps & sun only)
      0.42, // tight radius so sky never washes out
      1.08 // high HDR threshold
    );
    const gradePass = new ShaderPass(MovieGradeShader);
    // OutputPass applies ACESFilmicToneMapping + linear-to-sRGB gamma encoding!
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(gradePass);
    composer.addPass(outputPass);

    return { composer, bloomPass, gradePass };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    pipeline.composer.setSize(size.width, size.height);
    pipeline.composer.setPixelRatio(gl.getPixelRatio());
    const bloomScale = qualityTier === 'low' ? 0.35 : qualityTier === 'medium' ? 0.5 : 0.75;
    pipeline.bloomPass.resolution.set(
      Math.max(1, Math.floor(size.width * bloomScale)),
      Math.max(1, Math.floor(size.height * bloomScale))
    );
  }, [pipeline, gl, size.width, size.height, qualityTier]);

  useEffect(() => {
    return () => {
      pipeline.composer.dispose();
    };
  }, [pipeline]);

  // Priority 1 takes over R3F's default render loop so EffectComposer draws the frame
  useFrame(() => {
    const tier = useGameStore.getState().qualityTier;
    const speedRatio = Math.min(1.25, playerCarState.speedMs / TUNING.engine.maxSpeedMs);

    // Subtle bloom boosts slightly during nitro
    pipeline.bloomPass.strength =
      (tier === 'low' ? 0.18 : 0.24) + (playerCarState.isBoosting ? 0.12 : 0);

    const uniforms = pipeline.gradePass.uniforms;
    // Low tier: bloom + warm grade only
    // Medium tier: bloom + dynamic speed vignette (+ speed lines overlay)
    // High tier: everything (radial speed blur + boost chromatic aberration pulse + vignette + warm grade)
    uniforms.uWarmth.value = 1.0;

    if (tier === 'low') {
      uniforms.uVignette.value = 0.0;
      uniforms.uRadialBlur.value = 0.0;
      uniforms.uChromatic.value = 0.0;
    } else if (tier === 'medium') {
      uniforms.uVignette.value =
        0.24 + Math.min(1, speedRatio) * 0.22 + (playerCarState.isBoosting ? 0.12 : 0);
      uniforms.uRadialBlur.value = 0.0;
      uniforms.uChromatic.value = 0.0;
    } else {
      uniforms.uVignette.value =
        0.26 + Math.min(1, speedRatio) * 0.26 + (playerCarState.isBoosting ? 0.14 : 0);
      // Radial speed blur kicks in above 70% top speed (~138 km/h) and spikes on boost
      const blurBase = speedRatio > 0.7 ? ((speedRatio - 0.7) / 0.55) * 0.52 : 0;
      uniforms.uRadialBlur.value =
        blurBase + (playerCarState.isBoosting ? 0.42 : 0) + playerCarState.boostPulse * 0.25;
      // Chromatic aberration pulse strictly at boost start
      uniforms.uChromatic.value = playerCarState.boostPulse * 0.016;
    }

    pipeline.composer.render();
  }, 1);

  return null;
}
