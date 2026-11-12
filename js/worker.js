/* Worker de IA: cada mensagem traz só a mão do assento e o registro público. */
importScripts('core.js?v=10', 'ai.js?v=10');
self.onmessage = (e) => {
  const { id, cmd, payload } = e.data;
  try {
    const out = cmd === 'beliefs' ? self.D2.ai.beliefs(payload) : self.D2.ai.decide(payload);
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
