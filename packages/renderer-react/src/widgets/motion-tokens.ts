/**
 * The host motion tokens in style.css, copied for motion computed in JavaScript: scene glides, page turns, rolling digits and the timers that clear
 * chart motion once its CSS animation is done. test/motion-tokens.test.mjs fails if a copy drifts from its token, so
 * change both together.
 */

/** --hw-dur-quick */
export const quickDuration = 150
/** --hw-dur-base: a digit's roll (HAK-702) */
export const baseDuration = 220
/** --hw-dur-move */
export const moveDuration = 280
/** A stroke that draws itself (`transition: 'draw'`). */
export const drawDuration = 480
/** --hw-dur-travel: a travelling device (a moving blind) glides this long between reports (HAK-350). */
export const travelDuration = 1000
/** --hw-dur-turn: a list's page turn (HAK-674) */
export const turnDuration = 420
/** --hw-dur-glyph: a glyph button that joins a drawn tile fades in (HAK-752, HAK-783) */
export const glyphDuration = 180
/** --hw-dur-resize: a tile glides to a new size (WidgetResize) */
export const resizeDuration = 520
/** --hw-dur-reveal */
export const revealDuration = 600
/** --hw-ease-out */
export const easeOutCurve = [0.23, 1, 0.32, 1] as const
/** --hw-ease-in-out */
export const easeInOutCurve = [0.77, 0, 0.175, 1] as const
