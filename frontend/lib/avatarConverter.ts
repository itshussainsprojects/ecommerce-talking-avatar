import { AnimationClip, NumberKeyframeTrack } from 'three';

const FPS = 60;

export interface BlendFrame {
  time: number;
  blendshapes: Record<string, number>;
}

function modifiedKey(key: string): string {
  const eyeLookKeys = [
    'eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookInLeft', 'eyeLookInRight',
    'eyeLookOutLeft', 'eyeLookOutRight', 'eyeLookUpLeft', 'eyeLookUpRight',
  ];
  if (eyeLookKeys.includes(key)) return key;
  if (key.endsWith('Right')) return key.replace('Right', '_R');
  if (key.endsWith('Left')) return key.replace('Left', '_L');
  return key;
}

export function createAnimation(
  recordedData: BlendFrame[],
  morphTargetDictionary: Record<string, number>,
  bodyPart: string
): AnimationClip | null {
  if (!recordedData || recordedData.length === 0) return null;

  const numTargets = Object.keys(morphTargetDictionary).length;
  const animArrays: number[][] = Array.from({ length: numTargets }, () => []);
  const times: number[] = [];
  let frame = 0;

  for (const d of recordedData) {
    for (const [key, value] of Object.entries(d.blendshapes)) {
      const mk = modifiedKey(key);
      if (!(mk in morphTargetDictionary)) continue;
      let v = value;
      if (key === 'mouthShrugUpper') v += 0.4;
      animArrays[morphTargetDictionary[mk]].push(v);
    }
    times.push(frame / FPS);
    frame++;
  }

  const tracks: NumberKeyframeTrack[] = [];
  for (const [key] of Object.entries(recordedData[0].blendshapes)) {
    const mk = modifiedKey(key);
    if (!(mk in morphTargetDictionary)) continue;
    const i = morphTargetDictionary[mk];
    if (animArrays[i].length === times.length) {
      tracks.push(
        new NumberKeyframeTrack(
          `${bodyPart}.morphTargetInfluences[${i}]`,
          times,
          animArrays[i]
        )
      );
    }
  }

  return new AnimationClip('avatar-lip-sync', -1, tracks);
}
