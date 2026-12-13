/** Abre o drawer do Azy Agent com um prompt inicial, sem acoplar as telas ao componente. */
export function openAssistantWithPrompt(prompt: string): void {
  window.dispatchEvent(new CustomEvent('azyboard:assistant-open', { detail: { prompt } }))
}
