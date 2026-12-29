import { clamp } from './battle.ts'

// Radial dead zone avoids drifting near center, even on a diagonal.
export function steering(x: number, y: number, sensitivity: number) {
  const distance = Math.hypot(x, y)
  if (distance <= 0.09) return { x: 0, y: 0 }
  const t = clamp((distance - 0.09) / 0.91, 0, 1)
  const gain = clamp((0.44 * t + 0.56 * t * t) * sensitivity, 0, 1) / distance
  return { x: x * gain, y: y * gain }
}
