'use client';

import { createAnimation, BlendFrame } from '@/lib/avatarConverter';
import blinkData from '@/lib/blendDataBlink.json';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const TTS_HOST = process.env.NEXT_PUBLIC_TTS_URL || 'http://localhost:3002';

export interface AvatarCanvasProps {
  speak: boolean;
  setSpeak: (v: boolean) => void;
  speakText: string;
  voice: string;
  setAudioSource: (src: string | null) => void;
  playing: boolean;
}

interface SceneState {
  mixer: THREE.AnimationMixer;
  morphBody: Record<string, number> | null;
  morphTeeth: Record<string, number> | null;
  bodyMesh: THREE.Mesh | null;
  renderer: THREE.WebGLRenderer;
  blinkAction: THREE.AnimationAction | null;
}

export default function AvatarCanvas({
  speak, setSpeak, speakText, voice, setAudioSource, playing,
}: AvatarCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SceneState | null>(null);
  const playingRef = useRef(playing);
  // true when the current speech clip has blendData — suppresses fallback jaw
  const hasBlendDataRef = useRef(false);

  useEffect(() => { playingRef.current = playing; }, [playing]);

  // ── One-time Three.js scene setup ─────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let disposed = false;
    let headBone: THREE.Object3D | null = null;
    let camera: THREE.PerspectiveCamera;
    let renderer: THREE.WebGLRenderer;

    (async () => {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js' as any);
      const { FBXLoader }  = await import('three/addons/loaders/FBXLoader.js' as any);
      const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js' as any);
      if (disposed) return;

      // ── Renderer ──────────────────────────────────────────────────────────
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = true;

      const syncSize = () => {
        const w = canvas.clientWidth || 400;
        const h = canvas.clientHeight || 380;
        // false = don't override canvas style via setAttribute
        renderer.setSize(w, h, false);
        if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
      };
      syncSize();
      const ro = new ResizeObserver(syncSize);
      ro.observe(canvas);

      // ── Scene ─────────────────────────────────────────────────────────────
      const scene = new THREE.Scene();

      // ── Perspective camera — tight face frame, looking straight on ────────
      const w = canvas.clientWidth || 400;
      const h = canvas.clientHeight || 380;
      // Portrait shot: shoulders → hair bun. FOV=34 at z=1.1 shows ~65cm vertical range.
      camera = new THREE.PerspectiveCamera(34, w / h, 0.01, 100);
      camera.position.set(0, 1.62, 1.1);
      camera.lookAt(0, 1.57, 0);

      // ── HDR environment ───────────────────────────────────────────────────
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const hdr: THREE.DataTexture = await new Promise((res, rej) =>
          (new RGBELoader()).load('/avatar/images/photo_studio_loft_hall_1k.hdr', res, undefined, rej)
        );
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        hdr.dispose(); pmrem.dispose();
      } catch { /* HDR optional */ }

      // Warm key light from slightly above-left (beauty lighting)
      const keyLight = new THREE.DirectionalLight(0xfff8f2, 1.4);
      keyLight.position.set(-0.4, 2.2, 2);
      keyLight.castShadow = true;
      scene.add(keyLight);
      // Cool fill from opposite side for depth
      const fillLight = new THREE.DirectionalLight(0xd0e8ff, 0.45);
      fillLight.position.set(1.2, 0.5, 0.5);
      scene.add(fillLight);
      // Soft back-rim for hair separation
      const rimLight = new THREE.DirectionalLight(0xffeedd, 0.3);
      rimLight.position.set(0, 1, -2);
      scene.add(rimLight);
      scene.add(new THREE.AmbientLight(0xfff5ee, 0.55));

      // ── Background ────────────────────────────────────────────────────────
      try {
        const bgTex: THREE.Texture = await new Promise((res, rej) =>
          new THREE.TextureLoader().load('/avatar/images/background.jpg', res, undefined, rej)
        );
        bgTex.colorSpace = THREE.SRGBColorSpace;
        const bg = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ map: bgTex }),
        );
        // Far enough back, large enough to fill the FOV
        bg.position.set(0, 1.58, -1.8);
        bg.scale.set(2.6, 2.6, 1);
        scene.add(bg);
      } catch { /* no background */ }

      // ── Textures ──────────────────────────────────────────────────────────
      const tl = new THREE.TextureLoader();
      const tex = (p: string): Promise<THREE.Texture> =>
        new Promise((res, rej) => tl.load(p, res, undefined, rej));

      let bodyTex: THREE.Texture | undefined, eyesTex: THREE.Texture | undefined,
        teethTex: THREE.Texture | undefined, bodyRoughTex: THREE.Texture | undefined,
        bodyNormTex: THREE.Texture | undefined, teethNormTex: THREE.Texture | undefined,
        hairTex: THREE.Texture | undefined, tshirtDiffTex: THREE.Texture | undefined,
        tshirtNormTex: THREE.Texture | undefined, tshirtRoughTex: THREE.Texture | undefined,
        hairAlphaTex: THREE.Texture | undefined, hairNormTex: THREE.Texture | undefined,
        hairRoughTex: THREE.Texture | undefined;

      try {
        [bodyTex, eyesTex, teethTex,, bodyRoughTex, bodyNormTex, teethNormTex, hairTex,
          tshirtDiffTex, tshirtNormTex, tshirtRoughTex, hairAlphaTex, hairNormTex, hairRoughTex] =
          await Promise.all([
            tex('/avatar/images/body.webp'),    tex('/avatar/images/eyes.webp'),
            tex('/avatar/images/teeth_diffuse.webp'), tex('/avatar/images/body_specular.webp'),
            tex('/avatar/images/body_roughness.webp'), tex('/avatar/images/body_normal.webp'),
            tex('/avatar/images/teeth_normal.webp'),  tex('/avatar/images/h_color.webp'),
            tex('/avatar/images/tshirt_diffuse.webp'), tex('/avatar/images/tshirt_normal.webp'),
            tex('/avatar/images/tshirt_roughness.webp'), tex('/avatar/images/h_alpha.webp'),
            tex('/avatar/images/h_normal.webp'), tex('/avatar/images/h_roughness.webp'),
          ]);

        ([bodyTex!, eyesTex!, teethTex!, bodyRoughTex!, tshirtDiffTex!,
          tshirtRoughTex!, hairAlphaTex!, hairNormTex!, hairRoughTex!] as THREE.Texture[])
          .filter(Boolean)
          .forEach(t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; });

        ([bodyNormTex!, tshirtNormTex!, teethNormTex!, hairNormTex!] as THREE.Texture[])
          .filter(Boolean)
          .forEach(t => { t.colorSpace = THREE.LinearSRGBColorSpace; t.flipY = false; });
      } catch { /* textures optional */ }

      // ── GLTF model ────────────────────────────────────────────────────────
      let morphBody: Record<string, number> | null = null;
      let morphTeeth: Record<string, number> | null = null;
      let bodyMesh: THREE.Mesh | null = null;

      const gltf: any = await new Promise((res, rej) =>
        (new GLTFLoader()).load('/avatar/model.glb', res, undefined, rej)
      );
      if (disposed) return;

      gltf.scene.traverse((node: any) => {
        if (!['Mesh', 'LineSegments', 'SkinnedMesh'].includes(node.type)) return;
        node.castShadow = true; node.receiveShadow = true; node.frustumCulled = false;

        if (node.name.includes('Body')) {
          node.material = new THREE.MeshPhysicalMaterial({
            map: bodyTex,
            roughness: 1.5,
            roughnessMap: bodyRoughTex,
            normalMap: bodyNormTex,
            normalScale: new THREE.Vector2(0.5, 0.5),
            envMapIntensity: 1.0,
          });
          morphBody = node.morphTargetDictionary;
          bodyMesh = node;
        }
        if (node.name.includes('Eyes'))
          node.material = new THREE.MeshStandardMaterial({
            map: eyesTex, roughness: 0.05, envMapIntensity: 1.0,
          });
        if (node.name.includes('Brows')) {
          // Show brows with soft dark colour
          node.material = new THREE.LineBasicMaterial({ color: 0x1a0a2e, opacity: 0.8, transparent: true });
          node.visible = true;
        }
        if (node.name.includes('Teeth'))
          node.material = new THREE.MeshStandardMaterial({
            map: teethTex, roughness: 0.1, normalMap: teethNormTex, envMapIntensity: 0.8,
          });
        if (node.name.includes('Hair'))
          node.material = new THREE.MeshStandardMaterial({
            map: hairTex, alphaMap: hairAlphaTex, normalMap: hairNormTex,
            roughnessMap: hairRoughTex, transparent: true, depthWrite: false,
            side: THREE.DoubleSide,
            // Warm dark-brown tint — feminine hair
            color: new THREE.Color(0x1c0d0d),
            envMapIntensity: 0.5,
          });
        if (node.name.includes('TSHIRT'))
          node.material = new THREE.MeshStandardMaterial({
            map: tshirtDiffTex, roughnessMap: tshirtRoughTex, normalMap: tshirtNormTex,
            color: new THREE.Color(0xffffff), envMapIntensity: 0.6,
          });
        if (node.name.includes('TeethLower'))
          morphTeeth = node.morphTargetDictionary;
      });

      // Find head bone so we can lock gaze toward camera each frame
      gltf.scene.traverse((node: any) => {
        if (node.isBone && node.name.toLowerCase() === 'head' && !headBone) headBone = node;
      });

      scene.add(gltf.scene);

      // ── Animation mixer ───────────────────────────────────────────────────
      const mixer = new THREE.AnimationMixer(gltf.scene);

      // Idle FBX — keep ONLY spine for subtle breathing sway.
      // Head/Neck tracks are excluded so the face always looks at the camera.
      try {
        const fbx: any = await new Promise((res, rej) =>
          (new FBXLoader()).load('/avatar/idle.fbx', res, undefined, rej)
        );
        const idleAnim = fbx.animations[0];
        if (idleAnim) {
          idleAnim.tracks = idleAnim.tracks
            .filter((t: any) => /spine2/i.test(t.name))
            .map((t: any) => { t.name = 'spine2.quaternion'; return t; });
          if (idleAnim.tracks.length > 0) mixer.clipAction(idleAnim).play();
        }
      } catch { /* no idle — static is fine */ }

      // Blink
      let blinkAction: THREE.AnimationAction | null = null;
      if (morphBody) {
        const blinkClip = createAnimation(blinkData as BlendFrame[], morphBody, 'HG_Body');
        if (blinkClip) { blinkAction = mixer.clipAction(blinkClip); blinkAction.play(); }
      }

      sceneRef.current = { mixer, morphBody, morphTeeth, bodyMesh, renderer, blinkAction };

      // ── Render loop ───────────────────────────────────────────────────────
      const clock = new THREE.Clock();
      const render = () => {
        if (disposed) return;
        rafId = requestAnimationFrame(render);
        const delta = clock.getDelta();
        mixer.update(delta);

        // Gentle life: very slight head bob so the avatar doesn't look frozen.
        // Rotations are tiny — the face stays locked on the camera.
        if (headBone) {
          const t = clock.elapsedTime;
          (headBone as any).rotation.y = Math.sin(t * 0.33) * 0.012;
          (headBone as any).rotation.x = Math.sin(t * 0.25) * 0.007 - 0.025;
        }

        // Fallback jaw only when audio is playing AND TTS gave no blendData
        const mesh = bodyMesh as any;
        if (mesh?.morphTargetDictionary && playingRef.current && !hasBlendDataRef.current) {
          const jawIdx = mesh.morphTargetDictionary.jawOpen ?? mesh.morphTargetDictionary.viseme_aa;
          if (jawIdx !== undefined) {
            const t = clock.elapsedTime;
            mesh.morphTargetInfluences[jawIdx] = Math.max(0,
              Math.sin(t * 10) * 0.18 + 0.18 + Math.sin(t * 18) * 0.10
            );
          }
        }

        renderer.render(scene, camera);
      };
      render();

      return () => { ro.disconnect(); };
    })().catch(err => console.error('[AvatarCanvas]', err));

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      sceneRef.current?.renderer.dispose();
      sceneRef.current = null;
    };
  }, []); // eslint-disable-line

  // ── TTS: browser speech (instant) + Azure lip sync in parallel ────────────
  useEffect(() => {
    if (!speak) return;
    const scene       = sceneRef.current;
    const mixer       = scene?.mixer       ?? null;
    const morphBody   = scene?.morphBody   ?? null;
    const morphTeeth  = scene?.morphTeeth  ?? null;
    const blinkAction = scene?.blinkAction ?? null;

    blinkAction?.stop();
    hasBlendDataRef.current = false;

    let browserOk    = false;
    let speechStartMs = 0;
    let speakTimer:   ReturnType<typeof setTimeout> | null = null;

    // ── Step 1: Web Speech API ───────────────────────────────────────────
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const ss = window.speechSynthesis;

      const utter = new SpeechSynthesisUtterance(speakText);
      utter.rate  = 1.15;
      utter.pitch = 1.05;
      utter.lang  = voice.startsWith('ur-') ? 'ur-PK' : 'en-US';

      // Pick best system voice
      const applyVoice = () => {
        const all = ss.getVoices();
        const chosen = voice.startsWith('ur-')
          ? (all.find(v => v.lang.startsWith('ur')) ??
             all.find(v => v.lang.startsWith('en') && /jenny|zira|samantha|karen|aria|emma|hazel/i.test(v.name)) ??
             all.find(v => v.lang.startsWith('en-US')) ?? null)
          : (all.find(v => v.lang.startsWith('en') && /jenny|zira|samantha|karen|aria|emma|hazel/i.test(v.name)) ??
             all.find(v => v.lang.startsWith('en-US')) ?? null);
        if (chosen) utter.voice = chosen;
      };
      if (ss.getVoices().length > 0) applyVoice();
      else ss.addEventListener('voiceschanged', applyVoice, { once: true });

      utter.onstart = () => {
        browserOk     = true;
        speechStartMs = Date.now();
        setAudioSource('__browser__');
      };
      utter.onend   = () => { setSpeak(false); setAudioSource(null); };
      utter.onerror = () => {
        blinkAction?.reset().play();
        setSpeak(false);
        setAudioSource(null);
      };

      // Chrome bug: calling cancel() then speak() immediately drops the utterance silently.
      // Fix: only cancel if currently speaking, then resume (Chrome auto-pauses) + 80ms delay.
      if (ss.speaking) ss.cancel();
      ss.resume();
      speakTimer = setTimeout(() => ss.speak(utter), 80);
    }

    // ── Step 2: Azure in background — lip sync blend data (+ audio fallback) ─
    const ttAbort = new AbortController();
    const ttTimer = setTimeout(() => ttAbort.abort(), 9000);

    fetch(`${TTS_HOST}/talk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: speakText, voice }),
      signal: ttAbort.signal,
    })
      .then(r => r.json())
      .then(data => {
        clearTimeout(ttTimer);
        if (!browserOk) setAudioSource(TTS_HOST + data.filename);

        if (data.blendData?.length > 0 && morphBody && mixer) {
          // Offset animation to current audio position so mouth stays in sync
          const elapsed = browserOk && speechStartMs > 0
            ? (Date.now() - speechStartMs) / 1000
            : 0;

          hasBlendDataRef.current = true;
          const c1 = createAnimation(data.blendData as BlendFrame[], morphBody, 'HG_Body');
          const c2 = morphTeeth
            ? createAnimation(data.blendData as BlendFrame[], morphTeeth, 'HG_TeethLower')
            : null;
          [c1, c2].filter(Boolean).forEach(clip => {
            if (elapsed >= clip!.duration) return; // speech already done, skip
            const action = mixer!.clipAction(clip!);
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
            action.reset();
            action.play();
            if (elapsed > 0) action.time = elapsed;
          });
        }
      })
      .catch(() => { clearTimeout(ttTimer); });

    return () => {
      if (speakTimer) clearTimeout(speakTimer);
      window.speechSynthesis?.cancel();
      ttAbort.abort();
    };
  }, [speak, speakText]); // eslint-disable-line

  // Resume blink after speaking ends
  useEffect(() => {
    if (!speak) {
      hasBlendDataRef.current = false;
      sceneRef.current?.blinkAction?.reset().play();
    }
  }, [speak]);

  return <canvas ref={canvasRef} className="block w-full h-full" />;
}
