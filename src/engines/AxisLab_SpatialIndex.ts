/**
 * Uniform Spatial Grid Index for Axis Lab Pro
 * Accelerates viewport culling, marquee box selection, and pairwise overlap checks
 * on heavy CAD workspaces with 150-1000+ parts.
 */

export interface SpatialBoundsEntry {
  id: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export class SpatialGridIndex {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly buckets: Map<number, number[]> = new Map();
  private entries: SpatialBoundsEntry[] = [];
  private stampBuf: Int32Array = new Int32Array(256);
  private currentStamp = 1;

  constructor(cellSize = 180) {
    this.cellSize = Math.max(16, cellSize);
    this.invCellSize = 1 / this.cellSize;
  }

  private static hashCell(cx: number, cy: number): number {
    // Collision-resistant 32-bit-safe integer key for grid cells in [-32768, 32767]
    return ((cx + 32768) << 16) ^ ((cy + 32768) & 0xffff);
  }

  public clear(): void {
    this.buckets.clear();
    this.entries = [];
  }

  public get size(): number {
    return this.entries.length;
  }

  public rebuild(items: SpatialBoundsEntry[]): void {
    this.buckets.clear();
    this.entries = items;
    if (this.stampBuf.length < items.length) {
      let nextCap = this.stampBuf.length || 256;
      while (nextCap < items.length) nextCap *= 2;
      this.stampBuf = new Int32Array(nextCap);
      this.currentStamp = 1;
    }
    const inv = this.invCellSize;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (
        !Number.isFinite(it.minX) ||
        !Number.isFinite(it.minY) ||
        !Number.isFinite(it.maxX) ||
        !Number.isFinite(it.maxY)
      ) {
        continue;
      }
      const x0 = Math.floor(it.minX * inv);
      const y0 = Math.floor(it.minY * inv);
      const x1 = Math.floor(it.maxX * inv);
      const y1 = Math.floor(it.maxY * inv);
      // Cap extreme giant objects so they don't flood thousands of cells
      const spanX = x1 - x0;
      const spanY = y1 - y0;
      if (spanX * spanY > 1024) {
        const key = SpatialGridIndex.hashCell(0x7ffe - 32768, 0x7ffe - 32768);
        let bucket = this.buckets.get(key);
        if (!bucket) {
          bucket = [];
          this.buckets.set(key, bucket);
        }
        bucket.push(i);
        continue;
      }
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const key = SpatialGridIndex.hashCell(cx, cy);
          let bucket = this.buckets.get(key);
          if (!bucket) {
            bucket = [];
            this.buckets.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  private nextStamp(): number {
    this.currentStamp++;
    if (this.currentStamp >= 0x7ffffff0) {
      this.stampBuf.fill(0);
      this.currentStamp = 1;
    }
    return this.currentStamp;
  }

  /**
   * Returns all item IDs whose bounding box intersects [minX, minY, maxX, maxY].
   */
  public queryRect(minX: number, minY: number, maxX: number, maxY: number): Set<string> {
    const out = new Set<string>();
    if (this.entries.length === 0) return out;
    const stamp = this.nextStamp();
    const inv = this.invCellSize;
    const x0 = Math.floor(minX * inv);
    const y0 = Math.floor(minY * inv);
    const x1 = Math.floor(maxX * inv);
    const y1 = Math.floor(maxY * inv);

    const checkBucket = (bucket: number[] | undefined) => {
      if (!bucket) return;
      for (let k = 0; k < bucket.length; k++) {
        const idx = bucket[k];
        if (this.stampBuf[idx] === stamp) continue;
        this.stampBuf[idx] = stamp;
        const it = this.entries[idx];
        if (it.maxX >= minX && it.minX <= maxX && it.maxY >= minY && it.minY <= maxY) {
          out.add(it.id);
        }
      }
    };

    // Always inspect the oversized-object overflow bucket
    checkBucket(this.buckets.get(SpatialGridIndex.hashCell(0x7ffe - 32768, 0x7ffe - 32768)));

    // If query itself covers too many cells, linear scan is faster than hash probing
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 1024) {
      for (let i = 0; i < this.entries.length; i++) {
        const it = this.entries[i];
        if (it.maxX >= minX && it.minX <= maxX && it.maxY >= minY && it.minY <= maxY) {
          out.add(it.id);
        }
      }
      return out;
    }

    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        checkBucket(this.buckets.get(SpatialGridIndex.hashCell(cx, cy)));
      }
    }
    return out;
  }

  /**
   * Finds all overlapping entry ID pairs (with optional negative/positive margin tolerance).
   * Positive tolerance shrinks boxes before testing (ignoring tiny touching tolerances).
   */
  public findOverlappingPairs(shrinkTolerance = 0): Array<[string, string]> {
    const pairs: Array<[string, string]> = [];
    const seenPairs = new Set<string>();
    const n = this.entries.length;
    if (n < 2) return pairs;
    const inv = this.invCellSize;

    for (let i = 0; i < n; i++) {
      const a = this.entries[i];
      const ax0 = a.minX + shrinkTolerance;
      const ay0 = a.minY + shrinkTolerance;
      const ax1 = a.maxX - shrinkTolerance;
      const ay1 = a.maxY - shrinkTolerance;
      if (ax1 <= ax0 || ay1 <= ay0) continue;

      const stamp = this.nextStamp();
      const x0 = Math.floor(ax0 * inv);
      const y0 = Math.floor(ay0 * inv);
      const x1 = Math.floor(ax1 * inv);
      const y1 = Math.floor(ay1 * inv);

      const scanBucket = (bucket: number[] | undefined) => {
        if (!bucket) return;
        for (let k = 0; k < bucket.length; k++) {
          const j = bucket[k];
          if (j <= i || this.stampBuf[j] === stamp) continue;
          this.stampBuf[j] = stamp;
          const b = this.entries[j];
          const bx0 = b.minX + shrinkTolerance;
          const by0 = b.minY + shrinkTolerance;
          const bx1 = b.maxX - shrinkTolerance;
          const by1 = b.maxY - shrinkTolerance;
          if (bx1 <= bx0 || by1 <= by0) continue;
          if (ax1 > bx0 && ax0 < bx1 && ay1 > by0 && ay0 < by1) {
            const pKey = `${i}:${j}`;
            if (!seenPairs.has(pKey)) {
              seenPairs.add(pKey);
              pairs.push([a.id, b.id]);
            }
          }
        }
      };

      scanBucket(this.buckets.get(SpatialGridIndex.hashCell(0x7ffe - 32768, 0x7ffe - 32768)));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 1024) {
        for (let j = i + 1; j < n; j++) {
          const b = this.entries[j];
          if (
            ax1 > b.minX + shrinkTolerance &&
            ax0 < b.maxX - shrinkTolerance &&
            ay1 > b.minY + shrinkTolerance &&
            ay0 < b.maxY - shrinkTolerance
          ) {
            pairs.push([a.id, b.id]);
          }
        }
      } else {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cx = x0; cx <= x1; cx++) {
            scanBucket(this.buckets.get(SpatialGridIndex.hashCell(cx, cy)));
          }
        }
      }
    }
    return pairs;
  }
}
