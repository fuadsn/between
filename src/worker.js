import { recount } from "./archive.js";

// WebKit can deny Blob reads inside a blob: worker on a file: page.
function readFallback() {
  return new Promise(resolve => {
    self.onmessage = event => resolve(event.data);
    self.postMessage({ readFile: true });
  });
}

// A local File is structured-cloned into this worker; no data leaves the device.
self.onmessage = async ({ data: file }) => {
  try {
    const counts = await recount(file, progress => self.postMessage({ progress }), readFallback);
    self.postMessage({ counts });
  } catch (error) {
    self.postMessage({ error: error.message || "Can’t read this archive." });
  }
};
