/** Scroll only after the manuscript is taller than the editor box. */
export function scriptEditorOverflow(scrollHeight, clientHeight) {
  return Number(scrollHeight) > Number(clientHeight) + 1 ? 'auto' : 'hidden'
}
