import * as faceapi from '@vladmandic/face-api';

let modelsPromise = null;

/**
 * Load lightweight face detection, 68-point tiny landmark, and 128-D recognition models once.
 */
export async function loadFaceModels() {
  if (!modelsPromise) {
    modelsPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
    ]).catch((err) => {
      modelsPromise = null;
      throw err;
    });
  }
  return modelsPromise;
}

/**
 * Detect a single face from a live HTMLVideoElement and extract its 128-D embedding.
 */
export async function extractFaceDescriptor(videoEl) {
  await loadFaceModels();
  const detection = await faceapi
    .detectSingleFace(
      videoEl,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 })
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!detection) return null;

  return {
    descriptor: Array.from(detection.descriptor, (v) => Number(v.toFixed(6))),
    score: Number((detection.detection?.score || 0).toFixed(2)),
  };
}
