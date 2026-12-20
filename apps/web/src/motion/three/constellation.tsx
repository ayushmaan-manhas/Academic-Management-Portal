import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  NormalBlending,
  ShaderMaterial,
  type Group,
} from 'three';
import { buildShapes, SHAPE_NAMES } from './constellation-shapes.ts';

// The hero's "knowledge constellation": a cloud of glowing particles that keeps forming
// subject symbols (π, an atom, a DNA helix, ∑, an open book).
//
// How it works, in short:
// - Every particle has a place in each shape. The graphics card (GPU) is given two of
//   those places, "from" and "to", plus one number, the progress. A tiny program that
//   runs on the GPU for every particle (a "vertex shader") mixes the two. So morphing
//   thousands of particles costs the page's own JavaScript almost nothing.
// - React Three Fiber lets us describe a three.js scene as React components. `useFrame`
//   runs a function before each frame is drawn.
//
// This file pulls in three.js, which is large. It is loaded lazily, only on devices that
// can run it smoothly, and never under reduced motion (see pages/public/home/hero-scene.tsx).

const HOLD_SECONDS = 3.4;
const MORPH_SECONDS = 2;

const vertexShader = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute float aSeed;
  uniform float uProgress;
  uniform float uTime;
  uniform float uScatter;
  uniform float uSize;
  varying float vSeed;
  varying float vFade;

  void main() {
    // Each particle leaves a little earlier or later than its neighbours.
    float p = clamp(uProgress * 1.6 - aSeed * 0.6, 0.0, 1.0);
    p = p * p * (3.0 - 2.0 * p);
    vec3 pos = mix(aFrom, aTo, p);

    // A direction that belongs to this particle alone.
    vec3 dir = normalize(vec3(sin(aSeed * 91.7), cos(aSeed * 37.3), sin(aSeed * 53.1)));
    // Half way through a morph the cloud swells, then settles into the new shape.
    pos += dir * sin(p * 3.14159) * 0.32;
    // A slow drift, so a finished shape still feels alive.
    pos += 0.022 * vec3(
      sin(uTime * 0.9 + aSeed * 40.0),
      cos(uTime * 0.7 + aSeed * 31.0),
      sin(uTime * 0.5 + aSeed * 17.0)
    );
    // Scrolling down the page blows the cloud apart.
    pos += dir * uScatter * (1.4 + aSeed * 2.6);

    vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = uSize * (0.55 + aSeed * 0.95) / -viewPosition.z;
    vSeed = aSeed;
    vFade = 1.0 - uScatter;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorAccent;
  uniform float uOpacity;
  varying float vSeed;
  varying float vFade;

  void main() {
    // Each particle is drawn as a soft round dot.
    float glow = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
    vec3 color = vSeed < 0.1 ? uColorAccent : mix(uColorA, uColorB, fract(vSeed * 7.0));
    gl_FragColor = vec4(color, glow * uOpacity * vFade);
  }
`;

interface Palette {
  a: string;
  b: string;
  accent: string;
  dark: boolean;
}

// The colours come from the theme tokens, so the scene follows the light and dark themes.
function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  const token = (name: string): string => styles.getPropertyValue(name).trim();
  return {
    a: token('--color-brand'),
    b: token('--color-aurora-to'),
    accent: token('--color-leaf-ink'),
    dark: document.documentElement.dataset.theme !== 'light',
  };
}

function usePalette(): Palette {
  const [palette, setPalette] = useState(readPalette);
  useEffect(() => {
    const observer = new MutationObserver(() => setPalette(readPalette()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return palette;
}

interface ParticlesProps {
  count: number;
  palette: Palette;
}

function Particles({ count, palette }: ParticlesProps) {
  const group = useRef<Group>(null);
  // Where the pointer (or the phone's tilt) wants the cloud to turn: -1 to 1 each way.
  const aim = useRef({ x: 0, y: 0 });
  const clock = useRef<{ phase: 'hold' | 'morph'; elapsed: number; shape: number }>({
    phase: 'hold',
    elapsed: 0,
    shape: 0,
  });

  const { geometry, material, shapes } = useMemo(() => {
    const built = buildShapes(count);
    const ordered = SHAPE_NAMES.map((name) => built[name]);
    const first = ordered[0] as Float32Array;
    const second = ordered[1] as Float32Array;

    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i += 1) seeds[i] = (i * 0.61803398875) % 1;

    const made = new BufferGeometry();
    // three.js wants a "position" attribute, though the shader works from aFrom and aTo.
    made.setAttribute('position', new BufferAttribute(first.slice(), 3));
    made.setAttribute('aFrom', new BufferAttribute(first.slice(), 3));
    made.setAttribute('aTo', new BufferAttribute(second.slice(), 3));
    made.setAttribute('aSeed', new BufferAttribute(seeds, 1));

    const shader = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uScatter: { value: 0 },
        uSize: { value: 60 },
        uOpacity: { value: 1 },
        uColorA: { value: new Color() },
        uColorB: { value: new Color() },
        uColorAccent: { value: new Color() },
      },
    });
    return { geometry: made, material: shader, shapes: ordered };
  }, [count]);

  // Free the GPU memory when the scene goes away.
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useEffect(() => {
    const uniforms = material.uniforms;
    (uniforms.uColorA?.value as Color).set(palette.a);
    (uniforms.uColorB?.value as Color).set(palette.b);
    (uniforms.uColorAccent?.value as Color).set(palette.accent);
    // Glowing dots add their light together on a dark page. On a light page that would
    // wash out to white, so there they are drawn as plain, slightly stronger dots.
    material.blending = palette.dark ? AdditiveBlending : NormalBlending;
    if (uniforms.uOpacity) uniforms.uOpacity.value = palette.dark ? 0.85 : 0.7;
    material.needsUpdate = true;
  }, [material, palette]);

  useEffect(() => {
    const onPointer = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      aim.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      aim.current.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    // On a phone, tilting the device turns the cloud. Browsers that ask permission for
    // motion sensors simply never send this event, and the cloud keeps its slow sway.
    const onTilt = (event: DeviceOrientationEvent): void => {
      if (event.gamma === null || event.beta === null) return;
      aim.current.x = Math.max(-1, Math.min(1, event.gamma / 35));
      aim.current.y = Math.max(-1, Math.min(1, (event.beta - 45) / 35));
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('deviceorientation', onTilt, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);

  useFrame((state, delta) => {
    const uniforms = material.uniforms;
    // A long pause (a hidden tab, say) must not fast-forward the animation.
    const step = Math.min(delta, 0.1);
    const now = clock.current;
    now.elapsed += step;

    if (now.phase === 'hold' && now.elapsed >= HOLD_SECONDS) {
      now.phase = 'morph';
      now.elapsed = 0;
    } else if (now.phase === 'morph' && now.elapsed >= MORPH_SECONDS) {
      // The morph is over: what was "to" becomes "from", and the next shape is queued.
      now.phase = 'hold';
      now.elapsed = 0;
      now.shape = (now.shape + 1) % shapes.length;
      const from = geometry.getAttribute('aFrom') as BufferAttribute;
      const to = geometry.getAttribute('aTo') as BufferAttribute;
      (from.array as Float32Array).set(shapes[now.shape] as Float32Array);
      (to.array as Float32Array).set(shapes[(now.shape + 1) % shapes.length] as Float32Array);
      from.needsUpdate = true;
      to.needsUpdate = true;
    }

    if (uniforms.uProgress) {
      uniforms.uProgress.value = now.phase === 'morph' ? now.elapsed / MORPH_SECONDS : 0;
    }
    if (uniforms.uTime) uniforms.uTime.value = state.clock.elapsedTime;
    if (uniforms.uScatter) {
      const target = Math.min(1, window.scrollY / (window.innerHeight * 0.75));
      uniforms.uScatter.value += (target - (uniforms.uScatter.value as number)) * 0.12;
    }
    // The dots are sized for a 720 px tall canvas; keep them in proportion on others.
    if (uniforms.uSize) uniforms.uSize.value = 0.05 * state.size.height * state.viewport.dpr;

    const cloud = group.current;
    if (cloud) {
      const sway = Math.sin(state.clock.elapsedTime * 0.25) * 0.16;
      cloud.rotation.y += (aim.current.x * 0.4 + sway - cloud.rotation.y) * 0.05;
      cloud.rotation.x += (aim.current.y * 0.22 - cloud.rotation.x) * 0.05;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}

interface ConstellationProps {
  // Fewer particles on phones.
  count: number;
  // Stops drawing while the hero is off screen.
  active: boolean;
  onReady: () => void;
}

export default function Constellation({ count, active, onReady }: ConstellationProps) {
  const palette = usePalette();
  return (
    <Canvas
      // The scene is decoration: the headline beside it says what the page is about.
      aria-hidden="true"
      camera={{ position: [0, 0, 5], fov: 40 }}
      dpr={[1, 1.5]}
      frameloop={active ? 'always' : 'never'}
      gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
      onCreated={onReady}
      style={{ pointerEvents: 'none' }}
    >
      <Particles count={count} palette={palette} />
    </Canvas>
  );
}
