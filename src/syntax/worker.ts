import { analyzeSource } from './analyze.js';

self.onmessage = async ({ data: { text, coreURL, grammarURL, language } }) => {
  try {
    self.postMessage(await analyzeSource(text, coreURL, grammarURL, language));
  } catch {
    self.postMessage(null);
  }
};
