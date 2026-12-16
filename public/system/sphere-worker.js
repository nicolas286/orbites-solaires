import { SphereGeometry } from "../vendor/three.core.js";

// Transfer the original Three.js vertex data, including its pole UV offsets.
self.onmessage = ({ data: segments }) => {
  const mesh = new SphereGeometry(1, segments, segments / 2);
  const { position, normal, uv } = mesh.attributes;
  const arrays = [mesh.index.array, position.array, normal.array, uv.array];
  self.postMessage({ segments, arrays }, arrays.map((array) => array.buffer));
};
