/**
 * The host motion tokens in style.css, copied for motion computed in JavaScript: scene glides and the timers that clear
 * chart motion once its CSS animation is done. test/motion-tokens.test.mjs fails if a copy drifts from its token, so
 * change both together.
 */

/** --hv3-dur-move */
export const moveDuration = 280
/** --hv3-dur-travel: a travelling device (a moving blind) glides this long between reports (HAK-350). */
export const travelDuration = 1000
/** --hv3-dur-reveal */
export const revealDuration = 600
/** --hv3-ease-in-out */
export const easeInOutCurve = [0.77, 0, 0.175, 1] as const
