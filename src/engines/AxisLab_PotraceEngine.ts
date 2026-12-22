// @ts-ignore
import Bitmap from 'potrace/lib/types/Bitmap';
// @ts-ignore
import Curve from 'potrace/lib/types/Curve';
// @ts-ignore
import Point from 'potrace/lib/types/Point';
// @ts-ignore
import Path from 'potrace/lib/types/Path';
// @ts-ignore
import Quad from 'potrace/lib/types/Quad';
// @ts-ignore
import Sum from 'potrace/lib/types/Sum';
// @ts-ignore
import Opti from 'potrace/lib/types/Opti';
// @ts-ignore
import utils from 'potrace/lib/utils';

export interface PotraceTraceOptions {
  threshold: number;
  turdSize?: number;
  alphaMax?: number;
  optCurve?: boolean;
  optTolerance?: number;
  turnPolicy?: 'black' | 'white' | 'left' | 'right' | 'minority' | 'majority';
  blackOnWhite?: boolean;
  widthMm: number;
  heightMm: number;
}

export interface PotraceTracedPath {
  sign: '+' | '-';
  areaPx: number;
  svgPathD: string;
  polylinePointsMm: [number, number][];
  perimeterMm: number;
}

export interface PotraceTraceResult {
  outerPaths: PotraceTracedPath[];
  innerPaths: PotraceTracedPath[];
  compoundOuterD: string;
  compoundInnerD: string;
  allPaths: PotraceTracedPath[];
  totalLengthMm: number;
}

export class PotraceVectorEngine {
  /**
   * Executes the authentic Potrace algorithm (Peter Selinger / potrace npm library)
   * on a 2D luminance array (0..255) and returns centered millimeter SVG Bezier paths
   * and CAD DXF polylines ready for laser cutting.
   */
  static traceLuminanceGrid(
    lumaField: number[],
    gridW: number,
    gridH: number,
    options: PotraceTraceOptions
  ): PotraceTraceResult {
    const threshold = Math.max(1, Math.min(254, Math.round(options.threshold ?? 128)));
    const turdSize = Math.max(0, Math.round(options.turdSize ?? 2));
    const alphaMax = typeof options.alphaMax === 'number' ? options.alphaMax : 1.0;
    const optCurve = options.optCurve !== false;
    const optTolerance = typeof options.optTolerance === 'number' ? options.optTolerance : 0.2;
    const turnPolicy = options.turnPolicy || 'minority';
    const blackOnWhite = options.blackOnWhite !== false;
    const widthMm = Math.max(10, options.widthMm);
    const heightMm = Math.max(10, options.heightMm);

    const bm = new Bitmap(gridW, gridH);
    const total = Math.min(bm.size, lumaField.length);
    for (let i = 0; i < total; i++) {
      bm.data[i] = Math.max(0, Math.min(255, Math.round(lumaField[i])));
    }

    const blackMap = bm.copy((lum: number) => {
      const pastTheThreshold = blackOnWhite ? lum > threshold : lum < threshold;
      return pastTheThreshold ? 0 : 1;
    });

    const findNext = (point: any) => {
      let i = blackMap.pointToIndex(point);
      while (i < blackMap.size && blackMap.data[i] !== 1) {
        i++;
      }
      return i < blackMap.size && blackMap.indexToPoint(i);
    };

    const majority = (x: number, y: number): number => {
      for (let i = 2; i < 5; i++) {
        let ct = 0;
        for (let a = -i + 1; a <= i - 1; a++) {
          ct += blackMap.getValueAt(x + a, y + i - 1) ? 1 : -1;
          ct += blackMap.getValueAt(x + i - 1, y + a - 1) ? 1 : -1;
          ct += blackMap.getValueAt(x + a - 1, y - i) ? 1 : -1;
          ct += blackMap.getValueAt(x - i, y + a) ? 1 : -1;
        }
        if (ct > 0) return 1;
        if (ct < 0) return 0;
      }
      return 0;
    };

    const findPath = (point: any) => {
      const path = new Path();
      let x = point.x;
      let y = point.y;
      let dirx = 0;
      let diry = 1;
      let tmp: number;

      path.sign = blackMap.getValueAt(point.x, point.y) ? '+' : '-';

      while (true) {
        path.pt.push(new Point(x, y));
        if (x > path.maxX) path.maxX = x;
        if (x < path.minX) path.minX = x;
        if (y > path.maxY) path.maxY = y;
        if (y < path.minY) path.minY = y;
        path.len++;

        x += dirx;
        y += diry;
        path.area -= x * diry;

        if (x === point.x && y === point.y) break;

        const l = blackMap.getValueAt(x + (dirx + diry - 1) / 2, y + (diry - dirx - 1) / 2);
        const r = blackMap.getValueAt(x + (dirx - diry - 1) / 2, y + (diry + dirx - 1) / 2);

        if (r && !l) {
          if (
            turnPolicy === 'right' ||
            (turnPolicy === 'black' && path.sign === '+') ||
            (turnPolicy === 'white' && path.sign === '-') ||
            (turnPolicy === 'majority' && majority(x, y)) ||
            (turnPolicy === 'minority' && !majority(x, y))
          ) {
            tmp = dirx;
            dirx = -diry;
            diry = tmp;
          } else {
            tmp = dirx;
            dirx = diry;
            diry = -tmp;
          }
        } else if (r) {
          tmp = dirx;
          dirx = -diry;
          diry = tmp;
        } else if (!l) {
          tmp = dirx;
          dirx = diry;
          diry = -tmp;
        }
      }
      return path;
    };

    const xorPath = (path: any) => {
      let y1 = path.pt[0].y;
      const len = path.len;
      for (let i = 1; i < len; i++) {
        const x = path.pt[i].x;
        const y = path.pt[i].y;
        if (y !== y1) {
          const minY = y1 < y ? y1 : y;
          const maxX = path.maxX;
          for (let j = x; j < maxX; j++) {
            const indx = blackMap.pointToIndex(j, minY);
            blackMap.data[indx] = blackMap.data[indx] ? 0 : 1;
          }
          y1 = y;
        }
      }
    };

    const pathlist: any[] = [];
    let currentPoint: any = new Point(0, 0);
    while ((currentPoint = findNext(currentPoint))) {
      const path = findPath(currentPoint);
      xorPath(path);
      if (path.area > turdSize) {
        pathlist.push(path);
      }
    }

    const calcSums = (path: any) => {
      path.x0 = path.pt[0].x;
      path.y0 = path.pt[0].y;
      path.sums = [];
      const s = path.sums;
      s.push(new Sum(0, 0, 0, 0, 0));
      for (let i = 0; i < path.len; i++) {
        const x = path.pt[i].x - path.x0;
        const y = path.pt[i].y - path.y0;
        s.push(
          new Sum(
            s[i].x + x,
            s[i].y + y,
            s[i].xy + x * y,
            s[i].x2 + x * x,
            s[i].y2 + y * y
          )
        );
      }
    };

    const calcLon = (path: any) => {
      const n = path.len;
      const pt = path.pt;
      let dir: number;
      const pivk = new Array(n);
      const nc = new Array(n);
      const ct = new Array(4);
      path.lon = new Array(n);

      const constraint = [new Point(), new Point()];
      const cur = new Point();
      const off = new Point();
      const dk = new Point();
      let foundk: number;

      let k = 0;
      for (let i = n - 1; i >= 0; i--) {
        if (pt[i].x !== pt[k].x && pt[i].y !== pt[k].y) {
          k = i + 1;
        }
        nc[i] = k;
      }

      for (let i = n - 1; i >= 0; i--) {
        ct[0] = ct[1] = ct[2] = ct[3] = 0;
        dir =
          (3 +
            3 * (pt[utils.mod(i + 1, n)].x - pt[i].x) +
            (pt[utils.mod(i + 1, n)].y - pt[i].y)) /
          2;
        ct[dir]++;

        constraint[0].x = 0;
        constraint[0].y = 0;
        constraint[1].x = 0;
        constraint[1].y = 0;

        k = nc[i];
        let k1 = i;
        while (true) {
          foundk = 0;
          dir =
            (3 + 3 * utils.sign(pt[k].x - pt[k1].x) + utils.sign(pt[k].y - pt[k1].y)) / 2;
          ct[dir]++;

          if (ct[0] && ct[1] && ct[2] && ct[3]) {
            pivk[i] = k1;
            foundk = 1;
            break;
          }

          cur.x = pt[k].x - pt[i].x;
          cur.y = pt[k].y - pt[i].y;

          if (utils.xprod(constraint[0], cur) < 0 || utils.xprod(constraint[1], cur) > 0) {
            break;
          }

          if (Math.abs(cur.x) <= 1 && Math.abs(cur.y) <= 1) {
            // Within 1px neighborhood
          } else {
            off.x = cur.x + (cur.y >= 0 && (cur.y > 0 || cur.x < 0) ? 1 : -1);
            off.y = cur.y + (cur.x <= 0 && (cur.x < 0 || cur.y < 0) ? 1 : -1);
            if (utils.xprod(constraint[0], off) >= 0) {
              constraint[0].x = off.x;
              constraint[0].y = off.y;
            }
            off.x = cur.x + (cur.y <= 0 && (cur.y < 0 || cur.x < 0) ? 1 : -1);
            off.y = cur.y + (cur.x >= 0 && (cur.x > 0 || cur.y < 0) ? 1 : -1);
            if (utils.xprod(constraint[1], off) <= 0) {
              constraint[1].x = off.x;
              constraint[1].y = off.y;
            }
          }
          k1 = k;
          k = nc[k1];
          if (!utils.cyclic(k, i, k1)) {
            break;
          }
        }
        if (foundk === 0) {
          dk.x = utils.sign(pt[k].x - pt[k1].x);
          dk.y = utils.sign(pt[k].y - pt[k1].y);
          cur.x = pt[k1].x - pt[i].x;
          cur.y = pt[k1].y - pt[i].y;

          const a = utils.xprod(constraint[0], cur);
          const b = utils.xprod(constraint[0], dk);
          const c = utils.xprod(constraint[1], cur);
          const d = utils.xprod(constraint[1], dk);

          let j = 10000000;
          if (b < 0) {
            j = Math.floor(a / -b);
          }
          if (d > 0) {
            j = Math.min(j, Math.floor(-c / d));
          }
          pivk[i] = utils.mod(k1 + j, n);
        }
      }

      let j = pivk[n - 1];
      path.lon[n - 1] = j;
      for (let i = n - 2; i >= 0; i--) {
        if (utils.cyclic(i + 1, pivk[i], j)) {
          j = pivk[i];
        }
        path.lon[i] = j;
      }

      for (let i = n - 1; utils.cyclic(utils.mod(i + 1, n), j, path.lon[i]); i--) {
        path.lon[i] = j;
      }
    };

    const bestPolygon = (path: any) => {
      const penalty3 = (p: any, i: number, j: number) => {
        const n = p.len;
        const pt = p.pt;
        const sums = p.sums;
        let r = 0;
        if (j >= n) {
          j -= n;
          r = 1;
        }
        let x: number, y: number, x2: number, xy: number, y2: number, k: number;
        if (r === 0) {
          x = sums[j + 1].x - sums[i].x;
          y = sums[j + 1].y - sums[i].y;
          x2 = sums[j + 1].x2 - sums[i].x2;
          xy = sums[j + 1].xy - sums[i].xy;
          y2 = sums[j + 1].y2 - sums[i].y2;
          k = j + 1 - i;
        } else {
          x = sums[j + 1].x - sums[i].x + sums[n].x;
          y = sums[j + 1].y - sums[i].y + sums[n].y;
          x2 = sums[j + 1].x2 - sums[i].x2 + sums[n].x2;
          xy = sums[j + 1].xy - sums[i].xy + sums[n].xy;
          y2 = sums[j + 1].y2 - sums[i].y2 + sums[n].y2;
          k = j + 1 - i + n;
        }
        const px = (pt[i].x + pt[j].x) / 2.0 - pt[0].x;
        const py = (pt[i].y + pt[j].y) / 2.0 - pt[0].y;
        const ey = pt[j].x - pt[i].x;
        const ex = -(pt[j].y - pt[i].y);
        const a = (x2 - 2 * x * px) / k + px * px;
        const b = (xy - x * py - y * px) / k + px * py;
        const c = (y2 - 2 * y * py) / k + py * py;
        const s = ex * ex * a + 2 * ex * ey * b + ey * ey * c;
        return Math.sqrt(Math.max(0, s));
      };

      const n = path.len;
      const pen = new Array(n + 1);
      const prev = new Array(n + 1);
      const clip0 = new Array(n);
      const clip1 = new Array(n + 1);
      const seg0 = new Array(n + 1);
      const seg1 = new Array(n + 1);

      for (let i = 0; i < n; i++) {
        let c = utils.mod(path.lon[utils.mod(i - 1, n)] - 1, n);
        if (c === i) {
          c = utils.mod(i + 1, n);
        }
        clip0[i] = c < i ? n : c;
      }

      let j = 1;
      for (let i = 0; i < n; i++) {
        while (j <= clip0[i]) {
          clip1[j] = i;
          j++;
        }
      }

      let i = 0;
      for (j = 0; i < n; j++) {
        seg0[j] = i;
        i = clip0[i];
      }
      seg0[j] = n;
      const m = j;

      i = n;
      for (j = m; j > 0; j--) {
        seg1[j] = i;
        i = clip1[i];
      }
      seg1[0] = 0;

      pen[0] = 0;
      for (j = 1; j <= m; j++) {
        for (i = seg1[j]; i <= seg0[j]; i++) {
          let best = -1;
          for (let k = seg0[j - 1]; k >= clip1[i]; k--) {
            const thispen = penalty3(path, k, i) + pen[k];
            if (best < 0 || thispen < best) {
              prev[i] = k;
              best = thispen;
            }
          }
          pen[i] = best;
        }
      }
      path.m = m;
      path.po = new Array(m);

      for (i = n, j = m - 1; i > 0; j--) {
        i = prev[i];
        path.po[j] = i;
      }
    };

    const adjustVertices = (path: any) => {
      const pointslope = (p: any, i: number, j: number, ctr: any, dir: any) => {
        const n = p.len;
        const sums = p.sums;
        let r = 0;
        while (j >= n) {
          j -= n;
          r += 1;
        }
        while (i >= n) {
          i -= n;
          r -= 1;
        }
        while (j < 0) {
          j += n;
          r -= 1;
        }
        while (i < 0) {
          i += n;
          r += 1;
        }

        const x = sums[j + 1].x - sums[i].x + r * sums[n].x;
        const y = sums[j + 1].y - sums[i].y + r * sums[n].y;
        const x2 = sums[j + 1].x2 - sums[i].x2 + r * sums[n].x2;
        const xy = sums[j + 1].xy - sums[i].xy + r * sums[n].xy;
        const y2 = sums[j + 1].y2 - sums[i].y2 + r * sums[n].y2;
        const k = j + 1 - i + r * n;

        ctr.x = x / k;
        ctr.y = y / k;

        let a = (x2 - (x * x) / k) / k;
        const b = (xy - (x * y) / k) / k;
        let c = (y2 - (y * y) / k) / k;

        const lambda2 = (a + c + Math.sqrt((a - c) * (a - c) + 4 * b * b)) / 2;
        a -= lambda2;
        c -= lambda2;

        let l: number;
        if (Math.abs(a) >= Math.abs(c)) {
          l = Math.sqrt(a * a + b * b);
          if (l !== 0) {
            dir.x = -b / l;
            dir.y = a / l;
          }
        } else {
          l = Math.sqrt(c * c + b * b);
          if (l !== 0) {
            dir.x = -c / l;
            dir.y = b / l;
          }
        }
        if (l === 0) {
          dir.x = dir.y = 0;
        }
      };

      const m = path.m;
      const po = path.po;
      const n = path.len;
      const pt = path.pt;
      const x0 = path.x0;
      const y0 = path.y0;
      const ctr = new Array(m);
      const dir = new Array(m);
      const q = new Array(m);
      const v = new Array(3);
      const s = new Point();

      path.curve = new Curve(m);

      for (let i = 0; i < m; i++) {
        let j = po[utils.mod(i + 1, m)];
        j = utils.mod(j - po[i], n) + po[i];
        ctr[i] = new Point();
        dir[i] = new Point();
        pointslope(path, po[i], j, ctr[i], dir[i]);
      }

      for (let i = 0; i < m; i++) {
        q[i] = new Quad();
        const d = dir[i].x * dir[i].x + dir[i].y * dir[i].y;
        if (d === 0.0) {
          for (let j = 0; j < 3; j++) {
            for (let k = 0; k < 3; k++) {
              q[i].data[j * 3 + k] = 0;
            }
          }
        } else {
          v[0] = dir[i].y;
          v[1] = -dir[i].x;
          v[2] = -v[1] * ctr[i].y - v[0] * ctr[i].x;
          for (let l = 0; l < 3; l++) {
            for (let k = 0; k < 3; k++) {
              q[i].data[l * 3 + k] = (v[l] * v[k]) / d;
            }
          }
        }
      }

      for (let i = 0; i < m; i++) {
        const Q = new Quad();
        const w = new Point();
        s.x = pt[po[i]].x - x0;
        s.y = pt[po[i]].y - y0;
        const j = utils.mod(i - 1, m);

        for (let l = 0; l < 3; l++) {
          for (let k = 0; k < 3; k++) {
            Q.data[l * 3 + k] = q[j].at(l, k) + q[i].at(l, k);
          }
        }

        while (true) {
          const det = Q.at(0, 0) * Q.at(1, 1) - Q.at(0, 1) * Q.at(1, 0);
          if (det !== 0.0) {
            w.x = (-Q.at(0, 2) * Q.at(1, 1) + Q.at(1, 2) * Q.at(0, 1)) / det;
            w.y = (Q.at(0, 2) * Q.at(1, 0) - Q.at(1, 2) * Q.at(0, 0)) / det;
            break;
          }

          if (Q.at(0, 0) > Q.at(1, 1)) {
            v[0] = -Q.at(0, 1);
            v[1] = Q.at(0, 0);
          } else if (Q.at(1, 1)) {
            v[0] = -Q.at(1, 1);
            v[1] = Q.at(1, 0);
          } else {
            v[0] = 1;
            v[1] = 0;
          }
          const d = v[0] * v[0] + v[1] * v[1];
          v[2] = -v[1] * s.y - v[0] * s.x;
          for (let l = 0; l < 3; l++) {
            for (let k = 0; k < 3; k++) {
              Q.data[l * 3 + k] += (v[l] * v[k]) / d;
            }
          }
        }
        let dx = Math.abs(w.x - s.x);
        let dy = Math.abs(w.y - s.y);
        if (dx <= 0.5 && dy <= 0.5) {
          path.curve.vertex[i] = new Point(w.x + x0, w.y + y0);
          continue;
        }

        let min = utils.quadform(Q, s);
        let xmin = s.x;
        let ymin = s.y;

        if (Q.at(0, 0) !== 0.0) {
          for (let z = 0; z < 2; z++) {
            w.y = s.y - 0.5 + z;
            w.x = -(Q.at(0, 1) * w.y + Q.at(0, 2)) / Q.at(0, 0);
            dx = Math.abs(w.x - s.x);
            const cand = utils.quadform(Q, w);
            if (dx <= 0.5 && cand < min) {
              min = cand;
              xmin = w.x;
              ymin = w.y;
            }
          }
        }

        if (Q.at(1, 1) !== 0.0) {
          for (let z = 0; z < 2; z++) {
            w.x = s.x - 0.5 + z;
            w.y = -(Q.at(1, 0) * w.x + Q.at(1, 2)) / Q.at(1, 1);
            dy = Math.abs(w.y - s.y);
            const cand = utils.quadform(Q, w);
            if (dy <= 0.5 && cand < min) {
              min = cand;
              xmin = w.x;
              ymin = w.y;
            }
          }
        }

        for (let l = 0; l < 2; l++) {
          for (let k = 0; k < 2; k++) {
            w.x = s.x - 0.5 + l;
            w.y = s.y - 0.5 + k;
            const cand = utils.quadform(Q, w);
            if (cand < min) {
              min = cand;
              xmin = w.x;
              ymin = w.y;
            }
          }
        }

        path.curve.vertex[i] = new Point(xmin + x0, ymin + y0);
      }
    };

    const reverse = (path: any) => {
      const curve = path.curve;
      const m = curve.n;
      const v = curve.vertex;
      for (let i = 0, j = m - 1; i < j; i++, j--) {
        const tmp = v[i];
        v[i] = v[j];
        v[j] = tmp;
      }
    };

    const smooth = (path: any) => {
      const m = path.curve.n;
      const curve = path.curve;
      for (let i = 0; i < m; i++) {
        const j = utils.mod(i + 1, m);
        const k = utils.mod(i + 2, m);
        const p4 = utils.interval(1 / 2.0, curve.vertex[k], curve.vertex[j]);
        const denom = utils.ddenom(curve.vertex[i], curve.vertex[k]);
        let alpha: number;
        if (denom !== 0.0) {
          let dd = utils.dpara(curve.vertex[i], curve.vertex[j], curve.vertex[k]) / denom;
          dd = Math.abs(dd);
          alpha = dd > 1 ? 1 - 1.0 / dd : 0;
          alpha = alpha / 0.75;
        } else {
          alpha = 4 / 3.0;
        }
        curve.alpha0[j] = alpha;

        if (alpha >= alphaMax) {
          curve.tag[j] = 'CORNER';
          curve.c[3 * j + 1] = curve.vertex[j];
          curve.c[3 * j + 2] = p4;
        } else {
          if (alpha < 0.55) alpha = 0.55;
          else if (alpha > 1) alpha = 1;
          const p2 = utils.interval(0.5 + 0.5 * alpha, curve.vertex[i], curve.vertex[j]);
          const p3 = utils.interval(0.5 + 0.5 * alpha, curve.vertex[k], curve.vertex[j]);
          curve.tag[j] = 'CURVE';
          curve.c[3 * j + 0] = p2;
          curve.c[3 * j + 1] = p3;
          curve.c[3 * j + 2] = p4;
        }
        curve.alpha[j] = alpha;
        curve.beta[j] = 0.5;
      }
      curve.alphaCurve = 1;
    };

    const optiCurve = (path: any) => {
      const opti_penalty = (
        p: any,
        i: number,
        j: number,
        res: any,
        opttolerance: number,
        convc: number[],
        areac: number[]
      ) => {
        const m = p.curve.n;
        const curve = p.curve;
        const vertex = curve.vertex;
        if (i === j) return 1;

        let k = i;
        const i1 = utils.mod(i + 1, m);
        let k1 = utils.mod(k + 1, m);
        const conv = convc[k1];
        if (conv === 0) return 1;
        let d = utils.ddist(vertex[i], vertex[i1]);
        for (k = k1; k !== j; k = k1) {
          k1 = utils.mod(k + 1, m);
          const k2 = utils.mod(k + 2, m);
          if (convc[k1] !== conv) return 1;
          if (utils.sign(utils.cprod(vertex[i], vertex[i1], vertex[k1], vertex[k2])) !== conv)
            return 1;
          if (
            utils.iprod1(vertex[i], vertex[i1], vertex[k1], vertex[k2]) <
            d * utils.ddist(vertex[k1], vertex[k2]) * -0.999847695156
          )
            return 1;
        }

        const p0 = curve.c[utils.mod(i, m) * 3 + 2].copy();
        let p1 = vertex[utils.mod(i + 1, m)].copy();
        let p2 = vertex[utils.mod(j, m)].copy();
        const p3 = curve.c[utils.mod(j, m) * 3 + 2].copy();

        let area = areac[j] - areac[i];
        area -= utils.dpara(vertex[0], curve.c[i * 3 + 2], curve.c[j * 3 + 2]) / 2;
        if (i >= j) area += areac[m];

        const A1 = utils.dpara(p0, p1, p2);
        const A2 = utils.dpara(p0, p1, p3);
        const A3 = utils.dpara(p0, p2, p3);
        const A4 = A1 + A3 - A2;
        if (A2 === A1) return 1;

        let t = A3 / (A3 - A4);
        const s = A2 / (A2 - A1);
        const A = (A2 * t) / 2.0;
        if (A === 0.0) return 1;

        const R = area / A;
        const alpha = 2 - Math.sqrt(Math.max(0, 4 - R / 0.3));

        res.c[0] = utils.interval(t * alpha, p0, p1);
        res.c[1] = utils.interval(s * alpha, p3, p2);
        res.alpha = alpha;
        res.t = t;
        res.s = s;

        p1 = res.c[0].copy();
        p2 = res.c[1].copy();
        res.pen = 0;

        for (k = utils.mod(i + 1, m); k !== j; k = k1) {
          k1 = utils.mod(k + 1, m);
          t = utils.tangent(p0, p1, p2, p3, vertex[k], vertex[k1]);
          if (t < -0.5) return 1;
          const pt = utils.bezier(t, p0, p1, p2, p3);
          d = utils.ddist(vertex[k], vertex[k1]);
          if (d === 0.0) return 1;
          const d1 = utils.dpara(vertex[k], vertex[k1], pt) / d;
          if (Math.abs(d1) > opttolerance) return 1;
          if (
            utils.iprod(vertex[k], vertex[k1], pt) < 0 ||
            utils.iprod(vertex[k1], vertex[k], pt) < 0
          )
            return 1;
          res.pen += d1 * d1;
        }

        for (k = i; k !== j; k = k1) {
          k1 = utils.mod(k + 1, m);
          t = utils.tangent(p0, p1, p2, p3, curve.c[k * 3 + 2], curve.c[k1 * 3 + 2]);
          if (t < -0.5) return 1;
          const pt = utils.bezier(t, p0, p1, p2, p3);
          d = utils.ddist(curve.c[k * 3 + 2], curve.c[k1 * 3 + 2]);
          if (d === 0.0) return 1;
          let d1 = utils.dpara(curve.c[k * 3 + 2], curve.c[k1 * 3 + 2], pt) / d;
          let d2 = utils.dpara(curve.c[k * 3 + 2], curve.c[k1 * 3 + 2], vertex[k1]) / d;
          d2 *= 0.75 * curve.alpha[k1];
          if (d2 < 0) {
            d1 = -d1;
            d2 = -d2;
          }
          if (d1 < d2 - opttolerance) return 1;
          if (d1 < d2) {
            res.pen += (d1 - d2) * (d1 - d2);
          }
        }
        return 0;
      };

      const curve = path.curve;
      const m = curve.n;
      const vert = curve.vertex;
      const pt = new Array(m + 1);
      const pen = new Array(m + 1);
      const len = new Array(m + 1);
      const opt = new Array(m + 1);
      let o = new Opti();
      const convc = new Array(m);
      const areac = new Array(m + 1);

      for (let i = 0; i < m; i++) {
        if (curve.tag[i] === 'CURVE') {
          convc[i] = utils.sign(
            utils.dpara(vert[utils.mod(i - 1, m)], vert[i], vert[utils.mod(i + 1, m)])
          );
        } else {
          convc[i] = 0;
        }
      }

      let area = 0.0;
      areac[0] = 0.0;
      const p0 = curve.vertex[0];
      for (let i = 0; i < m; i++) {
        const i1 = utils.mod(i + 1, m);
        if (curve.tag[i1] === 'CURVE') {
          const alpha = curve.alpha[i1];
          area +=
            (0.3 *
              alpha *
              (4 - alpha) *
              utils.dpara(curve.c[i * 3 + 2], vert[i1], curve.c[i1 * 3 + 2])) /
            2;
          area += utils.dpara(p0, curve.c[i * 3 + 2], curve.c[i1 * 3 + 2]) / 2;
        }
        areac[i + 1] = area;
      }

      pt[0] = -1;
      pen[0] = 0;
      len[0] = 0;

      for (let j = 1; j <= m; j++) {
        pt[j] = j - 1;
        pen[j] = pen[j - 1];
        len[j] = len[j - 1] + 1;
        for (let i = j - 2; i >= 0; i--) {
          const r = opti_penalty(path, i, utils.mod(j, m), o, optTolerance, convc, areac);
          if (r) break;
          if (len[j] > len[i] + 1 || (len[j] === len[i] + 1 && pen[j] > pen[i] + o.pen)) {
            pt[j] = i;
            pen[j] = pen[i] + o.pen;
            len[j] = len[i] + 1;
            opt[j] = o;
            o = new Opti();
          }
        }
      }

      const om = len[m];
      const ocurve = new Curve(om);
      const s = new Array(om);
      const t = new Array(om);

      let j = m;
      for (let i = om - 1; i >= 0; i--) {
        if (pt[j] === j - 1) {
          ocurve.tag[i] = curve.tag[utils.mod(j, m)];
          ocurve.c[i * 3 + 0] = curve.c[utils.mod(j, m) * 3 + 0];
          ocurve.c[i * 3 + 1] = curve.c[utils.mod(j, m) * 3 + 1];
          ocurve.c[i * 3 + 2] = curve.c[utils.mod(j, m) * 3 + 2];
          ocurve.vertex[i] = curve.vertex[utils.mod(j, m)];
          ocurve.alpha[i] = curve.alpha[utils.mod(j, m)];
          ocurve.alpha0[i] = curve.alpha0[utils.mod(j, m)];
          ocurve.beta[i] = curve.beta[utils.mod(j, m)];
          s[i] = t[i] = 1.0;
        } else {
          ocurve.tag[i] = 'CURVE';
          ocurve.c[i * 3 + 0] = opt[j].c[0];
          ocurve.c[i * 3 + 1] = opt[j].c[1];
          ocurve.c[i * 3 + 2] = curve.c[utils.mod(j, m) * 3 + 2];
          ocurve.vertex[i] = utils.interval(
            opt[j].s,
            curve.c[utils.mod(j, m) * 3 + 2],
            vert[utils.mod(j, m)]
          );
          ocurve.alpha[i] = opt[j].alpha;
          ocurve.alpha0[i] = opt[j].alpha;
          s[i] = opt[j].s;
          t[i] = opt[j].t;
        }
        j = pt[j];
      }

      for (let i = 0; i < om; i++) {
        const i1 = utils.mod(i + 1, om);
        ocurve.beta[i] = s[i] / (s[i] + t[i1]);
      }
      ocurve.alphaCurve = 1;
      path.curve = ocurve;
    };

    const toMmPoint = (pt: { x: number; y: number }): [number, number] => [
      Number((((pt.x / gridW) - 0.5) * widthMm).toFixed(2)),
      Number((((pt.y / gridH) - 0.5) * heightMm).toFixed(2)),
    ];

    const outerPaths: PotraceTracedPath[] = [];
    const innerPaths: PotraceTracedPath[] = [];
    const allPaths: PotraceTracedPath[] = [];
    let totalLengthMm = 0;

    for (let i = 0; i < pathlist.length; i++) {
      const path = pathlist[i];
      calcSums(path);
      calcLon(path);
      bestPolygon(path);
      adjustVertices(path);
      if (path.sign === '-') {
        reverse(path);
      }
      smooth(path);
      if (optCurve) {
        optiCurve(path);
      }

      const curve = path.curve;
      if (!curve || !curve.n) continue;

      const startPtRaw = curve.c[(curve.n - 1) * 3 + 2];
      const startMm = toMmPoint(startPtRaw);
      const pathCommands: string[] = [`M ${startMm[0]} ${startMm[1]}`];
      const polyPts: [number, number][] = [startMm];
      let prevPt = startMm;

      for (let cIdx = 0; cIdx < curve.n; cIdx++) {
        const tag = curve.tag[cIdx];
        const i3 = cIdx * 3;
        const cp0 = toMmPoint(curve.c[i3]);
        const cp1 = toMmPoint(curve.c[i3 + 1]);
        const endPt = toMmPoint(curve.c[i3 + 2]);

        if (tag === 'CURVE') {
          pathCommands.push(
            `C ${cp0[0]} ${cp0[1]}, ${cp1[0]} ${cp1[1]}, ${endPt[0]} ${endPt[1]}`
          );
          for (let s = 1; s <= 4; s++) {
            const t = s / 4;
            const mt = 1 - t;
            const bx = Number(
              (
                mt * mt * mt * prevPt[0] +
                3 * mt * mt * t * cp0[0] +
                3 * mt * t * t * cp1[0] +
                t * t * t * endPt[0]
              ).toFixed(2)
            );
            const by = Number(
              (
                mt * mt * mt * prevPt[1] +
                3 * mt * mt * t * cp0[1] +
                3 * mt * t * t * cp1[1] +
                t * t * t * endPt[1]
              ).toFixed(2)
            );
            polyPts.push([bx, by]);
          }
        } else {
          pathCommands.push(`L ${cp1[0]} ${cp1[1]} L ${endPt[0]} ${endPt[1]}`);
          polyPts.push(cp1, endPt);
        }
        prevPt = endPt;
      }
      pathCommands.push('Z');

      let perimMm = 0;
      for (let pIdx = 0; pIdx < polyPts.length; pIdx++) {
        const a = polyPts[pIdx];
        const b = polyPts[(pIdx + 1) % polyPts.length];
        perimMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }

      const traced: PotraceTracedPath = {
        sign: path.sign === '-' ? '-' : '+',
        areaPx: path.area,
        svgPathD: pathCommands.join(' '),
        polylinePointsMm: polyPts,
        perimeterMm: perimMm,
      };

      allPaths.push(traced);
      totalLengthMm += perimMm;
      if (traced.sign === '+') {
        outerPaths.push(traced);
      } else {
        innerPaths.push(traced);
      }
    }

    return {
      outerPaths,
      innerPaths,
      compoundOuterD: outerPaths.map((p) => p.svgPathD).join(' '),
      compoundInnerD: innerPaths.map((p) => p.svgPathD).join(' '),
      allPaths,
      totalLengthMm,
    };
  }
}
