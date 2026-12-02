import * as THREE from 'three';

/**
 * Generic loft (skinned cross-section) surface generator.
 *
 * The surface is sampled on a grid of `stations` (along the car, x) by `around`
 * (parameter u in [0, 1) around the section). Smooth normals are computed on the
 * full grid first, then each quad is routed into a "bucket" by `classify(x, u)`.
 * Because every bucket shares the same grid, separate panels (doors, hood, trunk)
 * match the body perfectly and stay seamless when closed.
 *
 * @returns {Map<string, THREE.BufferGeometry>}
 */
export function loft({ stations, around, section, classify, closed = true, insets = {} }) {
  const ni = stations.length;
  const nj = around.length;
  const P = new Float32Array(ni * nj * 3);
  const N = new Float32Array(ni * nj * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < ni; i++) {
    for (let j = 0; j < nj; j++) {
      section(stations[i], around[j], v);
      v.toArray(P, (i * nj + j) * 3);
    }
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dx = new THREE.Vector3();
  const du = new THREE.Vector3();
  const n = new THREE.Vector3();
  const get = (i, j, out) => out.fromArray(P, (i * nj + j) * 3);

  for (let i = 0; i < ni; i++) {
    for (let j = 0; j < nj; j++) {
      const ip = Math.min(i + 1, ni - 1);
      const im = Math.max(i - 1, 0);
      let jp = j + 1;
      let jm = j - 1;
      if (closed) {
        jp %= nj;
        jm = (jm + nj) % nj;
      } else {
        jp = Math.min(jp, nj - 1);
        jm = Math.max(jm, 0);
      }
      get(ip, j, a);
      get(im, j, b);
      dx.subVectors(a, b);
      // the end stations of a closed loft can collapse to a line (nose / tail):
      // take the around-direction from the neighbouring station there, or the
      // normals pinch into a visible crease
      const iu = closed && ni > 2 ? (i === 0 ? 1 : i === ni - 1 ? ni - 2 : i) : i;
      get(iu, jp, a);
      get(iu, jm, b);
      du.subVectors(a, b);
      n.crossVectors(dx, du);
      if (n.lengthSq() < 1e-12) n.set(Math.sign(stations[i]) || 1, 0, 0);
      n.normalize().toArray(N, (i * nj + j) * 3);
    }
  }

  const buckets = new Map();
  const jMax = closed ? nj : nj - 1;
  for (let i = 0; i < ni - 1; i++) {
    for (let j = 0; j < jMax; j++) {
      const j2 = (j + 1) % nj;
      const u0 = around[j];
      const u1 = j2 === 0 ? 1 : around[j2];
      const key = classify((stations[i] + stations[i + 1]) / 2, (u0 + u1) / 2);
      if (!key) continue;
      let bk = buckets.get(key);
      if (!bk) {
        bk = { p: [], n: [], uv: [] };
        buckets.set(key, bk);
      }
      const inset = insets[key] || 0;
      const quad = [
        [i, j, u0], [i + 1, j, u0], [i + 1, j2, u1],
        [i, j, u0], [i + 1, j2, u1], [i, j2, u1],
      ];
      for (const [ii, jj, uu] of quad) {
        const k = (ii * nj + jj) * 3;
        bk.p.push(P[k] - N[k] * inset, P[k + 1] - N[k + 1] * inset, P[k + 2] - N[k + 2] * inset);
        bk.n.push(N[k], N[k + 1], N[k + 2]);
        bk.uv.push(stations[ii], uu);
      }
    }
  }

  const out = new Map();
  for (const [key, bk] of buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bk.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bk.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2));
    g.computeBoundingSphere();
    out.set(key, g);
  }
  return out;
}
