import { ChecksumError, recount } from "./archive.js";

// The document transfers the ZIP once. Only progress and aggregates go back.
self.onmessage = async ({ data: bytes }) => {
  try {
    const counts = await recount(bytes, progress => self.postMessage({ progress }));
    self.postMessage({ counts });
  } catch (error) {
    self.postMessage({ error: error instanceof ChecksumError ? "checksum" : "read" });
  }
};
