// Mapillary detections come as base64 Mapbox Vector Tiles (one polygon layer in image coordinates).
// This is a tiny decoder that only answers: "which share of the image does this polygon cover?"
// (protobuf → layer extent + polygon rings → shoelace area / extent²). No dependencies.

function reader(buf) {
  let pos = 0;
  const varint = () => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = buf[pos++];
      result += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) return result;
      shift += 7;
    }
  };
  return {
    done: () => pos >= buf.length,
    varint,
    /** returns [field, wireType] */
    key: () => {
      const k = varint();
      return [Math.floor(k / 8), k & 7];
    },
    bytes: () => {
      const len = varint();
      const out = buf.subarray(pos, pos + len);
      pos += len;
      return out;
    },
    skip: (wire) => {
      if (wire === 0) varint();
      else if (wire === 1) pos += 8;
      else if (wire === 2) {
        const len = varint(); // read first: `pos += varint()` would use the stale pos
        pos += len;
      }
      else if (wire === 5) pos += 4;
    },
  };
}

const zigzag = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

/** Signed shoelace area of all rings of a polygon geometry (holes cancel out). */
function geometryArea(packed) {
  const r = reader(packed);
  const ints = [];
  while (!r.done()) ints.push(r.varint());
  let x = 0;
  let y = 0;
  let area = 0;
  let ring = [];
  const closeRing = () => {
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % ring.length];
      area += x1 * y2 - x2 * y1;
    }
    ring = [];
  };
  for (let i = 0; i < ints.length; ) {
    const cmd = ints[i] & 7;
    const count = ints[i] >> 3;
    i++;
    if (cmd === 7) {
      closeRing();
      continue;
    }
    for (let c = 0; c < count; c++) {
      x += zigzag(ints[i++]);
      y += zigzag(ints[i++]);
      if (cmd === 1 && ring.length) closeRing();
      ring.push([x, y]);
    }
  }
  if (ring.length) closeRing();
  return area / 2;
}

/** Share of the image (0…1) covered by a detection's base64 MVT geometry. */
export function coverage(base64) {
  try {
    const tile = reader(Buffer.from(base64, 'base64'));
    let total = 0;
    while (!tile.done()) {
      const [field, wire] = tile.key();
      if (field !== 3 || wire !== 2) {
        tile.skip(wire);
        continue;
      }
      const layer = reader(tile.bytes());
      let extent = 4096;
      const geoms = [];
      while (!layer.done()) {
        const [lf, lw] = layer.key();
        if (lf === 5 && lw === 0) extent = layer.varint();
        else if (lf === 2 && lw === 2) {
          const feature = reader(layer.bytes());
          while (!feature.done()) {
            const [ff, fw] = feature.key();
            if (ff === 4 && fw === 2) geoms.push(feature.bytes());
            else feature.skip(fw);
          }
        } else layer.skip(lw);
      }
      for (const g of geoms) total += Math.abs(geometryArea(g)) / (extent * extent);
    }
    return Math.min(1, total);
  } catch {
    return 0;
  }
}
