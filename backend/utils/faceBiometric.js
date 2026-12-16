const DEFAULT_FACE_THRESHOLD = 0.55;

/**
 * Parse and validate a 128-D face embedding descriptor.
 */
function parseDescriptor(raw) {
  if (!raw) return null;
  let arr = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(arr) || arr.length !== 128) return null;
  const nums = new Array(128);
  for (let i = 0; i < 128; i++) {
    const v = Number(arr[i]);
    if (!Number.isFinite(v)) return null;
    nums[i] = v;
  }
  return nums;
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Compare a live 128-D face descriptor against an enrolled descriptor.
 */
function compareFaceDescriptors(enrolledRaw, liveRaw, threshold = DEFAULT_FACE_THRESHOLD) {
  const enrolled = parseDescriptor(enrolledRaw);
  const live = parseDescriptor(liveRaw);
  if (!enrolled || !live) {
    return { valid: false, matched: false, distance: null, similarityPercent: 0, threshold };
  }
  const distance = Number(euclideanDistance(enrolled, live).toFixed(4));
  const matched = distance <= threshold;
  const similarityPercent = Math.max(0, Math.min(100, Math.round((1 - distance / 1.1) * 100)));
  return { valid: true, matched, distance, similarityPercent, threshold };
}

module.exports = {
  DEFAULT_FACE_THRESHOLD,
  parseDescriptor,
  euclideanDistance,
  compareFaceDescriptors,
};
