// Built by src/build.mjs — self-contained zero-runtime-dependency Silvermoon core (includes ipfs-unixfs-importer).
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all2) => {
  for (var name6 in all2)
    __defProp(target, name6, { get: all2[name6], enumerable: true });
};
var __copyProps = (to, from9, except, desc) => {
  if (from9 && typeof from9 === "object" || typeof from9 === "function") {
    for (let key of __getOwnPropNames(from9))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from9[key], enumerable: !(desc = __getOwnPropDesc(from9, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/.pnpm/err-code@3.0.1/node_modules/err-code/index.js
var require_err_code = __commonJS({
  "node_modules/.pnpm/err-code@3.0.1/node_modules/err-code/index.js"(exports, module) {
    "use strict";
    function assign(obj, props) {
      for (const key in props) {
        Object.defineProperty(obj, key, {
          value: props[key],
          enumerable: true,
          configurable: true
        });
      }
      return obj;
    }
    function createError(err, code6, props) {
      if (!err || typeof err === "string") {
        throw new TypeError("Please pass an Error to err-code");
      }
      if (!props) {
        props = {};
      }
      if (typeof code6 === "object") {
        props = code6;
        code6 = "";
      }
      if (code6) {
        props.code = code6;
      }
      try {
        return assign(err, props);
      } catch (_) {
        props.message = err.message;
        props.stack = err.stack;
        const ErrClass = function() {
        };
        ErrClass.prototype = Object.create(Object.getPrototypeOf(err));
        const output = assign(new ErrClass(), props);
        return output;
      }
    }
    module.exports = createError;
  }
});

// node_modules/.pnpm/sparse-array@1.3.2/node_modules/sparse-array/index.js
var require_sparse_array = __commonJS({
  "node_modules/.pnpm/sparse-array@1.3.2/node_modules/sparse-array/index.js"(exports, module) {
    "use strict";
    var BITS_PER_BYTE = 7;
    module.exports = class SparseArray {
      constructor() {
        this._bitArrays = [];
        this._data = [];
        this._length = 0;
        this._changedLength = false;
        this._changedData = false;
      }
      set(index, value) {
        let pos = this._internalPositionFor(index, false);
        if (value === void 0) {
          if (pos !== -1) {
            this._unsetInternalPos(pos);
            this._unsetBit(index);
            this._changedLength = true;
            this._changedData = true;
          }
        } else {
          let needsSort = false;
          if (pos === -1) {
            pos = this._data.length;
            this._setBit(index);
            this._changedData = true;
          } else {
            needsSort = true;
          }
          this._setInternalPos(pos, index, value, needsSort);
          this._changedLength = true;
        }
      }
      unset(index) {
        this.set(index, void 0);
      }
      get(index) {
        this._sortData();
        const pos = this._internalPositionFor(index, true);
        if (pos === -1) {
          return void 0;
        }
        return this._data[pos][1];
      }
      push(value) {
        this.set(this.length, value);
        return this.length;
      }
      get length() {
        this._sortData();
        if (this._changedLength) {
          const last = this._data[this._data.length - 1];
          this._length = last ? last[0] + 1 : 0;
          this._changedLength = false;
        }
        return this._length;
      }
      forEach(iterator) {
        let i = 0;
        while (i < this.length) {
          iterator(this.get(i), i, this);
          i++;
        }
      }
      map(iterator) {
        let i = 0;
        let mapped = new Array(this.length);
        while (i < this.length) {
          mapped[i] = iterator(this.get(i), i, this);
          i++;
        }
        return mapped;
      }
      reduce(reducer, initialValue) {
        let i = 0;
        let acc = initialValue;
        while (i < this.length) {
          const value = this.get(i);
          acc = reducer(acc, value, i);
          i++;
        }
        return acc;
      }
      find(finder) {
        let i = 0, found, last;
        while (i < this.length && !found) {
          last = this.get(i);
          found = finder(last);
          i++;
        }
        return found ? last : void 0;
      }
      _internalPositionFor(index, noCreate) {
        const bytePos = this._bytePosFor(index, noCreate);
        if (bytePos >= this._bitArrays.length) {
          return -1;
        }
        const byte = this._bitArrays[bytePos];
        const bitPos = index - bytePos * BITS_PER_BYTE;
        const exists2 = (byte & 1 << bitPos) > 0;
        if (!exists2) {
          return -1;
        }
        const previousPopCount = this._bitArrays.slice(0, bytePos).reduce(popCountReduce, 0);
        const mask = ~(4294967295 << bitPos + 1);
        const bytePopCount = popCount(byte & mask);
        const arrayPos = previousPopCount + bytePopCount - 1;
        return arrayPos;
      }
      _bytePosFor(index, noCreate) {
        const bytePos = Math.floor(index / BITS_PER_BYTE);
        const targetLength = bytePos + 1;
        while (!noCreate && this._bitArrays.length < targetLength) {
          this._bitArrays.push(0);
        }
        return bytePos;
      }
      _setBit(index) {
        const bytePos = this._bytePosFor(index, false);
        this._bitArrays[bytePos] |= 1 << index - bytePos * BITS_PER_BYTE;
      }
      _unsetBit(index) {
        const bytePos = this._bytePosFor(index, false);
        this._bitArrays[bytePos] &= ~(1 << index - bytePos * BITS_PER_BYTE);
      }
      _setInternalPos(pos, index, value, needsSort) {
        const data = this._data;
        const elem = [index, value];
        if (needsSort) {
          this._sortData();
          data[pos] = elem;
        } else {
          if (data.length) {
            if (data[data.length - 1][0] >= index) {
              data.push(elem);
            } else if (data[0][0] <= index) {
              data.unshift(elem);
            } else {
              const randomIndex = Math.round(data.length / 2);
              this._data = data.slice(0, randomIndex).concat(elem).concat(data.slice(randomIndex));
            }
          } else {
            this._data.push(elem);
          }
          this._changedData = true;
          this._changedLength = true;
        }
      }
      _unsetInternalPos(pos) {
        this._data.splice(pos, 1);
      }
      _sortData() {
        if (this._changedData) {
          this._data.sort(sortInternal);
        }
        this._changedData = false;
      }
      bitField() {
        const bytes = [];
        let pendingBitsForResultingByte = 8;
        let pendingBitsForNewByte = 0;
        let resultingByte = 0;
        let newByte;
        const pending = this._bitArrays.slice();
        while (pending.length || pendingBitsForNewByte) {
          if (pendingBitsForNewByte === 0) {
            newByte = pending.shift();
            pendingBitsForNewByte = 7;
          }
          const usingBits = Math.min(pendingBitsForNewByte, pendingBitsForResultingByte);
          const mask = ~(255 << usingBits);
          const masked = newByte & mask;
          resultingByte |= masked << 8 - pendingBitsForResultingByte;
          newByte = newByte >>> usingBits;
          pendingBitsForNewByte -= usingBits;
          pendingBitsForResultingByte -= usingBits;
          if (!pendingBitsForResultingByte || !pendingBitsForNewByte && !pending.length) {
            bytes.push(resultingByte);
            resultingByte = 0;
            pendingBitsForResultingByte = 8;
          }
        }
        for (var i = bytes.length - 1; i > 0; i--) {
          const value = bytes[i];
          if (value === 0) {
            bytes.pop();
          } else {
            break;
          }
        }
        return bytes;
      }
      compactArray() {
        this._sortData();
        return this._data.map(valueOnly);
      }
    };
    function popCountReduce(count, byte) {
      return count + popCount(byte);
    }
    function popCount(_v) {
      let v = _v;
      v = v - (v >> 1 & 1431655765);
      v = (v & 858993459) + (v >> 2 & 858993459);
      return (v + (v >> 4) & 252645135) * 16843009 >> 24;
    }
    function sortInternal(a, b) {
      return a[0] - b[0];
    }
    function valueOnly(elem) {
      return elem[1];
    }
  }
});

// src/cid.mjs
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

// node_modules/.pnpm/it-batch@2.0.1/node_modules/it-batch/dist/src/index.js
async function* batch(source, size = 1) {
  let things = [];
  if (size < 1) {
    size = 1;
  }
  for await (const thing of source) {
    things.push(thing);
    while (things.length >= size) {
      yield things.slice(0, size);
      things = things.slice(size);
    }
  }
  while (things.length > 0) {
    yield things.slice(0, size);
    things = things.slice(size);
  }
}

// node_modules/.pnpm/it-parallel-batch@2.0.1/node_modules/it-parallel-batch/dist/src/index.js
async function* parallelBatch(source, size = 1) {
  for await (const tasks of batch(source, size)) {
    const things = tasks.map(async (p) => {
      return await p().then((value) => ({ ok: true, value }), (err) => ({ ok: false, err }));
    });
    for (let i = 0; i < things.length; i++) {
      const result = await things[i];
      if (result.ok) {
        yield result.value;
      } else {
        throw result.err;
      }
    }
  }
}

// node_modules/.pnpm/ipfs-unixfs@11.2.5/node_modules/ipfs-unixfs/dist/src/errors.js
var InvalidTypeError = class _InvalidTypeError extends Error {
  static name = "InvalidTypeError";
  static code = "ERR_INVALID_TYPE";
  name = _InvalidTypeError.name;
  code = _InvalidTypeError.code;
  constructor(message2 = "Invalid type") {
    super(message2);
  }
};
var InvalidUnixFSMessageError = class _InvalidUnixFSMessageError extends Error {
  static name = "InvalidUnixFSMessageError";
  static code = "ERR_INVALID_MESSAGE";
  name = _InvalidUnixFSMessageError.name;
  code = _InvalidUnixFSMessageError.code;
  constructor(message2 = "Invalid message") {
    super(message2);
  }
};

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/alloc.node.js
import { Buffer as Buffer2 } from "node:buffer";

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/util/as-uint8array.node.js
function asUint8Array(buf) {
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/alloc.node.js
function alloc(size = 0) {
  return asUint8Array(Buffer2.alloc(size));
}
function allocUnsafe(size = 0) {
  return asUint8Array(Buffer2.allocUnsafe(size));
}

// node_modules/.pnpm/uint8-varint@2.0.5/node_modules/uint8-varint/dist/src/index.js
var N1 = Math.pow(2, 7);
var N2 = Math.pow(2, 14);
var N3 = Math.pow(2, 21);
var N4 = Math.pow(2, 28);
var N5 = Math.pow(2, 35);
var N6 = Math.pow(2, 42);
var N7 = Math.pow(2, 49);
var MSB = 128;
var REST = 127;
function encodingLength(value) {
  if (value < N1) {
    return 1;
  }
  if (value < N2) {
    return 2;
  }
  if (value < N3) {
    return 3;
  }
  if (value < N4) {
    return 4;
  }
  if (value < N5) {
    return 5;
  }
  if (value < N6) {
    return 6;
  }
  if (value < N7) {
    return 7;
  }
  if (Number.MAX_SAFE_INTEGER != null && value > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("Could not encode varint");
  }
  return 8;
}
function encodeUint8Array(value, buf, offset = 0) {
  switch (encodingLength(value)) {
    case 8: {
      buf[offset++] = value & 255 | MSB;
      value /= 128;
    }
    case 7: {
      buf[offset++] = value & 255 | MSB;
      value /= 128;
    }
    case 6: {
      buf[offset++] = value & 255 | MSB;
      value /= 128;
    }
    case 5: {
      buf[offset++] = value & 255 | MSB;
      value /= 128;
    }
    case 4: {
      buf[offset++] = value & 255 | MSB;
      value >>>= 7;
    }
    case 3: {
      buf[offset++] = value & 255 | MSB;
      value >>>= 7;
    }
    case 2: {
      buf[offset++] = value & 255 | MSB;
      value >>>= 7;
    }
    case 1: {
      buf[offset++] = value & 255;
      value >>>= 7;
      break;
    }
    default:
      throw new Error("unreachable");
  }
  return buf;
}
function decodeUint8Array(buf, offset) {
  let b = buf[offset];
  let res = 0;
  res += b & REST;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 1];
  res += (b & REST) << 7;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 2];
  res += (b & REST) << 14;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 3];
  res += (b & REST) << 21;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 4];
  res += (b & REST) * N4;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 5];
  res += (b & REST) * N5;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 6];
  res += (b & REST) * N6;
  if (b < MSB) {
    return res;
  }
  b = buf[offset + 7];
  res += (b & REST) * N7;
  if (b < MSB) {
    return res;
  }
  throw new RangeError("Could not decode varint");
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/float.js
var f32 = new Float32Array([-0]);
var f8b = new Uint8Array(f32.buffer);
function writeFloatLE(val, buf, pos) {
  f32[0] = val;
  buf[pos] = f8b[0];
  buf[pos + 1] = f8b[1];
  buf[pos + 2] = f8b[2];
  buf[pos + 3] = f8b[3];
}
function readFloatLE(buf, pos) {
  f8b[0] = buf[pos];
  f8b[1] = buf[pos + 1];
  f8b[2] = buf[pos + 2];
  f8b[3] = buf[pos + 3];
  return f32[0];
}
var f64 = new Float64Array([-0]);
var d8b = new Uint8Array(f64.buffer);
function writeDoubleLE(val, buf, pos) {
  f64[0] = val;
  buf[pos] = d8b[0];
  buf[pos + 1] = d8b[1];
  buf[pos + 2] = d8b[2];
  buf[pos + 3] = d8b[3];
  buf[pos + 4] = d8b[4];
  buf[pos + 5] = d8b[5];
  buf[pos + 6] = d8b[6];
  buf[pos + 7] = d8b[7];
}
function readDoubleLE(buf, pos) {
  d8b[0] = buf[pos];
  d8b[1] = buf[pos + 1];
  d8b[2] = buf[pos + 2];
  d8b[3] = buf[pos + 3];
  d8b[4] = buf[pos + 4];
  d8b[5] = buf[pos + 5];
  d8b[6] = buf[pos + 6];
  d8b[7] = buf[pos + 7];
  return f64[0];
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/longbits.js
var MAX_SAFE_NUMBER_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);
var MIN_SAFE_NUMBER_INTEGER = BigInt(Number.MIN_SAFE_INTEGER);
var LongBits = class _LongBits {
  lo;
  hi;
  constructor(lo, hi) {
    this.lo = lo | 0;
    this.hi = hi | 0;
  }
  /**
   * Converts this long bits to a possibly unsafe JavaScript number
   */
  toNumber(unsigned = false) {
    if (!unsigned && this.hi >>> 31 > 0) {
      const lo = ~this.lo + 1 >>> 0;
      let hi = ~this.hi >>> 0;
      if (lo === 0) {
        hi = hi + 1 >>> 0;
      }
      return -(lo + hi * 4294967296);
    }
    return this.lo + this.hi * 4294967296;
  }
  /**
   * Converts this long bits to a bigint
   */
  toBigInt(unsigned = false) {
    if (unsigned) {
      return BigInt(this.lo >>> 0) + (BigInt(this.hi >>> 0) << 32n);
    }
    if (this.hi >>> 31 !== 0) {
      const lo = ~this.lo + 1 >>> 0;
      let hi = ~this.hi >>> 0;
      if (lo === 0) {
        hi = hi + 1 >>> 0;
      }
      return -(BigInt(lo) + (BigInt(hi) << 32n));
    }
    return BigInt(this.lo >>> 0) + (BigInt(this.hi >>> 0) << 32n);
  }
  /**
   * Converts this long bits to a string
   */
  toString(unsigned = false) {
    return this.toBigInt(unsigned).toString();
  }
  /**
   * Zig-zag encodes this long bits
   */
  zzEncode() {
    const mask = this.hi >> 31;
    this.hi = ((this.hi << 1 | this.lo >>> 31) ^ mask) >>> 0;
    this.lo = (this.lo << 1 ^ mask) >>> 0;
    return this;
  }
  /**
   * Zig-zag decodes this long bits
   */
  zzDecode() {
    const mask = -(this.lo & 1);
    this.lo = ((this.lo >>> 1 | this.hi << 31) ^ mask) >>> 0;
    this.hi = (this.hi >>> 1 ^ mask) >>> 0;
    return this;
  }
  /**
   * Calculates the length of this longbits when encoded as a varint.
   */
  length() {
    const part0 = this.lo;
    const part1 = (this.lo >>> 28 | this.hi << 4) >>> 0;
    const part2 = this.hi >>> 24;
    return part2 === 0 ? part1 === 0 ? part0 < 16384 ? part0 < 128 ? 1 : 2 : part0 < 2097152 ? 3 : 4 : part1 < 16384 ? part1 < 128 ? 5 : 6 : part1 < 2097152 ? 7 : 8 : part2 < 128 ? 9 : 10;
  }
  /**
   * Constructs new long bits from the specified number
   */
  static fromBigInt(value) {
    if (value === 0n) {
      return zero;
    }
    if (value < MAX_SAFE_NUMBER_INTEGER && value > MIN_SAFE_NUMBER_INTEGER) {
      return this.fromNumber(Number(value));
    }
    const negative = value < 0n;
    if (negative) {
      value = -value;
    }
    let hi = value >> 32n;
    let lo = value - (hi << 32n);
    if (negative) {
      hi = ~hi | 0n;
      lo = ~lo | 0n;
      if (++lo > TWO_32) {
        lo = 0n;
        if (++hi > TWO_32) {
          hi = 0n;
        }
      }
    }
    return new _LongBits(Number(lo), Number(hi));
  }
  /**
   * Constructs new long bits from the specified number
   */
  static fromNumber(value) {
    if (value === 0) {
      return zero;
    }
    const sign = value < 0;
    if (sign) {
      value = -value;
    }
    let lo = value >>> 0;
    let hi = (value - lo) / 4294967296 >>> 0;
    if (sign) {
      hi = ~hi >>> 0;
      lo = ~lo >>> 0;
      if (++lo > 4294967295) {
        lo = 0;
        if (++hi > 4294967295) {
          hi = 0;
        }
      }
    }
    return new _LongBits(lo, hi);
  }
  /**
   * Constructs new long bits from a number, long or string
   */
  static from(value) {
    if (typeof value === "number") {
      return _LongBits.fromNumber(value);
    }
    if (typeof value === "bigint") {
      return _LongBits.fromBigInt(value);
    }
    if (typeof value === "string") {
      return _LongBits.fromBigInt(BigInt(value));
    }
    return value.low != null || value.high != null ? new _LongBits(value.low >>> 0, value.high >>> 0) : zero;
  }
};
var zero = new LongBits(0, 0);
zero.toBigInt = function() {
  return 0n;
};
zero.zzEncode = zero.zzDecode = function() {
  return this;
};
zero.length = function() {
  return 1;
};
var TWO_32 = 4294967296n;

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/utf8.js
function length(string4) {
  let len = 0;
  let c = 0;
  for (let i = 0; i < string4.length; ++i) {
    c = string4.charCodeAt(i);
    if (c < 128) {
      len += 1;
    } else if (c < 2048) {
      len += 2;
    } else if ((c & 64512) === 55296 && (string4.charCodeAt(i + 1) & 64512) === 56320) {
      ++i;
      len += 4;
    } else {
      len += 3;
    }
  }
  return len;
}
function read(buffer, start, end) {
  const len = end - start;
  if (len < 1) {
    return "";
  }
  let parts;
  const chunk = [];
  let i = 0;
  let t;
  while (start < end) {
    t = buffer[start++];
    if (t < 128) {
      chunk[i++] = t;
    } else if (t > 191 && t < 224) {
      chunk[i++] = (t & 31) << 6 | buffer[start++] & 63;
    } else if (t > 239 && t < 365) {
      t = ((t & 7) << 18 | (buffer[start++] & 63) << 12 | (buffer[start++] & 63) << 6 | buffer[start++] & 63) - 65536;
      chunk[i++] = 55296 + (t >> 10);
      chunk[i++] = 56320 + (t & 1023);
    } else {
      chunk[i++] = (t & 15) << 12 | (buffer[start++] & 63) << 6 | buffer[start++] & 63;
    }
    if (i > 8191) {
      (parts ?? (parts = [])).push(String.fromCharCode.apply(String, chunk));
      i = 0;
    }
  }
  if (parts != null) {
    if (i > 0) {
      parts.push(String.fromCharCode.apply(String, chunk.slice(0, i)));
    }
    return parts.join("");
  }
  return String.fromCharCode.apply(String, chunk.slice(0, i));
}
function write(string4, buffer, offset) {
  const start = offset;
  let c1;
  let c2;
  for (let i = 0; i < string4.length; ++i) {
    c1 = string4.charCodeAt(i);
    if (c1 < 128) {
      buffer[offset++] = c1;
    } else if (c1 < 2048) {
      buffer[offset++] = c1 >> 6 | 192;
      buffer[offset++] = c1 & 63 | 128;
    } else if ((c1 & 64512) === 55296 && ((c2 = string4.charCodeAt(i + 1)) & 64512) === 56320) {
      c1 = 65536 + ((c1 & 1023) << 10) + (c2 & 1023);
      ++i;
      buffer[offset++] = c1 >> 18 | 240;
      buffer[offset++] = c1 >> 12 & 63 | 128;
      buffer[offset++] = c1 >> 6 & 63 | 128;
      buffer[offset++] = c1 & 63 | 128;
    } else {
      buffer[offset++] = c1 >> 12 | 224;
      buffer[offset++] = c1 >> 6 & 63 | 128;
      buffer[offset++] = c1 & 63 | 128;
    }
  }
  return offset - start;
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/reader.js
function indexOutOfRange(reader, writeLength) {
  return RangeError(`index out of range: ${reader.pos} + ${writeLength ?? 1} > ${reader.len}`);
}
function readFixed32End(buf, end) {
  return (buf[end - 4] | buf[end - 3] << 8 | buf[end - 2] << 16 | buf[end - 1] << 24) >>> 0;
}
var Uint8ArrayReader = class {
  buf;
  pos;
  len;
  _slice = Uint8Array.prototype.subarray;
  constructor(buffer) {
    this.buf = buffer;
    this.pos = 0;
    this.len = buffer.length;
  }
  /**
   * Reads a varint as an unsigned 32 bit value
   */
  uint32() {
    let value = 4294967295;
    value = (this.buf[this.pos] & 127) >>> 0;
    if (this.buf[this.pos++] < 128) {
      return value;
    }
    value = (value | (this.buf[this.pos] & 127) << 7) >>> 0;
    if (this.buf[this.pos++] < 128) {
      return value;
    }
    value = (value | (this.buf[this.pos] & 127) << 14) >>> 0;
    if (this.buf[this.pos++] < 128) {
      return value;
    }
    value = (value | (this.buf[this.pos] & 127) << 21) >>> 0;
    if (this.buf[this.pos++] < 128) {
      return value;
    }
    value = (value | (this.buf[this.pos] & 15) << 28) >>> 0;
    if (this.buf[this.pos++] < 128) {
      return value;
    }
    if ((this.pos += 5) > this.len) {
      this.pos = this.len;
      throw indexOutOfRange(this, 10);
    }
    return value;
  }
  /**
   * Reads a varint as a signed 32 bit value
   */
  int32() {
    return this.uint32() | 0;
  }
  /**
   * Reads a zig-zag encoded varint as a signed 32 bit value
   */
  sint32() {
    const value = this.uint32();
    return value >>> 1 ^ -(value & 1) | 0;
  }
  /**
   * Reads a varint as a boolean
   */
  bool() {
    return this.uint32() !== 0;
  }
  /**
   * Reads fixed 32 bits as an unsigned 32 bit integer
   */
  fixed32() {
    if (this.pos + 4 > this.len) {
      throw indexOutOfRange(this, 4);
    }
    const res = readFixed32End(this.buf, this.pos += 4);
    return res;
  }
  /**
   * Reads fixed 32 bits as a signed 32 bit integer
   */
  sfixed32() {
    if (this.pos + 4 > this.len) {
      throw indexOutOfRange(this, 4);
    }
    const res = readFixed32End(this.buf, this.pos += 4) | 0;
    return res;
  }
  /**
   * Reads a float (32 bit) as a number
   */
  float() {
    if (this.pos + 4 > this.len) {
      throw indexOutOfRange(this, 4);
    }
    const value = readFloatLE(this.buf, this.pos);
    this.pos += 4;
    return value;
  }
  /**
   * Reads a double (64 bit float) as a number
   */
  double() {
    if (this.pos + 8 > this.len) {
      throw indexOutOfRange(this, 4);
    }
    const value = readDoubleLE(this.buf, this.pos);
    this.pos += 8;
    return value;
  }
  /**
   * Reads a sequence of bytes preceded by its length as a varint
   */
  bytes() {
    const length6 = this.uint32();
    const start = this.pos;
    const end = this.pos + length6;
    if (end > this.len) {
      throw indexOutOfRange(this, length6);
    }
    this.pos += length6;
    return start === end ? new Uint8Array(0) : this.buf.subarray(start, end);
  }
  /**
   * Reads a string preceded by its byte length as a varint
   */
  string() {
    const bytes = this.bytes();
    return read(bytes, 0, bytes.length);
  }
  /**
   * Skips the specified number of bytes if specified, otherwise skips a varint
   */
  skip(length6) {
    if (typeof length6 === "number") {
      if (this.pos + length6 > this.len) {
        throw indexOutOfRange(this, length6);
      }
      this.pos += length6;
    } else {
      do {
        if (this.pos >= this.len) {
          throw indexOutOfRange(this);
        }
      } while ((this.buf[this.pos++] & 128) !== 0);
    }
    return this;
  }
  /**
   * Skips the next element of the specified wire type
   */
  skipType(wireType) {
    switch (wireType) {
      case 0:
        this.skip();
        break;
      case 1:
        this.skip(8);
        break;
      case 2:
        this.skip(this.uint32());
        break;
      case 3:
        while ((wireType = this.uint32() & 7) !== 4) {
          this.skipType(wireType);
        }
        break;
      case 5:
        this.skip(4);
        break;
      /* istanbul ignore next */
      default:
        throw Error(`invalid wire type ${wireType} at offset ${this.pos}`);
    }
    return this;
  }
  readLongVarint() {
    const bits = new LongBits(0, 0);
    let i = 0;
    if (this.len - this.pos > 4) {
      for (; i < 4; ++i) {
        bits.lo = (bits.lo | (this.buf[this.pos] & 127) << i * 7) >>> 0;
        if (this.buf[this.pos++] < 128) {
          return bits;
        }
      }
      bits.lo = (bits.lo | (this.buf[this.pos] & 127) << 28) >>> 0;
      bits.hi = (bits.hi | (this.buf[this.pos] & 127) >> 4) >>> 0;
      if (this.buf[this.pos++] < 128) {
        return bits;
      }
      i = 0;
    } else {
      for (; i < 3; ++i) {
        if (this.pos >= this.len) {
          throw indexOutOfRange(this);
        }
        bits.lo = (bits.lo | (this.buf[this.pos] & 127) << i * 7) >>> 0;
        if (this.buf[this.pos++] < 128) {
          return bits;
        }
      }
      bits.lo = (bits.lo | (this.buf[this.pos++] & 127) << i * 7) >>> 0;
      return bits;
    }
    if (this.len - this.pos > 4) {
      for (; i < 5; ++i) {
        bits.hi = (bits.hi | (this.buf[this.pos] & 127) << i * 7 + 3) >>> 0;
        if (this.buf[this.pos++] < 128) {
          return bits;
        }
      }
    } else {
      for (; i < 5; ++i) {
        if (this.pos >= this.len) {
          throw indexOutOfRange(this);
        }
        bits.hi = (bits.hi | (this.buf[this.pos] & 127) << i * 7 + 3) >>> 0;
        if (this.buf[this.pos++] < 128) {
          return bits;
        }
      }
    }
    throw Error("invalid varint encoding");
  }
  readFixed64() {
    if (this.pos + 8 > this.len) {
      throw indexOutOfRange(this, 8);
    }
    const lo = readFixed32End(this.buf, this.pos += 4);
    const hi = readFixed32End(this.buf, this.pos += 4);
    return new LongBits(lo, hi);
  }
  /**
   * Reads a varint as a signed 64 bit value
   */
  int64() {
    return this.readLongVarint().toBigInt();
  }
  /**
   * Reads a varint as a signed 64 bit value returned as a possibly unsafe
   * JavaScript number
   */
  int64Number() {
    return this.readLongVarint().toNumber();
  }
  /**
   * Reads a varint as a signed 64 bit value returned as a string
   */
  int64String() {
    return this.readLongVarint().toString();
  }
  /**
   * Reads a varint as an unsigned 64 bit value
   */
  uint64() {
    return this.readLongVarint().toBigInt(true);
  }
  /**
   * Reads a varint as an unsigned 64 bit value returned as a possibly unsafe
   * JavaScript number
   */
  uint64Number() {
    const value = decodeUint8Array(this.buf, this.pos);
    this.pos += encodingLength(value);
    return value;
  }
  /**
   * Reads a varint as an unsigned 64 bit value returned as a string
   */
  uint64String() {
    return this.readLongVarint().toString(true);
  }
  /**
   * Reads a zig-zag encoded varint as a signed 64 bit value
   */
  sint64() {
    return this.readLongVarint().zzDecode().toBigInt();
  }
  /**
   * Reads a zig-zag encoded varint as a signed 64 bit value returned as a
   * possibly unsafe JavaScript number
   */
  sint64Number() {
    return this.readLongVarint().zzDecode().toNumber();
  }
  /**
   * Reads a zig-zag encoded varint as a signed 64 bit value returned as a
   * string
   */
  sint64String() {
    return this.readLongVarint().zzDecode().toString();
  }
  /**
   * Reads fixed 64 bits
   */
  fixed64() {
    return this.readFixed64().toBigInt();
  }
  /**
   * Reads fixed 64 bits returned as a possibly unsafe JavaScript number
   */
  fixed64Number() {
    return this.readFixed64().toNumber();
  }
  /**
   * Reads fixed 64 bits returned as a string
   */
  fixed64String() {
    return this.readFixed64().toString();
  }
  /**
   * Reads zig-zag encoded fixed 64 bits
   */
  sfixed64() {
    return this.readFixed64().toBigInt();
  }
  /**
   * Reads zig-zag encoded fixed 64 bits returned as a possibly unsafe
   * JavaScript number
   */
  sfixed64Number() {
    return this.readFixed64().toNumber();
  }
  /**
   * Reads zig-zag encoded fixed 64 bits returned as a string
   */
  sfixed64String() {
    return this.readFixed64().toString();
  }
};
function createReader(buf) {
  return new Uint8ArrayReader(buf instanceof Uint8Array ? buf : buf.subarray());
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/decode.js
function decodeMessage(buf, codec, opts) {
  const reader = createReader(buf);
  return codec.decode(reader, void 0, opts);
}

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/from-string.node.js
import { Buffer as Buffer3 } from "node:buffer";

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base10.js
var base10_exports = {};
__export(base10_exports, {
  base10: () => base10
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bytes.js
var empty = new Uint8Array(0);
function equals(aa, bb) {
  if (aa === bb) {
    return true;
  }
  if (aa.byteLength !== bb.byteLength) {
    return false;
  }
  for (let ii = 0; ii < aa.byteLength; ii++) {
    if (aa[ii] !== bb[ii]) {
      return false;
    }
  }
  return true;
}
function coerce(o) {
  if (o instanceof Uint8Array && o.constructor.name === "Uint8Array") {
    return o;
  }
  if (o instanceof ArrayBuffer) {
    return new Uint8Array(o);
  }
  if (ArrayBuffer.isView(o)) {
    return new Uint8Array(o.buffer, o.byteOffset, o.byteLength);
  }
  throw new Error("Unknown type, must be binary type");
}
function fromString(str) {
  return new TextEncoder().encode(str);
}
function toString(b) {
  return new TextDecoder().decode(b);
}

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/vendor/base-x.js
function base(ALPHABET, name6) {
  if (ALPHABET.length >= 255) {
    throw new TypeError("Alphabet too long");
  }
  var BASE_MAP = new Uint8Array(256);
  for (var j = 0; j < BASE_MAP.length; j++) {
    BASE_MAP[j] = 255;
  }
  for (var i = 0; i < ALPHABET.length; i++) {
    var x = ALPHABET.charAt(i);
    var xc = x.charCodeAt(0);
    if (BASE_MAP[xc] !== 255) {
      throw new TypeError(x + " is ambiguous");
    }
    BASE_MAP[xc] = i;
  }
  var BASE = ALPHABET.length;
  var LEADER = ALPHABET.charAt(0);
  var FACTOR = Math.log(BASE) / Math.log(256);
  var iFACTOR = Math.log(256) / Math.log(BASE);
  function encode17(source) {
    if (source instanceof Uint8Array)
      ;
    else if (ArrayBuffer.isView(source)) {
      source = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    } else if (Array.isArray(source)) {
      source = Uint8Array.from(source);
    }
    if (!(source instanceof Uint8Array)) {
      throw new TypeError("Expected Uint8Array");
    }
    if (source.length === 0) {
      return "";
    }
    var zeroes = 0;
    var length6 = 0;
    var pbegin = 0;
    var pend = source.length;
    while (pbegin !== pend && source[pbegin] === 0) {
      pbegin++;
      zeroes++;
    }
    var size = (pend - pbegin) * iFACTOR + 1 >>> 0;
    var b58 = new Uint8Array(size);
    while (pbegin !== pend) {
      var carry = source[pbegin];
      var i2 = 0;
      for (var it1 = size - 1; (carry !== 0 || i2 < length6) && it1 !== -1; it1--, i2++) {
        carry += 256 * b58[it1] >>> 0;
        b58[it1] = carry % BASE >>> 0;
        carry = carry / BASE >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      pbegin++;
    }
    var it2 = size - length6;
    while (it2 !== size && b58[it2] === 0) {
      it2++;
    }
    var str = LEADER.repeat(zeroes);
    for (; it2 < size; ++it2) {
      str += ALPHABET.charAt(b58[it2]);
    }
    return str;
  }
  function decodeUnsafe(source) {
    if (typeof source !== "string") {
      throw new TypeError("Expected String");
    }
    if (source.length === 0) {
      return new Uint8Array();
    }
    var psz = 0;
    if (source[psz] === " ") {
      return;
    }
    var zeroes = 0;
    var length6 = 0;
    while (source[psz] === LEADER) {
      zeroes++;
      psz++;
    }
    var size = (source.length - psz) * FACTOR + 1 >>> 0;
    var b256 = new Uint8Array(size);
    while (source[psz]) {
      var carry = BASE_MAP[source.charCodeAt(psz)];
      if (carry === 255) {
        return;
      }
      var i2 = 0;
      for (var it3 = size - 1; (carry !== 0 || i2 < length6) && it3 !== -1; it3--, i2++) {
        carry += BASE * b256[it3] >>> 0;
        b256[it3] = carry % 256 >>> 0;
        carry = carry / 256 >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      psz++;
    }
    if (source[psz] === " ") {
      return;
    }
    var it4 = size - length6;
    while (it4 !== size && b256[it4] === 0) {
      it4++;
    }
    var vch = new Uint8Array(zeroes + (size - it4));
    var j2 = zeroes;
    while (it4 !== size) {
      vch[j2++] = b256[it4++];
    }
    return vch;
  }
  function decode22(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode22
  };
}
var src = base;
var _brrp__multiformats_scope_baseX = src;
var base_x_default = _brrp__multiformats_scope_baseX;

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base.js
var Encoder = class {
  name;
  prefix;
  baseEncode;
  constructor(name6, prefix, baseEncode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
  }
  encode(bytes) {
    if (bytes instanceof Uint8Array) {
      return `${this.prefix}${this.baseEncode(bytes)}`;
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
var Decoder = class {
  name;
  prefix;
  baseDecode;
  prefixCodePoint;
  constructor(name6, prefix, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    const prefixCodePoint = prefix.codePointAt(0);
    if (prefixCodePoint === void 0) {
      throw new Error("Invalid prefix character");
    }
    this.prefixCodePoint = prefixCodePoint;
    this.baseDecode = baseDecode;
  }
  decode(text) {
    if (typeof text === "string") {
      if (text.codePointAt(0) !== this.prefixCodePoint) {
        throw Error(`Unable to decode multibase string ${JSON.stringify(text)}, ${this.name} decoder only supports inputs prefixed with ${this.prefix}`);
      }
      return this.baseDecode(text.slice(this.prefix.length));
    } else {
      throw Error("Can only multibase decode strings");
    }
  }
  or(decoder) {
    return or(this, decoder);
  }
};
var ComposedDecoder = class {
  decoders;
  constructor(decoders) {
    this.decoders = decoders;
  }
  or(decoder) {
    return or(this, decoder);
  }
  decode(input) {
    const prefix = input[0];
    const decoder = this.decoders[prefix];
    if (decoder != null) {
      return decoder.decode(input);
    } else {
      throw RangeError(`Unable to decode multibase string ${JSON.stringify(input)}, only inputs prefixed with ${Object.keys(this.decoders)} are supported`);
    }
  }
};
function or(left, right) {
  return new ComposedDecoder({
    ...left.decoders ?? { [left.prefix]: left },
    ...right.decoders ?? { [right.prefix]: right }
  });
}
var Codec = class {
  name;
  prefix;
  baseEncode;
  baseDecode;
  encoder;
  decoder;
  constructor(name6, prefix, baseEncode, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
    this.baseDecode = baseDecode;
    this.encoder = new Encoder(name6, prefix, baseEncode);
    this.decoder = new Decoder(name6, prefix, baseDecode);
  }
  encode(input) {
    return this.encoder.encode(input);
  }
  decode(input) {
    return this.decoder.decode(input);
  }
};
function from({ name: name6, prefix, encode: encode17, decode: decode22 }) {
  return new Codec(name6, prefix, encode17, decode22);
}
function baseX({ name: name6, prefix, alphabet: alphabet4 }) {
  const { encode: encode17, decode: decode22 } = base_x_default(alphabet4, name6);
  return from({
    prefix,
    name: name6,
    encode: encode17,
    decode: (text) => coerce(decode22(text))
  });
}
function decode(string4, alphabetIdx, bitsPerChar, name6) {
  let end = string4.length;
  while (string4[end - 1] === "=") {
    --end;
  }
  const out = new Uint8Array(end * bitsPerChar / 8 | 0);
  let bits = 0;
  let buffer = 0;
  let written = 0;
  for (let i = 0; i < end; ++i) {
    const value = alphabetIdx[string4[i]];
    if (value === void 0) {
      throw new SyntaxError(`Non-${name6} character`);
    }
    buffer = buffer << bitsPerChar | value;
    bits += bitsPerChar;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = 255 & buffer >> bits;
    }
  }
  if (bits >= bitsPerChar || (255 & buffer << 8 - bits) !== 0) {
    throw new SyntaxError("Unexpected end of data");
  }
  return out;
}
function encode(data, alphabet4, bitsPerChar) {
  const pad = alphabet4[alphabet4.length - 1] === "=";
  const mask = (1 << bitsPerChar) - 1;
  let out = "";
  let bits = 0;
  let buffer = 0;
  for (let i = 0; i < data.length; ++i) {
    buffer = buffer << 8 | data[i];
    bits += 8;
    while (bits > bitsPerChar) {
      bits -= bitsPerChar;
      out += alphabet4[mask & buffer >> bits];
    }
  }
  if (bits !== 0) {
    out += alphabet4[mask & buffer << bitsPerChar - bits];
  }
  if (pad) {
    while ((out.length * bitsPerChar & 7) !== 0) {
      out += "=";
    }
  }
  return out;
}
function createAlphabetIdx(alphabet4) {
  const alphabetIdx = {};
  for (let i = 0; i < alphabet4.length; ++i) {
    alphabetIdx[alphabet4[i]] = i;
  }
  return alphabetIdx;
}
function rfc4648({ name: name6, prefix, bitsPerChar, alphabet: alphabet4 }) {
  const alphabetIdx = createAlphabetIdx(alphabet4);
  return from({
    prefix,
    name: name6,
    encode(input) {
      return encode(input, alphabet4, bitsPerChar);
    },
    decode(input) {
      return decode(input, alphabetIdx, bitsPerChar, name6);
    }
  });
}

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base10.js
var base10 = baseX({
  prefix: "9",
  name: "base10",
  alphabet: "0123456789"
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base16.js
var base16_exports = {};
__export(base16_exports, {
  base16: () => base16,
  base16upper: () => base16upper
});
var base16 = rfc4648({
  prefix: "f",
  name: "base16",
  alphabet: "0123456789abcdef",
  bitsPerChar: 4
});
var base16upper = rfc4648({
  prefix: "F",
  name: "base16upper",
  alphabet: "0123456789ABCDEF",
  bitsPerChar: 4
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base2.js
var base2_exports = {};
__export(base2_exports, {
  base2: () => base2
});
var base2 = rfc4648({
  prefix: "0",
  name: "base2",
  alphabet: "01",
  bitsPerChar: 1
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base256emoji.js
var base256emoji_exports = {};
__export(base256emoji_exports, {
  base256emoji: () => base256emoji
});
var alphabet = Array.from("\u{1F680}\u{1FA90}\u2604\u{1F6F0}\u{1F30C}\u{1F311}\u{1F312}\u{1F313}\u{1F314}\u{1F315}\u{1F316}\u{1F317}\u{1F318}\u{1F30D}\u{1F30F}\u{1F30E}\u{1F409}\u2600\u{1F4BB}\u{1F5A5}\u{1F4BE}\u{1F4BF}\u{1F602}\u2764\u{1F60D}\u{1F923}\u{1F60A}\u{1F64F}\u{1F495}\u{1F62D}\u{1F618}\u{1F44D}\u{1F605}\u{1F44F}\u{1F601}\u{1F525}\u{1F970}\u{1F494}\u{1F496}\u{1F499}\u{1F622}\u{1F914}\u{1F606}\u{1F644}\u{1F4AA}\u{1F609}\u263A\u{1F44C}\u{1F917}\u{1F49C}\u{1F614}\u{1F60E}\u{1F607}\u{1F339}\u{1F926}\u{1F389}\u{1F49E}\u270C\u2728\u{1F937}\u{1F631}\u{1F60C}\u{1F338}\u{1F64C}\u{1F60B}\u{1F497}\u{1F49A}\u{1F60F}\u{1F49B}\u{1F642}\u{1F493}\u{1F929}\u{1F604}\u{1F600}\u{1F5A4}\u{1F603}\u{1F4AF}\u{1F648}\u{1F447}\u{1F3B6}\u{1F612}\u{1F92D}\u2763\u{1F61C}\u{1F48B}\u{1F440}\u{1F62A}\u{1F611}\u{1F4A5}\u{1F64B}\u{1F61E}\u{1F629}\u{1F621}\u{1F92A}\u{1F44A}\u{1F973}\u{1F625}\u{1F924}\u{1F449}\u{1F483}\u{1F633}\u270B\u{1F61A}\u{1F61D}\u{1F634}\u{1F31F}\u{1F62C}\u{1F643}\u{1F340}\u{1F337}\u{1F63B}\u{1F613}\u2B50\u2705\u{1F97A}\u{1F308}\u{1F608}\u{1F918}\u{1F4A6}\u2714\u{1F623}\u{1F3C3}\u{1F490}\u2639\u{1F38A}\u{1F498}\u{1F620}\u261D\u{1F615}\u{1F33A}\u{1F382}\u{1F33B}\u{1F610}\u{1F595}\u{1F49D}\u{1F64A}\u{1F639}\u{1F5E3}\u{1F4AB}\u{1F480}\u{1F451}\u{1F3B5}\u{1F91E}\u{1F61B}\u{1F534}\u{1F624}\u{1F33C}\u{1F62B}\u26BD\u{1F919}\u2615\u{1F3C6}\u{1F92B}\u{1F448}\u{1F62E}\u{1F646}\u{1F37B}\u{1F343}\u{1F436}\u{1F481}\u{1F632}\u{1F33F}\u{1F9E1}\u{1F381}\u26A1\u{1F31E}\u{1F388}\u274C\u270A\u{1F44B}\u{1F630}\u{1F928}\u{1F636}\u{1F91D}\u{1F6B6}\u{1F4B0}\u{1F353}\u{1F4A2}\u{1F91F}\u{1F641}\u{1F6A8}\u{1F4A8}\u{1F92C}\u2708\u{1F380}\u{1F37A}\u{1F913}\u{1F619}\u{1F49F}\u{1F331}\u{1F616}\u{1F476}\u{1F974}\u25B6\u27A1\u2753\u{1F48E}\u{1F4B8}\u2B07\u{1F628}\u{1F31A}\u{1F98B}\u{1F637}\u{1F57A}\u26A0\u{1F645}\u{1F61F}\u{1F635}\u{1F44E}\u{1F932}\u{1F920}\u{1F927}\u{1F4CC}\u{1F535}\u{1F485}\u{1F9D0}\u{1F43E}\u{1F352}\u{1F617}\u{1F911}\u{1F30A}\u{1F92F}\u{1F437}\u260E\u{1F4A7}\u{1F62F}\u{1F486}\u{1F446}\u{1F3A4}\u{1F647}\u{1F351}\u2744\u{1F334}\u{1F4A3}\u{1F438}\u{1F48C}\u{1F4CD}\u{1F940}\u{1F922}\u{1F445}\u{1F4A1}\u{1F4A9}\u{1F450}\u{1F4F8}\u{1F47B}\u{1F910}\u{1F92E}\u{1F3BC}\u{1F975}\u{1F6A9}\u{1F34E}\u{1F34A}\u{1F47C}\u{1F48D}\u{1F4E3}\u{1F942}");
var alphabetBytesToChars = alphabet.reduce((p, c, i) => {
  p[i] = c;
  return p;
}, []);
var alphabetCharsToBytes = alphabet.reduce((p, c, i) => {
  const codePoint = c.codePointAt(0);
  if (codePoint == null) {
    throw new Error(`Invalid character: ${c}`);
  }
  p[codePoint] = i;
  return p;
}, []);
function encode2(data) {
  return data.reduce((p, c) => {
    p += alphabetBytesToChars[c];
    return p;
  }, "");
}
function decode2(str) {
  const byts = [];
  for (const char of str) {
    const codePoint = char.codePointAt(0);
    if (codePoint == null) {
      throw new Error(`Invalid character: ${char}`);
    }
    const byt = alphabetCharsToBytes[codePoint];
    if (byt == null) {
      throw new Error(`Non-base256emoji character: ${char}`);
    }
    byts.push(byt);
  }
  return new Uint8Array(byts);
}
var base256emoji = from({
  prefix: "\u{1F680}",
  name: "base256emoji",
  encode: encode2,
  decode: decode2
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base32.js
var base32_exports = {};
__export(base32_exports, {
  base32: () => base32,
  base32hex: () => base32hex,
  base32hexpad: () => base32hexpad,
  base32hexpadupper: () => base32hexpadupper,
  base32hexupper: () => base32hexupper,
  base32pad: () => base32pad,
  base32padupper: () => base32padupper,
  base32upper: () => base32upper,
  base32z: () => base32z
});
var base32 = rfc4648({
  prefix: "b",
  name: "base32",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567",
  bitsPerChar: 5
});
var base32upper = rfc4648({
  prefix: "B",
  name: "base32upper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  bitsPerChar: 5
});
var base32pad = rfc4648({
  prefix: "c",
  name: "base32pad",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567=",
  bitsPerChar: 5
});
var base32padupper = rfc4648({
  prefix: "C",
  name: "base32padupper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567=",
  bitsPerChar: 5
});
var base32hex = rfc4648({
  prefix: "v",
  name: "base32hex",
  alphabet: "0123456789abcdefghijklmnopqrstuv",
  bitsPerChar: 5
});
var base32hexupper = rfc4648({
  prefix: "V",
  name: "base32hexupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  bitsPerChar: 5
});
var base32hexpad = rfc4648({
  prefix: "t",
  name: "base32hexpad",
  alphabet: "0123456789abcdefghijklmnopqrstuv=",
  bitsPerChar: 5
});
var base32hexpadupper = rfc4648({
  prefix: "T",
  name: "base32hexpadupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV=",
  bitsPerChar: 5
});
var base32z = rfc4648({
  prefix: "h",
  name: "base32z",
  alphabet: "ybndrfg8ejkmcpqxot1uwisza345h769",
  bitsPerChar: 5
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base36.js
var base36_exports = {};
__export(base36_exports, {
  base36: () => base36,
  base36upper: () => base36upper
});
var base36 = baseX({
  prefix: "k",
  name: "base36",
  alphabet: "0123456789abcdefghijklmnopqrstuvwxyz"
});
var base36upper = baseX({
  prefix: "K",
  name: "base36upper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base58.js
var base58_exports = {};
__export(base58_exports, {
  base58btc: () => base58btc,
  base58flickr: () => base58flickr
});
var base58btc = baseX({
  name: "base58btc",
  prefix: "z",
  alphabet: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
});
var base58flickr = baseX({
  name: "base58flickr",
  prefix: "Z",
  alphabet: "123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base64.js
var base64_exports = {};
__export(base64_exports, {
  base64: () => base64,
  base64pad: () => base64pad,
  base64url: () => base64url,
  base64urlpad: () => base64urlpad
});
var base64 = rfc4648({
  prefix: "m",
  name: "base64",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
  bitsPerChar: 6
});
var base64pad = rfc4648({
  prefix: "M",
  name: "base64pad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=",
  bitsPerChar: 6
});
var base64url = rfc4648({
  prefix: "u",
  name: "base64url",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
  bitsPerChar: 6
});
var base64urlpad = rfc4648({
  prefix: "U",
  name: "base64urlpad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=",
  bitsPerChar: 6
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/base8.js
var base8_exports = {};
__export(base8_exports, {
  base8: () => base8
});
var base8 = rfc4648({
  prefix: "7",
  name: "base8",
  alphabet: "01234567",
  bitsPerChar: 3
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/bases/identity.js
var identity_exports = {};
__export(identity_exports, {
  identity: () => identity
});
var identity = from({
  prefix: "\0",
  name: "identity",
  encode: (buf) => toString(buf),
  decode: (str) => fromString(str)
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/codecs/json.js
var textEncoder = new TextEncoder();
var textDecoder = new TextDecoder();

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/identity.js
var identity_exports2 = {};
__export(identity_exports2, {
  identity: () => identity2
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/vendor/varint.js
var encode_1 = encode3;
var MSB2 = 128;
var REST2 = 127;
var MSBALL = ~REST2;
var INT = Math.pow(2, 31);
function encode3(num, out, offset) {
  out = out || [];
  offset = offset || 0;
  var oldOffset = offset;
  while (num >= INT) {
    out[offset++] = num & 255 | MSB2;
    num /= 128;
  }
  while (num & MSBALL) {
    out[offset++] = num & 255 | MSB2;
    num >>>= 7;
  }
  out[offset] = num | 0;
  encode3.bytes = offset - oldOffset + 1;
  return out;
}
var decode3 = read2;
var MSB$1 = 128;
var REST$1 = 127;
function read2(buf, offset) {
  var res = 0, offset = offset || 0, shift = 0, counter = offset, b, l = buf.length;
  do {
    if (counter >= l) {
      read2.bytes = 0;
      throw new RangeError("Could not decode varint");
    }
    b = buf[counter++];
    res += shift < 28 ? (b & REST$1) << shift : (b & REST$1) * Math.pow(2, shift);
    shift += 7;
  } while (b >= MSB$1);
  read2.bytes = counter - offset;
  return res;
}
var N12 = Math.pow(2, 7);
var N22 = Math.pow(2, 14);
var N32 = Math.pow(2, 21);
var N42 = Math.pow(2, 28);
var N52 = Math.pow(2, 35);
var N62 = Math.pow(2, 42);
var N72 = Math.pow(2, 49);
var N8 = Math.pow(2, 56);
var N9 = Math.pow(2, 63);
var length2 = function(value) {
  return value < N12 ? 1 : value < N22 ? 2 : value < N32 ? 3 : value < N42 ? 4 : value < N52 ? 5 : value < N62 ? 6 : value < N72 ? 7 : value < N8 ? 8 : value < N9 ? 9 : 10;
};
var varint = {
  encode: encode_1,
  decode: decode3,
  encodingLength: length2
};
var _brrp_varint = varint;
var varint_default = _brrp_varint;

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/varint.js
function decode4(data, offset = 0) {
  const code6 = varint_default.decode(data, offset);
  return [code6, varint_default.decode.bytes];
}
function encodeTo(int, target, offset = 0) {
  varint_default.encode(int, target, offset);
  return target;
}
function encodingLength2(int) {
  return varint_default.encodingLength(int);
}

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/digest.js
function create(code6, digest4) {
  const size = digest4.byteLength;
  const sizeOffset = encodingLength2(code6);
  const digestOffset = sizeOffset + encodingLength2(size);
  const bytes = new Uint8Array(digestOffset + size);
  encodeTo(code6, bytes, 0);
  encodeTo(size, bytes, sizeOffset);
  bytes.set(digest4, digestOffset);
  return new Digest(code6, size, digest4, bytes);
}
function decode5(multihash) {
  const bytes = coerce(multihash);
  const [code6, sizeOffset] = decode4(bytes);
  const [size, digestOffset] = decode4(bytes.subarray(sizeOffset));
  const digest4 = bytes.subarray(sizeOffset + digestOffset);
  if (digest4.byteLength !== size) {
    throw new Error("Incorrect length");
  }
  return new Digest(code6, size, digest4, bytes);
}
function equals2(a, b) {
  if (a === b) {
    return true;
  } else {
    const data = b;
    return a.code === data.code && a.size === data.size && data.bytes instanceof Uint8Array && equals(a.bytes, data.bytes);
  }
}
var Digest = class {
  code;
  size;
  digest;
  bytes;
  /**
   * Creates a multihash digest.
   */
  constructor(code6, size, digest4, bytes) {
    this.code = code6;
    this.size = size;
    this.digest = digest4;
    this.bytes = bytes;
  }
};

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/identity.js
var code = 0;
var name = "identity";
var encode4 = coerce;
function digest(input, options) {
  if (options?.truncate != null && options.truncate !== input.byteLength) {
    if (options.truncate < 0 || options.truncate > input.byteLength) {
      throw new Error(`Invalid truncate option, must be less than or equal to ${input.byteLength}`);
    }
    input = input.subarray(0, options.truncate);
  }
  return create(code, encode4(input));
}
var identity2 = { code, name, encode: encode4, digest };

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/sha2.js
var sha2_exports = {};
__export(sha2_exports, {
  sha256: () => sha256,
  sha512: () => sha512
});
import crypto from "crypto";

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/hasher.js
var DEFAULT_MIN_DIGEST_LENGTH = 20;
function from2({ name: name6, code: code6, encode: encode17, minDigestLength, maxDigestLength }) {
  return new Hasher(name6, code6, encode17, minDigestLength, maxDigestLength);
}
var Hasher = class {
  name;
  code;
  encode;
  minDigestLength;
  maxDigestLength;
  constructor(name6, code6, encode17, minDigestLength, maxDigestLength) {
    this.name = name6;
    this.code = code6;
    this.encode = encode17;
    this.minDigestLength = minDigestLength ?? DEFAULT_MIN_DIGEST_LENGTH;
    this.maxDigestLength = maxDigestLength;
  }
  digest(input, options) {
    if (options?.truncate != null) {
      if (options.truncate < this.minDigestLength) {
        throw new Error(`Invalid truncate option, must be greater than or equal to ${this.minDigestLength}`);
      }
      if (this.maxDigestLength != null && options.truncate > this.maxDigestLength) {
        throw new Error(`Invalid truncate option, must be less than or equal to ${this.maxDigestLength}`);
      }
    }
    if (input instanceof Uint8Array) {
      const result = this.encode(input);
      if (result instanceof Uint8Array) {
        return createDigest(result, this.code, options?.truncate);
      }
      return result.then((digest4) => createDigest(digest4, this.code, options?.truncate));
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
function createDigest(digest4, code6, truncate) {
  if (truncate != null && truncate !== digest4.byteLength) {
    if (truncate > digest4.byteLength) {
      throw new Error(`Invalid truncate option, must be less than or equal to ${digest4.byteLength}`);
    }
    digest4 = digest4.subarray(0, truncate);
  }
  return create(code6, digest4);
}

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/hashes/sha2.js
var sha256 = from2({
  name: "sha2-256",
  code: 18,
  encode: (input) => coerce(crypto.createHash("sha256").update(input).digest())
});
var sha512 = from2({
  name: "sha2-512",
  code: 19,
  encode: (input) => coerce(crypto.createHash("sha512").update(input).digest())
});

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/cid.js
function format(link, base6) {
  const { bytes, version } = link;
  switch (version) {
    case 0:
      return toStringV0(bytes, baseCache(link), base6 ?? base58btc.encoder);
    default:
      return toStringV1(bytes, baseCache(link), base6 ?? base32.encoder);
  }
}
var cache = /* @__PURE__ */ new WeakMap();
function baseCache(cid) {
  const baseCache5 = cache.get(cid);
  if (baseCache5 == null) {
    const baseCache6 = /* @__PURE__ */ new Map();
    cache.set(cid, baseCache6);
    return baseCache6;
  }
  return baseCache5;
}
var CID = class _CID {
  code;
  version;
  multihash;
  bytes;
  "/";
  /**
   * @param version - Version of the CID
   * @param code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param multihash - (Multi)hash of the of the content.
   */
  constructor(version, code6, multihash, bytes) {
    this.code = code6;
    this.version = version;
    this.multihash = multihash;
    this.bytes = bytes;
    this["/"] = bytes;
  }
  /**
   * Signalling `cid.asCID === cid` has been replaced with `cid['/'] === cid.bytes`
   * please either use `CID.asCID(cid)` or switch to new signalling mechanism
   *
   * @deprecated
   */
  get asCID() {
    return this;
  }
  // ArrayBufferView
  get byteOffset() {
    return this.bytes.byteOffset;
  }
  // ArrayBufferView
  get byteLength() {
    return this.bytes.byteLength;
  }
  toV0() {
    switch (this.version) {
      case 0: {
        return this;
      }
      case 1: {
        const { code: code6, multihash } = this;
        if (code6 !== DAG_PB_CODE) {
          throw new Error("Cannot convert a non dag-pb CID to CIDv0");
        }
        if (multihash.code !== SHA_256_CODE) {
          throw new Error("Cannot convert non sha2-256 multihash CID to CIDv0");
        }
        return _CID.createV0(multihash);
      }
      default: {
        throw Error(`Can not convert CID version ${this.version} to version 0. This is a bug please report`);
      }
    }
  }
  toV1() {
    switch (this.version) {
      case 0: {
        const { code: code6, digest: digest4 } = this.multihash;
        const multihash = create(code6, digest4);
        return _CID.createV1(this.code, multihash);
      }
      case 1: {
        return this;
      }
      default: {
        throw Error(`Can not convert CID version ${this.version} to version 1. This is a bug please report`);
      }
    }
  }
  equals(other) {
    return _CID.equals(this, other);
  }
  static equals(self, other) {
    const unknown = other;
    return unknown != null && self.code === unknown.code && self.version === unknown.version && equals2(self.multihash, unknown.multihash);
  }
  toString(base6) {
    return format(this, base6);
  }
  toJSON() {
    return { "/": format(this) };
  }
  link() {
    return this;
  }
  [Symbol.toStringTag] = "CID";
  // Legacy
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `CID(${this.toString()})`;
  }
  /**
   * Takes any input `value` and returns a `CID` instance if it was
   * a `CID` otherwise returns `null`. If `value` is instanceof `CID`
   * it will return value back. If `value` is not instance of this CID
   * class, but is compatible CID it will return new instance of this
   * `CID` class. Otherwise returns null.
   *
   * This allows two different incompatible versions of CID library to
   * co-exist and interop as long as binary interface is compatible.
   */
  static asCID(input) {
    if (input == null) {
      return null;
    }
    const value = input;
    if (value instanceof _CID) {
      return value;
    } else if (value["/"] != null && value["/"] === value.bytes || value.asCID === value) {
      const { version, code: code6, multihash, bytes } = value;
      return new _CID(version, code6, multihash, bytes ?? encodeCID(version, code6, multihash.bytes));
    } else if (value[cidSymbol] === true) {
      const { version, multihash, code: code6 } = value;
      const digest4 = decode5(multihash);
      return _CID.create(version, code6, digest4);
    } else {
      return null;
    }
  }
  /**
   * @param version - Version of the CID
   * @param code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param digest - (Multi)hash of the of the content.
   */
  static create(version, code6, digest4) {
    if (typeof code6 !== "number") {
      throw new Error("String codecs are no longer supported");
    }
    if (!(digest4.bytes instanceof Uint8Array)) {
      throw new Error("Invalid digest");
    }
    switch (version) {
      case 0: {
        if (code6 !== DAG_PB_CODE) {
          throw new Error(`Version 0 CID must use dag-pb (code: ${DAG_PB_CODE}) block encoding`);
        } else {
          return new _CID(version, code6, digest4, digest4.bytes);
        }
      }
      case 1: {
        const bytes = encodeCID(version, code6, digest4.bytes);
        return new _CID(version, code6, digest4, bytes);
      }
      default: {
        throw new Error("Invalid version");
      }
    }
  }
  /**
   * Simplified version of `create` for CIDv0.
   */
  static createV0(digest4) {
    return _CID.create(0, DAG_PB_CODE, digest4);
  }
  /**
   * Simplified version of `create` for CIDv1.
   *
   * @param code - Content encoding format code.
   * @param digest - Multihash of the content.
   */
  static createV1(code6, digest4) {
    return _CID.create(1, code6, digest4);
  }
  /**
   * Decoded a CID from its binary representation. The byte array must contain
   * only the CID with no additional bytes.
   *
   * An error will be thrown if the bytes provided do not contain a valid
   * binary representation of a CID.
   */
  static decode(bytes) {
    const [cid, remainder] = _CID.decodeFirst(bytes);
    if (remainder.length !== 0) {
      throw new Error("Incorrect length");
    }
    return cid;
  }
  /**
   * Decoded a CID from its binary representation at the beginning of a byte
   * array.
   *
   * Returns an array with the first element containing the CID and the second
   * element containing the remainder of the original byte array. The remainder
   * will be a zero-length byte array if the provided bytes only contained a
   * binary CID representation.
   */
  static decodeFirst(bytes) {
    const specs = _CID.inspectBytes(bytes);
    const prefixSize = specs.size - specs.multihashSize;
    const multihashBytes = coerce(bytes.subarray(prefixSize, prefixSize + specs.multihashSize));
    if (multihashBytes.byteLength !== specs.multihashSize) {
      throw new Error("Incorrect length");
    }
    const digestBytes = multihashBytes.subarray(specs.multihashSize - specs.digestSize);
    const digest4 = new Digest(specs.multihashCode, specs.digestSize, digestBytes, multihashBytes);
    const cid = specs.version === 0 ? _CID.createV0(digest4) : _CID.createV1(specs.codec, digest4);
    return [cid, bytes.subarray(specs.size)];
  }
  /**
   * Inspect the initial bytes of a CID to determine its properties.
   *
   * Involves decoding up to 4 varints. Typically this will require only 4 to 6
   * bytes but for larger multicodec code values and larger multihash digest
   * lengths these varints can be quite large. It is recommended that at least
   * 10 bytes be made available in the `initialBytes` argument for a complete
   * inspection.
   */
  static inspectBytes(initialBytes) {
    let offset = 0;
    const next = () => {
      const [i, length6] = decode4(initialBytes.subarray(offset));
      offset += length6;
      return i;
    };
    let version = next();
    let codec = DAG_PB_CODE;
    if (version === 18) {
      version = 0;
      offset = 0;
    } else {
      codec = next();
    }
    if (version !== 0 && version !== 1) {
      throw new RangeError(`Invalid CID version ${version}`);
    }
    const prefixSize = offset;
    const multihashCode = next();
    const digestSize = next();
    const size = offset + digestSize;
    const multihashSize = size - prefixSize;
    return { version, codec, multihashCode, digestSize, multihashSize, size };
  }
  /**
   * Takes cid in a string representation and creates an instance. If `base`
   * decoder is not provided will use a default from the configuration. It will
   * throw an error if encoding of the CID is not compatible with supplied (or
   * a default decoder).
   */
  static parse(source, base6) {
    const [prefix, bytes] = parseCIDtoBytes(source, base6);
    const cid = _CID.decode(bytes);
    if (cid.version === 0 && source[0] !== "Q") {
      throw Error("Version 0 CID string must not include multibase prefix");
    }
    baseCache(cid).set(prefix, source);
    return cid;
  }
};
function parseCIDtoBytes(source, base6) {
  switch (source[0]) {
    // CIDv0 is parsed differently
    case "Q": {
      const decoder = base6 ?? base58btc;
      return [
        base58btc.prefix,
        decoder.decode(`${base58btc.prefix}${source}`)
      ];
    }
    case base58btc.prefix: {
      const decoder = base6 ?? base58btc;
      return [base58btc.prefix, decoder.decode(source)];
    }
    case base32.prefix: {
      const decoder = base6 ?? base32;
      return [base32.prefix, decoder.decode(source)];
    }
    case base36.prefix: {
      const decoder = base6 ?? base36;
      return [base36.prefix, decoder.decode(source)];
    }
    default: {
      if (base6 == null) {
        throw Error("To parse non base32, base36 or base58btc encoded CID multibase decoder must be provided");
      }
      return [source[0], base6.decode(source)];
    }
  }
}
function toStringV0(bytes, cache5, base6) {
  const { prefix } = base6;
  if (prefix !== base58btc.prefix) {
    throw Error(`Cannot string encode V0 in ${base6.name} encoding`);
  }
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes).slice(1);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
}
function toStringV1(bytes, cache5, base6) {
  const { prefix } = base6;
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
}
var DAG_PB_CODE = 112;
var SHA_256_CODE = 18;
function encodeCID(version, code6, multihash) {
  const codeOffset = encodingLength2(version);
  const hashOffset = codeOffset + encodingLength2(code6);
  const bytes = new Uint8Array(hashOffset + multihash.byteLength);
  encodeTo(version, bytes, 0);
  encodeTo(code6, bytes, codeOffset);
  bytes.set(multihash, hashOffset);
  return bytes;
}
var cidSymbol = /* @__PURE__ */ Symbol.for("@ipld/js-cid/CID");

// node_modules/.pnpm/multiformats@13.4.2/node_modules/multiformats/dist/src/basics.js
var bases = { ...identity_exports, ...base2_exports, ...base8_exports, ...base10_exports, ...base16_exports, ...base32_exports, ...base36_exports, ...base58_exports, ...base64_exports, ...base256emoji_exports };
var hashes = { ...sha2_exports, ...identity_exports2 };

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/util/bases.js
function createCodec(name6, prefix, encode17, decode22) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode22
    }
  };
}
var string = createCodec("utf8", "u", (buf) => {
  const decoder = new TextDecoder("utf8");
  return "u" + decoder.decode(buf);
}, (str) => {
  const encoder = new TextEncoder();
  return encoder.encode(str.substring(1));
});
var ascii = createCodec("ascii", "a", (buf) => {
  let string4 = "a";
  for (let i = 0; i < buf.length; i++) {
    string4 += String.fromCharCode(buf[i]);
  }
  return string4;
}, (str) => {
  str = str.substring(1);
  const buf = allocUnsafe(str.length);
  for (let i = 0; i < str.length; i++) {
    buf[i] = str.charCodeAt(i);
  }
  return buf;
});
var BASES = {
  utf8: string,
  "utf-8": string,
  hex: bases.base16,
  latin1: ascii,
  ascii,
  binary: ascii,
  ...bases
};
var bases_default = BASES;

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/from-string.node.js
function fromString2(string4, encoding = "utf8") {
  const base6 = bases_default[encoding];
  if (base6 == null) {
    throw new Error(`Unsupported encoding "${encoding}"`);
  }
  if (encoding === "utf8" || encoding === "utf-8") {
    return asUint8Array(Buffer3.from(string4, "utf-8"));
  }
  return base6.decoder.decode(`${base6.prefix}${string4}`);
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/pool.js
function pool(size) {
  const SIZE = size ?? 8192;
  const MAX = SIZE >>> 1;
  let slab;
  let offset = SIZE;
  return function poolAlloc(size2) {
    if (size2 < 1 || size2 > MAX) {
      return allocUnsafe(size2);
    }
    if (offset + size2 > SIZE) {
      slab = allocUnsafe(SIZE);
      offset = 0;
    }
    const buf = slab.subarray(offset, offset += size2);
    if ((offset & 7) !== 0) {
      offset = (offset | 7) + 1;
    }
    return buf;
  };
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/utils/writer.js
var Op = class {
  /**
   * Function to call
   */
  fn;
  /**
   * Value byte length
   */
  len;
  /**
   * Next operation
   */
  next;
  /**
   * Value to write
   */
  val;
  constructor(fn, len, val) {
    this.fn = fn;
    this.len = len;
    this.next = void 0;
    this.val = val;
  }
};
function noop() {
}
var State = class {
  /**
   * Current head
   */
  head;
  /**
   * Current tail
   */
  tail;
  /**
   * Current buffer length
   */
  len;
  /**
   * Next state
   */
  next;
  constructor(writer) {
    this.head = writer.head;
    this.tail = writer.tail;
    this.len = writer.len;
    this.next = writer.states;
  }
};
var bufferPool = pool();
function alloc2(size) {
  if (globalThis.Buffer != null) {
    return allocUnsafe(size);
  }
  return bufferPool(size);
}
var Uint8ArrayWriter = class {
  /**
   * Current length
   */
  len;
  /**
   * Operations head
   */
  head;
  /**
   * Operations tail
   */
  tail;
  /**
   * Linked forked states
   */
  states;
  constructor() {
    this.len = 0;
    this.head = new Op(noop, 0, 0);
    this.tail = this.head;
    this.states = null;
  }
  /**
   * Pushes a new operation to the queue
   */
  _push(fn, len, val) {
    this.tail = this.tail.next = new Op(fn, len, val);
    this.len += len;
    return this;
  }
  /**
   * Writes an unsigned 32 bit value as a varint
   */
  uint32(value) {
    this.len += (this.tail = this.tail.next = new VarintOp((value = value >>> 0) < 128 ? 1 : value < 16384 ? 2 : value < 2097152 ? 3 : value < 268435456 ? 4 : 5, value)).len;
    return this;
  }
  /**
   * Writes a signed 32 bit value as a varint`
   */
  int32(value) {
    return value < 0 ? this._push(writeVarint64, 10, LongBits.fromNumber(value)) : this.uint32(value);
  }
  /**
   * Writes a 32 bit value as a varint, zig-zag encoded
   */
  sint32(value) {
    return this.uint32((value << 1 ^ value >> 31) >>> 0);
  }
  /**
   * Writes an unsigned 64 bit value as a varint
   */
  uint64(value) {
    const bits = LongBits.fromBigInt(value);
    return this._push(writeVarint64, bits.length(), bits);
  }
  /**
   * Writes an unsigned 64 bit value as a varint
   */
  uint64Number(value) {
    return this._push(encodeUint8Array, encodingLength(value), value);
  }
  /**
   * Writes an unsigned 64 bit value as a varint
   */
  uint64String(value) {
    return this.uint64(BigInt(value));
  }
  /**
   * Writes a signed 64 bit value as a varint
   */
  int64(value) {
    return this.uint64(value);
  }
  /**
   * Writes a signed 64 bit value as a varint
   */
  int64Number(value) {
    return this.uint64Number(value);
  }
  /**
   * Writes a signed 64 bit value as a varint
   */
  int64String(value) {
    return this.uint64String(value);
  }
  /**
   * Writes a signed 64 bit value as a varint, zig-zag encoded
   */
  sint64(value) {
    const bits = LongBits.fromBigInt(value).zzEncode();
    return this._push(writeVarint64, bits.length(), bits);
  }
  /**
   * Writes a signed 64 bit value as a varint, zig-zag encoded
   */
  sint64Number(value) {
    const bits = LongBits.fromNumber(value).zzEncode();
    return this._push(writeVarint64, bits.length(), bits);
  }
  /**
   * Writes a signed 64 bit value as a varint, zig-zag encoded
   */
  sint64String(value) {
    return this.sint64(BigInt(value));
  }
  /**
   * Writes a boolish value as a varint
   */
  bool(value) {
    return this._push(writeByte, 1, value ? 1 : 0);
  }
  /**
   * Writes an unsigned 32 bit value as fixed 32 bits
   */
  fixed32(value) {
    return this._push(writeFixed32, 4, value >>> 0);
  }
  /**
   * Writes a signed 32 bit value as fixed 32 bits
   */
  sfixed32(value) {
    return this.fixed32(value);
  }
  /**
   * Writes an unsigned 64 bit value as fixed 64 bits
   */
  fixed64(value) {
    const bits = LongBits.fromBigInt(value);
    return this._push(writeFixed32, 4, bits.lo)._push(writeFixed32, 4, bits.hi);
  }
  /**
   * Writes an unsigned 64 bit value as fixed 64 bits
   */
  fixed64Number(value) {
    const bits = LongBits.fromNumber(value);
    return this._push(writeFixed32, 4, bits.lo)._push(writeFixed32, 4, bits.hi);
  }
  /**
   * Writes an unsigned 64 bit value as fixed 64 bits
   */
  fixed64String(value) {
    return this.fixed64(BigInt(value));
  }
  /**
   * Writes a signed 64 bit value as fixed 64 bits
   */
  sfixed64(value) {
    return this.fixed64(value);
  }
  /**
   * Writes a signed 64 bit value as fixed 64 bits
   */
  sfixed64Number(value) {
    return this.fixed64Number(value);
  }
  /**
   * Writes a signed 64 bit value as fixed 64 bits
   */
  sfixed64String(value) {
    return this.fixed64String(value);
  }
  /**
   * Writes a float (32 bit)
   */
  float(value) {
    return this._push(writeFloatLE, 4, value);
  }
  /**
   * Writes a double (64 bit float).
   *
   * @function
   * @param {number} value - Value to write
   * @returns {Writer} `this`
   */
  double(value) {
    return this._push(writeDoubleLE, 8, value);
  }
  /**
   * Writes a sequence of bytes
   */
  bytes(value) {
    const len = value.length >>> 0;
    if (len === 0) {
      return this._push(writeByte, 1, 0);
    }
    return this.uint32(len)._push(writeBytes, len, value);
  }
  /**
   * Writes a string
   */
  string(value) {
    const len = length(value);
    return len !== 0 ? this.uint32(len)._push(write, len, value) : this._push(writeByte, 1, 0);
  }
  /**
   * Forks this writer's state by pushing it to a stack.
   * Calling {@link Writer#reset|reset} or {@link Writer#ldelim|ldelim} resets the writer to the previous state.
   */
  fork() {
    this.states = new State(this);
    this.head = this.tail = new Op(noop, 0, 0);
    this.len = 0;
    return this;
  }
  /**
   * Resets this instance to the last state
   */
  reset() {
    if (this.states != null) {
      this.head = this.states.head;
      this.tail = this.states.tail;
      this.len = this.states.len;
      this.states = this.states.next;
    } else {
      this.head = this.tail = new Op(noop, 0, 0);
      this.len = 0;
    }
    return this;
  }
  /**
   * Resets to the last state and appends the fork state's current write length as a varint followed by its operations.
   */
  ldelim() {
    const head = this.head;
    const tail = this.tail;
    const len = this.len;
    this.reset().uint32(len);
    if (len !== 0) {
      this.tail.next = head.next;
      this.tail = tail;
      this.len += len;
    }
    return this;
  }
  /**
   * Finishes the write operation
   */
  finish() {
    let head = this.head.next;
    const buf = alloc2(this.len);
    let pos = 0;
    while (head != null) {
      head.fn(head.val, buf, pos);
      pos += head.len;
      head = head.next;
    }
    return buf;
  }
};
function writeByte(val, buf, pos) {
  buf[pos] = val & 255;
}
function writeVarint32(val, buf, pos) {
  while (val > 127) {
    buf[pos++] = val & 127 | 128;
    val >>>= 7;
  }
  buf[pos] = val;
}
var VarintOp = class extends Op {
  next;
  constructor(len, val) {
    super(writeVarint32, len, val);
    this.next = void 0;
  }
};
function writeVarint64(val, buf, pos) {
  while (val.hi !== 0) {
    buf[pos++] = val.lo & 127 | 128;
    val.lo = (val.lo >>> 7 | val.hi << 25) >>> 0;
    val.hi >>>= 7;
  }
  while (val.lo > 127) {
    buf[pos++] = val.lo & 127 | 128;
    val.lo = val.lo >>> 7;
  }
  buf[pos++] = val.lo;
}
function writeFixed32(val, buf, pos) {
  buf[pos] = val & 255;
  buf[pos + 1] = val >>> 8 & 255;
  buf[pos + 2] = val >>> 16 & 255;
  buf[pos + 3] = val >>> 24;
}
function writeBytes(val, buf, pos) {
  buf.set(val, pos);
}
if (globalThis.Buffer != null) {
  Uint8ArrayWriter.prototype.bytes = function(value) {
    const len = value.length >>> 0;
    this.uint32(len);
    if (len > 0) {
      this._push(writeBytesBuffer, len, value);
    }
    return this;
  };
  Uint8ArrayWriter.prototype.string = function(value) {
    const len = globalThis.Buffer.byteLength(value);
    this.uint32(len);
    if (len > 0) {
      this._push(writeStringBuffer, len, value);
    }
    return this;
  };
}
function writeBytesBuffer(val, buf, pos) {
  buf.set(val, pos);
}
function writeStringBuffer(val, buf, pos) {
  if (val.length < 40) {
    write(val, buf, pos);
  } else if (buf.utf8Write != null) {
    buf.utf8Write(val, pos);
  } else {
    buf.set(fromString2(val), pos);
  }
}
function createWriter() {
  return new Uint8ArrayWriter();
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/encode.js
function encodeMessage(message2, codec) {
  const w = createWriter();
  codec.encode(message2, w, {
    lengthDelimited: false
  });
  return w.finish();
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/codec.js
var CODEC_TYPES;
(function(CODEC_TYPES2) {
  CODEC_TYPES2[CODEC_TYPES2["VARINT"] = 0] = "VARINT";
  CODEC_TYPES2[CODEC_TYPES2["BIT64"] = 1] = "BIT64";
  CODEC_TYPES2[CODEC_TYPES2["LENGTH_DELIMITED"] = 2] = "LENGTH_DELIMITED";
  CODEC_TYPES2[CODEC_TYPES2["START_GROUP"] = 3] = "START_GROUP";
  CODEC_TYPES2[CODEC_TYPES2["END_GROUP"] = 4] = "END_GROUP";
  CODEC_TYPES2[CODEC_TYPES2["BIT32"] = 5] = "BIT32";
})(CODEC_TYPES || (CODEC_TYPES = {}));
function createCodec2(name6, type, encode17, decode22) {
  return {
    name: name6,
    type,
    encode: encode17,
    decode: decode22
  };
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/codecs/enum.js
function enumeration(v) {
  function findValue(val) {
    if (v[val.toString()] == null) {
      throw new Error("Invalid enum value");
    }
    return v[val];
  }
  const encode17 = function enumEncode(val, writer) {
    const enumValue = findValue(val);
    writer.int32(enumValue);
  };
  const decode22 = function enumDecode(reader) {
    const val = reader.int32();
    return findValue(val);
  };
  return createCodec2("enum", CODEC_TYPES.VARINT, encode17, decode22);
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/codecs/message.js
function message(encode17, decode22) {
  return createCodec2("message", CODEC_TYPES.LENGTH_DELIMITED, encode17, decode22);
}

// node_modules/.pnpm/ipfs-unixfs@11.2.5/node_modules/ipfs-unixfs/dist/src/unixfs.js
var Data;
(function(Data2) {
  let DataType;
  (function(DataType2) {
    DataType2["Raw"] = "Raw";
    DataType2["Directory"] = "Directory";
    DataType2["File"] = "File";
    DataType2["Metadata"] = "Metadata";
    DataType2["Symlink"] = "Symlink";
    DataType2["HAMTShard"] = "HAMTShard";
  })(DataType = Data2.DataType || (Data2.DataType = {}));
  let __DataTypeValues;
  (function(__DataTypeValues2) {
    __DataTypeValues2[__DataTypeValues2["Raw"] = 0] = "Raw";
    __DataTypeValues2[__DataTypeValues2["Directory"] = 1] = "Directory";
    __DataTypeValues2[__DataTypeValues2["File"] = 2] = "File";
    __DataTypeValues2[__DataTypeValues2["Metadata"] = 3] = "Metadata";
    __DataTypeValues2[__DataTypeValues2["Symlink"] = 4] = "Symlink";
    __DataTypeValues2[__DataTypeValues2["HAMTShard"] = 5] = "HAMTShard";
  })(__DataTypeValues || (__DataTypeValues = {}));
  (function(DataType2) {
    DataType2.codec = () => {
      return enumeration(__DataTypeValues);
    };
  })(DataType = Data2.DataType || (Data2.DataType = {}));
  let _codec;
  Data2.codec = () => {
    if (_codec == null) {
      _codec = message((obj, w, opts = {}) => {
        if (opts.lengthDelimited !== false) {
          w.fork();
        }
        if (obj.Type != null) {
          w.uint32(8);
          Data2.DataType.codec().encode(obj.Type, w);
        }
        if (obj.Data != null) {
          w.uint32(18);
          w.bytes(obj.Data);
        }
        if (obj.filesize != null) {
          w.uint32(24);
          w.uint64(obj.filesize);
        }
        if (obj.blocksizes != null) {
          for (const value of obj.blocksizes) {
            w.uint32(32);
            w.uint64(value);
          }
        }
        if (obj.hashType != null) {
          w.uint32(40);
          w.uint64(obj.hashType);
        }
        if (obj.fanout != null) {
          w.uint32(48);
          w.uint64(obj.fanout);
        }
        if (obj.mode != null) {
          w.uint32(56);
          w.uint32(obj.mode);
        }
        if (obj.mtime != null) {
          w.uint32(66);
          UnixTime.codec().encode(obj.mtime, w);
        }
        if (opts.lengthDelimited !== false) {
          w.ldelim();
        }
      }, (reader, length6) => {
        const obj = {
          blocksizes: []
        };
        const end = length6 == null ? reader.len : reader.pos + length6;
        while (reader.pos < end) {
          const tag = reader.uint32();
          switch (tag >>> 3) {
            case 1:
              obj.Type = Data2.DataType.codec().decode(reader);
              break;
            case 2:
              obj.Data = reader.bytes();
              break;
            case 3:
              obj.filesize = reader.uint64();
              break;
            case 4:
              obj.blocksizes.push(reader.uint64());
              break;
            case 5:
              obj.hashType = reader.uint64();
              break;
            case 6:
              obj.fanout = reader.uint64();
              break;
            case 7:
              obj.mode = reader.uint32();
              break;
            case 8:
              obj.mtime = UnixTime.codec().decode(reader, reader.uint32());
              break;
            default:
              reader.skipType(tag & 7);
              break;
          }
        }
        return obj;
      });
    }
    return _codec;
  };
  Data2.encode = (obj) => {
    return encodeMessage(obj, Data2.codec());
  };
  Data2.decode = (buf) => {
    return decodeMessage(buf, Data2.codec());
  };
})(Data || (Data = {}));
var UnixTime;
(function(UnixTime2) {
  let _codec;
  UnixTime2.codec = () => {
    if (_codec == null) {
      _codec = message((obj, w, opts = {}) => {
        if (opts.lengthDelimited !== false) {
          w.fork();
        }
        if (obj.Seconds != null) {
          w.uint32(8);
          w.int64(obj.Seconds);
        }
        if (obj.FractionalNanoseconds != null) {
          w.uint32(21);
          w.fixed32(obj.FractionalNanoseconds);
        }
        if (opts.lengthDelimited !== false) {
          w.ldelim();
        }
      }, (reader, length6) => {
        const obj = {};
        const end = length6 == null ? reader.len : reader.pos + length6;
        while (reader.pos < end) {
          const tag = reader.uint32();
          switch (tag >>> 3) {
            case 1:
              obj.Seconds = reader.int64();
              break;
            case 2:
              obj.FractionalNanoseconds = reader.fixed32();
              break;
            default:
              reader.skipType(tag & 7);
              break;
          }
        }
        return obj;
      });
    }
    return _codec;
  };
  UnixTime2.encode = (obj) => {
    return encodeMessage(obj, UnixTime2.codec());
  };
  UnixTime2.decode = (buf) => {
    return decodeMessage(buf, UnixTime2.codec());
  };
})(UnixTime || (UnixTime = {}));
var Metadata;
(function(Metadata2) {
  let _codec;
  Metadata2.codec = () => {
    if (_codec == null) {
      _codec = message((obj, w, opts = {}) => {
        if (opts.lengthDelimited !== false) {
          w.fork();
        }
        if (obj.MimeType != null) {
          w.uint32(10);
          w.string(obj.MimeType);
        }
        if (opts.lengthDelimited !== false) {
          w.ldelim();
        }
      }, (reader, length6) => {
        const obj = {};
        const end = length6 == null ? reader.len : reader.pos + length6;
        while (reader.pos < end) {
          const tag = reader.uint32();
          switch (tag >>> 3) {
            case 1:
              obj.MimeType = reader.string();
              break;
            default:
              reader.skipType(tag & 7);
              break;
          }
        }
        return obj;
      });
    }
    return _codec;
  };
  Metadata2.encode = (obj) => {
    return encodeMessage(obj, Metadata2.codec());
  };
  Metadata2.decode = (buf) => {
    return decodeMessage(buf, Metadata2.codec());
  };
})(Metadata || (Metadata = {}));

// node_modules/.pnpm/ipfs-unixfs@11.2.5/node_modules/ipfs-unixfs/dist/src/index.js
var types = {
  Raw: "raw",
  Directory: "directory",
  File: "file",
  Metadata: "metadata",
  Symlink: "symlink",
  HAMTShard: "hamt-sharded-directory"
};
var dirTypes = [
  "directory",
  "hamt-sharded-directory"
];
var DEFAULT_FILE_MODE = parseInt("0644", 8);
var DEFAULT_DIRECTORY_MODE = parseInt("0755", 8);
var MAX_FANOUT = BigInt(1 << 10);
var UnixFS = class _UnixFS {
  /**
   * Decode from protobuf https://github.com/ipfs/specs/blob/master/UNIXFS.md
   */
  static unmarshal(marshaled) {
    const message2 = Data.decode(marshaled);
    if (message2.fanout != null && message2.fanout > MAX_FANOUT) {
      throw new InvalidUnixFSMessageError(`Fanout size was too large - ${message2.fanout} > ${MAX_FANOUT}`);
    }
    const data = new _UnixFS({
      type: types[message2.Type != null ? message2.Type.toString() : "File"],
      data: message2.Data,
      blockSizes: message2.blocksizes,
      mode: message2.mode,
      mtime: message2.mtime != null ? {
        secs: message2.mtime.Seconds ?? 0n,
        nsecs: message2.mtime.FractionalNanoseconds
      } : void 0,
      fanout: message2.fanout
    });
    data._originalMode = message2.mode ?? 0;
    return data;
  }
  type;
  data;
  blockSizes;
  hashType;
  fanout;
  mtime;
  _mode;
  _originalMode;
  constructor(options = {
    type: "file"
  }) {
    const { type, data, blockSizes, hashType, fanout, mtime, mode } = options;
    if (type != null && !Object.values(types).includes(type)) {
      throw new InvalidTypeError("Type: " + type + " is not valid");
    }
    this.type = type ?? "file";
    this.data = data;
    this.hashType = hashType;
    this.fanout = fanout;
    this.blockSizes = blockSizes ?? [];
    this._originalMode = 0;
    this.mode = mode;
    this.mtime = mtime;
  }
  set mode(mode) {
    if (mode == null) {
      this._mode = this.isDirectory() ? DEFAULT_DIRECTORY_MODE : DEFAULT_FILE_MODE;
    } else {
      this._mode = mode & 4095;
    }
  }
  get mode() {
    return this._mode;
  }
  isDirectory() {
    return dirTypes.includes(this.type);
  }
  addBlockSize(size) {
    this.blockSizes.push(size);
  }
  removeBlockSize(index) {
    this.blockSizes.splice(index, 1);
  }
  /**
   * Returns `0n` for directories or `data.length + sum(blockSizes)` for everything else
   */
  fileSize() {
    if (this.isDirectory()) {
      return 0n;
    }
    let sum = 0n;
    this.blockSizes.forEach((size) => {
      sum += size;
    });
    if (this.data != null) {
      sum += BigInt(this.data.length);
    }
    return sum;
  }
  /**
   * encode to protobuf Uint8Array
   */
  marshal() {
    let type;
    switch (this.type) {
      case "raw":
        type = Data.DataType.Raw;
        break;
      case "directory":
        type = Data.DataType.Directory;
        break;
      case "file":
        type = Data.DataType.File;
        break;
      case "metadata":
        type = Data.DataType.Metadata;
        break;
      case "symlink":
        type = Data.DataType.Symlink;
        break;
      case "hamt-sharded-directory":
        type = Data.DataType.HAMTShard;
        break;
      default:
        throw new InvalidTypeError(`Type: ${type} is not valid`);
    }
    let data = this.data;
    if (this.data == null || this.data.length === 0) {
      data = void 0;
    }
    let mode;
    if (this.mode != null) {
      mode = this._originalMode & 4294963200 | (this.mode ?? 0);
      if (mode === DEFAULT_FILE_MODE && !this.isDirectory()) {
        mode = void 0;
      }
      if (mode === DEFAULT_DIRECTORY_MODE && this.isDirectory()) {
        mode = void 0;
      }
    }
    let mtime;
    if (this.mtime != null) {
      mtime = {
        Seconds: this.mtime.secs,
        FractionalNanoseconds: this.mtime.nsecs
      };
    }
    return Data.encode({
      Type: type,
      Data: data,
      filesize: this.isDirectory() ? void 0 : this.fileSize(),
      blocksizes: this.blockSizes,
      hashType: this.hashType,
      fanout: this.fanout,
      mode,
      mtime
    });
  }
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/vendor/varint.js
var encode_12 = encode5;
var MSB3 = 128;
var REST3 = 127;
var MSBALL2 = ~REST3;
var INT2 = Math.pow(2, 31);
function encode5(num, out, offset) {
  out = out || [];
  offset = offset || 0;
  var oldOffset = offset;
  while (num >= INT2) {
    out[offset++] = num & 255 | MSB3;
    num /= 128;
  }
  while (num & MSBALL2) {
    out[offset++] = num & 255 | MSB3;
    num >>>= 7;
  }
  out[offset] = num | 0;
  encode5.bytes = offset - oldOffset + 1;
  return out;
}
var decode6 = read3;
var MSB$12 = 128;
var REST$12 = 127;
function read3(buf, offset) {
  var res = 0, offset = offset || 0, shift = 0, counter = offset, b, l = buf.length;
  do {
    if (counter >= l) {
      read3.bytes = 0;
      throw new RangeError("Could not decode varint");
    }
    b = buf[counter++];
    res += shift < 28 ? (b & REST$12) << shift : (b & REST$12) * Math.pow(2, shift);
    shift += 7;
  } while (b >= MSB$12);
  read3.bytes = counter - offset;
  return res;
}
var N13 = Math.pow(2, 7);
var N23 = Math.pow(2, 14);
var N33 = Math.pow(2, 21);
var N43 = Math.pow(2, 28);
var N53 = Math.pow(2, 35);
var N63 = Math.pow(2, 42);
var N73 = Math.pow(2, 49);
var N82 = Math.pow(2, 56);
var N92 = Math.pow(2, 63);
var length3 = function(value) {
  return value < N13 ? 1 : value < N23 ? 2 : value < N33 ? 3 : value < N43 ? 4 : value < N53 ? 5 : value < N63 ? 6 : value < N73 ? 7 : value < N82 ? 8 : value < N92 ? 9 : 10;
};
var varint2 = {
  encode: encode_12,
  decode: decode6,
  encodingLength: length3
};
var _brrp_varint2 = varint2;
var varint_default2 = _brrp_varint2;

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/varint.js
var decode7 = (data, offset = 0) => {
  const code6 = varint_default2.decode(data, offset);
  return [code6, varint_default2.decode.bytes];
};
var encodeTo2 = (int, target, offset = 0) => {
  varint_default2.encode(int, target, offset);
  return target;
};
var encodingLength3 = (int) => {
  return varint_default2.encodingLength(int);
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/bytes.js
var empty2 = new Uint8Array(0);
var equals3 = (aa, bb) => {
  if (aa === bb) return true;
  if (aa.byteLength !== bb.byteLength) {
    return false;
  }
  for (let ii = 0; ii < aa.byteLength; ii++) {
    if (aa[ii] !== bb[ii]) {
      return false;
    }
  }
  return true;
};
var coerce2 = (o) => {
  if (o instanceof Uint8Array && o.constructor.name === "Uint8Array") return o;
  if (o instanceof ArrayBuffer) return new Uint8Array(o);
  if (ArrayBuffer.isView(o)) {
    return new Uint8Array(o.buffer, o.byteOffset, o.byteLength);
  }
  throw new Error("Unknown type, must be binary type");
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/hashes/digest.js
var create2 = (code6, digest4) => {
  const size = digest4.byteLength;
  const sizeOffset = encodingLength3(code6);
  const digestOffset = sizeOffset + encodingLength3(size);
  const bytes = new Uint8Array(digestOffset + size);
  encodeTo2(code6, bytes, 0);
  encodeTo2(size, bytes, sizeOffset);
  bytes.set(digest4, digestOffset);
  return new Digest2(code6, size, digest4, bytes);
};
var decode8 = (multihash) => {
  const bytes = coerce2(multihash);
  const [code6, sizeOffset] = decode7(bytes);
  const [size, digestOffset] = decode7(bytes.subarray(sizeOffset));
  const digest4 = bytes.subarray(sizeOffset + digestOffset);
  if (digest4.byteLength !== size) {
    throw new Error("Incorrect length");
  }
  return new Digest2(code6, size, digest4, bytes);
};
var equals4 = (a, b) => {
  if (a === b) {
    return true;
  } else {
    const data = (
      /** @type {{code?:unknown, size?:unknown, bytes?:unknown}} */
      b
    );
    return a.code === data.code && a.size === data.size && data.bytes instanceof Uint8Array && equals3(a.bytes, data.bytes);
  }
};
var Digest2 = class {
  /**
   * Creates a multihash digest.
   *
   * @param {Code} code
   * @param {Size} size
   * @param {Uint8Array} digest
   * @param {Uint8Array} bytes
   */
  constructor(code6, size, digest4, bytes) {
    this.code = code6;
    this.size = size;
    this.digest = digest4;
    this.bytes = bytes;
  }
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/vendor/base-x.js
function base3(ALPHABET, name6) {
  if (ALPHABET.length >= 255) {
    throw new TypeError("Alphabet too long");
  }
  var BASE_MAP = new Uint8Array(256);
  for (var j = 0; j < BASE_MAP.length; j++) {
    BASE_MAP[j] = 255;
  }
  for (var i = 0; i < ALPHABET.length; i++) {
    var x = ALPHABET.charAt(i);
    var xc = x.charCodeAt(0);
    if (BASE_MAP[xc] !== 255) {
      throw new TypeError(x + " is ambiguous");
    }
    BASE_MAP[xc] = i;
  }
  var BASE = ALPHABET.length;
  var LEADER = ALPHABET.charAt(0);
  var FACTOR = Math.log(BASE) / Math.log(256);
  var iFACTOR = Math.log(256) / Math.log(BASE);
  function encode17(source) {
    if (source instanceof Uint8Array) ;
    else if (ArrayBuffer.isView(source)) {
      source = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    } else if (Array.isArray(source)) {
      source = Uint8Array.from(source);
    }
    if (!(source instanceof Uint8Array)) {
      throw new TypeError("Expected Uint8Array");
    }
    if (source.length === 0) {
      return "";
    }
    var zeroes = 0;
    var length6 = 0;
    var pbegin = 0;
    var pend = source.length;
    while (pbegin !== pend && source[pbegin] === 0) {
      pbegin++;
      zeroes++;
    }
    var size = (pend - pbegin) * iFACTOR + 1 >>> 0;
    var b58 = new Uint8Array(size);
    while (pbegin !== pend) {
      var carry = source[pbegin];
      var i2 = 0;
      for (var it1 = size - 1; (carry !== 0 || i2 < length6) && it1 !== -1; it1--, i2++) {
        carry += 256 * b58[it1] >>> 0;
        b58[it1] = carry % BASE >>> 0;
        carry = carry / BASE >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      pbegin++;
    }
    var it2 = size - length6;
    while (it2 !== size && b58[it2] === 0) {
      it2++;
    }
    var str = LEADER.repeat(zeroes);
    for (; it2 < size; ++it2) {
      str += ALPHABET.charAt(b58[it2]);
    }
    return str;
  }
  function decodeUnsafe(source) {
    if (typeof source !== "string") {
      throw new TypeError("Expected String");
    }
    if (source.length === 0) {
      return new Uint8Array();
    }
    var psz = 0;
    if (source[psz] === " ") {
      return;
    }
    var zeroes = 0;
    var length6 = 0;
    while (source[psz] === LEADER) {
      zeroes++;
      psz++;
    }
    var size = (source.length - psz) * FACTOR + 1 >>> 0;
    var b256 = new Uint8Array(size);
    while (source[psz]) {
      var carry = BASE_MAP[source.charCodeAt(psz)];
      if (carry === 255) {
        return;
      }
      var i2 = 0;
      for (var it3 = size - 1; (carry !== 0 || i2 < length6) && it3 !== -1; it3--, i2++) {
        carry += BASE * b256[it3] >>> 0;
        b256[it3] = carry % 256 >>> 0;
        carry = carry / 256 >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      psz++;
    }
    if (source[psz] === " ") {
      return;
    }
    var it4 = size - length6;
    while (it4 !== size && b256[it4] === 0) {
      it4++;
    }
    var vch = new Uint8Array(zeroes + (size - it4));
    var j2 = zeroes;
    while (it4 !== size) {
      vch[j2++] = b256[it4++];
    }
    return vch;
  }
  function decode22(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode22
  };
}
var src2 = base3;
var _brrp__multiformats_scope_baseX2 = src2;
var base_x_default2 = _brrp__multiformats_scope_baseX2;

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/bases/base.js
var Encoder2 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(bytes:Uint8Array) => string} baseEncode
   */
  constructor(name6, prefix, baseEncode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
  }
  /**
   * @param {Uint8Array} bytes
   * @returns {API.Multibase<Prefix>}
   */
  encode(bytes) {
    if (bytes instanceof Uint8Array) {
      return `${this.prefix}${this.baseEncode(bytes)}`;
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
var Decoder2 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(text:string) => Uint8Array} baseDecode
   */
  constructor(name6, prefix, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    if (prefix.codePointAt(0) === void 0) {
      throw new Error("Invalid prefix character");
    }
    this.prefixCodePoint = /** @type {number} */
    prefix.codePointAt(0);
    this.baseDecode = baseDecode;
  }
  /**
   * @param {string} text
   */
  decode(text) {
    if (typeof text === "string") {
      if (text.codePointAt(0) !== this.prefixCodePoint) {
        throw Error(`Unable to decode multibase string ${JSON.stringify(text)}, ${this.name} decoder only supports inputs prefixed with ${this.prefix}`);
      }
      return this.baseDecode(text.slice(this.prefix.length));
    } else {
      throw Error("Can only multibase decode strings");
    }
  }
  /**
   * @template {string} OtherPrefix
   * @param {API.UnibaseDecoder<OtherPrefix>|ComposedDecoder<OtherPrefix>} decoder
   * @returns {ComposedDecoder<Prefix|OtherPrefix>}
   */
  or(decoder) {
    return or2(this, decoder);
  }
};
var ComposedDecoder2 = class {
  /**
   * @param {Decoders<Prefix>} decoders
   */
  constructor(decoders) {
    this.decoders = decoders;
  }
  /**
   * @template {string} OtherPrefix
   * @param {API.UnibaseDecoder<OtherPrefix>|ComposedDecoder<OtherPrefix>} decoder
   * @returns {ComposedDecoder<Prefix|OtherPrefix>}
   */
  or(decoder) {
    return or2(this, decoder);
  }
  /**
   * @param {string} input
   * @returns {Uint8Array}
   */
  decode(input) {
    const prefix = (
      /** @type {Prefix} */
      input[0]
    );
    const decoder = this.decoders[prefix];
    if (decoder) {
      return decoder.decode(input);
    } else {
      throw RangeError(`Unable to decode multibase string ${JSON.stringify(input)}, only inputs prefixed with ${Object.keys(this.decoders)} are supported`);
    }
  }
};
var or2 = (left, right) => new ComposedDecoder2(
  /** @type {Decoders<L|R>} */
  {
    ...left.decoders || { [
      /** @type API.UnibaseDecoder<L> */
      left.prefix
    ]: left },
    ...right.decoders || { [
      /** @type API.UnibaseDecoder<R> */
      right.prefix
    ]: right }
  }
);
var Codec2 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(bytes:Uint8Array) => string} baseEncode
   * @param {(text:string) => Uint8Array} baseDecode
   */
  constructor(name6, prefix, baseEncode, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
    this.baseDecode = baseDecode;
    this.encoder = new Encoder2(name6, prefix, baseEncode);
    this.decoder = new Decoder2(name6, prefix, baseDecode);
  }
  /**
   * @param {Uint8Array} input
   */
  encode(input) {
    return this.encoder.encode(input);
  }
  /**
   * @param {string} input
   */
  decode(input) {
    return this.decoder.decode(input);
  }
};
var from3 = ({ name: name6, prefix, encode: encode17, decode: decode22 }) => new Codec2(name6, prefix, encode17, decode22);
var baseX2 = ({ prefix, name: name6, alphabet: alphabet4 }) => {
  const { encode: encode17, decode: decode22 } = base_x_default2(alphabet4, name6);
  return from3({
    prefix,
    name: name6,
    encode: encode17,
    /**
     * @param {string} text
     */
    decode: (text) => coerce2(decode22(text))
  });
};
var decode9 = (string4, alphabet4, bitsPerChar, name6) => {
  const codes = {};
  for (let i = 0; i < alphabet4.length; ++i) {
    codes[alphabet4[i]] = i;
  }
  let end = string4.length;
  while (string4[end - 1] === "=") {
    --end;
  }
  const out = new Uint8Array(end * bitsPerChar / 8 | 0);
  let bits = 0;
  let buffer = 0;
  let written = 0;
  for (let i = 0; i < end; ++i) {
    const value = codes[string4[i]];
    if (value === void 0) {
      throw new SyntaxError(`Non-${name6} character`);
    }
    buffer = buffer << bitsPerChar | value;
    bits += bitsPerChar;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = 255 & buffer >> bits;
    }
  }
  if (bits >= bitsPerChar || 255 & buffer << 8 - bits) {
    throw new SyntaxError("Unexpected end of data");
  }
  return out;
};
var encode6 = (data, alphabet4, bitsPerChar) => {
  const pad = alphabet4[alphabet4.length - 1] === "=";
  const mask = (1 << bitsPerChar) - 1;
  let out = "";
  let bits = 0;
  let buffer = 0;
  for (let i = 0; i < data.length; ++i) {
    buffer = buffer << 8 | data[i];
    bits += 8;
    while (bits > bitsPerChar) {
      bits -= bitsPerChar;
      out += alphabet4[mask & buffer >> bits];
    }
  }
  if (bits) {
    out += alphabet4[mask & buffer << bitsPerChar - bits];
  }
  if (pad) {
    while (out.length * bitsPerChar & 7) {
      out += "=";
    }
  }
  return out;
};
var rfc46482 = ({ name: name6, prefix, bitsPerChar, alphabet: alphabet4 }) => {
  return from3({
    prefix,
    name: name6,
    encode(input) {
      return encode6(input, alphabet4, bitsPerChar);
    },
    decode(input) {
      return decode9(input, alphabet4, bitsPerChar, name6);
    }
  });
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/bases/base58.js
var base58btc2 = baseX2({
  name: "base58btc",
  prefix: "z",
  alphabet: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
});
var base58flickr2 = baseX2({
  name: "base58flickr",
  prefix: "Z",
  alphabet: "123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/bases/base32.js
var base322 = rfc46482({
  prefix: "b",
  name: "base32",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567",
  bitsPerChar: 5
});
var base32upper2 = rfc46482({
  prefix: "B",
  name: "base32upper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  bitsPerChar: 5
});
var base32pad2 = rfc46482({
  prefix: "c",
  name: "base32pad",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567=",
  bitsPerChar: 5
});
var base32padupper2 = rfc46482({
  prefix: "C",
  name: "base32padupper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567=",
  bitsPerChar: 5
});
var base32hex2 = rfc46482({
  prefix: "v",
  name: "base32hex",
  alphabet: "0123456789abcdefghijklmnopqrstuv",
  bitsPerChar: 5
});
var base32hexupper2 = rfc46482({
  prefix: "V",
  name: "base32hexupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  bitsPerChar: 5
});
var base32hexpad2 = rfc46482({
  prefix: "t",
  name: "base32hexpad",
  alphabet: "0123456789abcdefghijklmnopqrstuv=",
  bitsPerChar: 5
});
var base32hexpadupper2 = rfc46482({
  prefix: "T",
  name: "base32hexpadupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV=",
  bitsPerChar: 5
});
var base32z2 = rfc46482({
  prefix: "h",
  name: "base32z",
  alphabet: "ybndrfg8ejkmcpqxot1uwisza345h769",
  bitsPerChar: 5
});

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/cid.js
var format2 = (link, base6) => {
  const { bytes, version } = link;
  switch (version) {
    case 0:
      return toStringV02(
        bytes,
        baseCache2(link),
        /** @type {API.MultibaseEncoder<"z">} */
        base6 || base58btc2.encoder
      );
    default:
      return toStringV12(
        bytes,
        baseCache2(link),
        /** @type {API.MultibaseEncoder<Prefix>} */
        base6 || base322.encoder
      );
  }
};
var cache2 = /* @__PURE__ */ new WeakMap();
var baseCache2 = (cid) => {
  const baseCache5 = cache2.get(cid);
  if (baseCache5 == null) {
    const baseCache6 = /* @__PURE__ */ new Map();
    cache2.set(cid, baseCache6);
    return baseCache6;
  }
  return baseCache5;
};
var CID2 = class _CID {
  /**
   * @param {Version} version - Version of the CID
   * @param {Format} code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param {API.MultihashDigest<Alg>} multihash - (Multi)hash of the of the content.
   * @param {Uint8Array} bytes
   *
   */
  constructor(version, code6, multihash, bytes) {
    this.code = code6;
    this.version = version;
    this.multihash = multihash;
    this.bytes = bytes;
    this["/"] = bytes;
  }
  /**
   * Signalling `cid.asCID === cid` has been replaced with `cid['/'] === cid.bytes`
   * please either use `CID.asCID(cid)` or switch to new signalling mechanism
   *
   * @deprecated
   */
  get asCID() {
    return this;
  }
  // ArrayBufferView
  get byteOffset() {
    return this.bytes.byteOffset;
  }
  // ArrayBufferView
  get byteLength() {
    return this.bytes.byteLength;
  }
  /**
   * @returns {CID<Data, API.DAG_PB, API.SHA_256, 0>}
   */
  toV0() {
    switch (this.version) {
      case 0: {
        return (
          /** @type {CID<Data, API.DAG_PB, API.SHA_256, 0>} */
          this
        );
      }
      case 1: {
        const { code: code6, multihash } = this;
        if (code6 !== DAG_PB_CODE2) {
          throw new Error("Cannot convert a non dag-pb CID to CIDv0");
        }
        if (multihash.code !== SHA_256_CODE2) {
          throw new Error("Cannot convert non sha2-256 multihash CID to CIDv0");
        }
        return (
          /** @type {CID<Data, API.DAG_PB, API.SHA_256, 0>} */
          _CID.createV0(
            /** @type {API.MultihashDigest<API.SHA_256>} */
            multihash
          )
        );
      }
      default: {
        throw Error(
          `Can not convert CID version ${this.version} to version 0. This is a bug please report`
        );
      }
    }
  }
  /**
   * @returns {CID<Data, Format, Alg, 1>}
   */
  toV1() {
    switch (this.version) {
      case 0: {
        const { code: code6, digest: digest4 } = this.multihash;
        const multihash = create2(code6, digest4);
        return (
          /** @type {CID<Data, Format, Alg, 1>} */
          _CID.createV1(this.code, multihash)
        );
      }
      case 1: {
        return (
          /** @type {CID<Data, Format, Alg, 1>} */
          this
        );
      }
      default: {
        throw Error(
          `Can not convert CID version ${this.version} to version 1. This is a bug please report`
        );
      }
    }
  }
  /**
   * @param {unknown} other
   * @returns {other is CID<Data, Format, Alg, Version>}
   */
  equals(other) {
    return _CID.equals(this, other);
  }
  /**
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @param {API.Link<Data, Format, Alg, Version>} self
   * @param {unknown} other
   * @returns {other is CID}
   */
  static equals(self, other) {
    const unknown = (
      /** @type {{code?:unknown, version?:unknown, multihash?:unknown}} */
      other
    );
    return unknown && self.code === unknown.code && self.version === unknown.version && equals4(self.multihash, unknown.multihash);
  }
  /**
   * @param {API.MultibaseEncoder<string>} [base]
   * @returns {string}
   */
  toString(base6) {
    return format2(this, base6);
  }
  toJSON() {
    return { "/": format2(this) };
  }
  link() {
    return this;
  }
  get [Symbol.toStringTag]() {
    return "CID";
  }
  // Legacy
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `CID(${this.toString()})`;
  }
  /**
   * Takes any input `value` and returns a `CID` instance if it was
   * a `CID` otherwise returns `null`. If `value` is instanceof `CID`
   * it will return value back. If `value` is not instance of this CID
   * class, but is compatible CID it will return new instance of this
   * `CID` class. Otherwise returns null.
   *
   * This allows two different incompatible versions of CID library to
   * co-exist and interop as long as binary interface is compatible.
   *
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @template {unknown} U
   * @param {API.Link<Data, Format, Alg, Version>|U} input
   * @returns {CID<Data, Format, Alg, Version>|null}
   */
  static asCID(input) {
    if (input == null) {
      return null;
    }
    const value = (
      /** @type {any} */
      input
    );
    if (value instanceof _CID) {
      return value;
    } else if (value["/"] != null && value["/"] === value.bytes || value.asCID === value) {
      const { version, code: code6, multihash, bytes } = value;
      return new _CID(
        version,
        code6,
        /** @type {API.MultihashDigest<Alg>} */
        multihash,
        bytes || encodeCID2(version, code6, multihash.bytes)
      );
    } else if (value[cidSymbol2] === true) {
      const { version, multihash, code: code6 } = value;
      const digest4 = (
        /** @type {API.MultihashDigest<Alg>} */
        decode8(multihash)
      );
      return _CID.create(version, code6, digest4);
    } else {
      return null;
    }
  }
  /**
   *
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @param {Version} version - Version of the CID
   * @param {Format} code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param {API.MultihashDigest<Alg>} digest - (Multi)hash of the of the content.
   * @returns {CID<Data, Format, Alg, Version>}
   */
  static create(version, code6, digest4) {
    if (typeof code6 !== "number") {
      throw new Error("String codecs are no longer supported");
    }
    if (!(digest4.bytes instanceof Uint8Array)) {
      throw new Error("Invalid digest");
    }
    switch (version) {
      case 0: {
        if (code6 !== DAG_PB_CODE2) {
          throw new Error(
            `Version 0 CID must use dag-pb (code: ${DAG_PB_CODE2}) block encoding`
          );
        } else {
          return new _CID(version, code6, digest4, digest4.bytes);
        }
      }
      case 1: {
        const bytes = encodeCID2(version, code6, digest4.bytes);
        return new _CID(version, code6, digest4, bytes);
      }
      default: {
        throw new Error("Invalid version");
      }
    }
  }
  /**
   * Simplified version of `create` for CIDv0.
   *
   * @template {unknown} [T=unknown]
   * @param {API.MultihashDigest<typeof SHA_256_CODE>} digest - Multihash.
   * @returns {CID<T, typeof DAG_PB_CODE, typeof SHA_256_CODE, 0>}
   */
  static createV0(digest4) {
    return _CID.create(0, DAG_PB_CODE2, digest4);
  }
  /**
   * Simplified version of `create` for CIDv1.
   *
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @param {Code} code - Content encoding format code.
   * @param {API.MultihashDigest<Alg>} digest - Miltihash of the content.
   * @returns {CID<Data, Code, Alg, 1>}
   */
  static createV1(code6, digest4) {
    return _CID.create(1, code6, digest4);
  }
  /**
   * Decoded a CID from its binary representation. The byte array must contain
   * only the CID with no additional bytes.
   *
   * An error will be thrown if the bytes provided do not contain a valid
   * binary representation of a CID.
   *
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @template {API.Version} Ver
   * @param {API.ByteView<API.Link<Data, Code, Alg, Ver>>} bytes
   * @returns {CID<Data, Code, Alg, Ver>}
   */
  static decode(bytes) {
    const [cid, remainder] = _CID.decodeFirst(bytes);
    if (remainder.length) {
      throw new Error("Incorrect length");
    }
    return cid;
  }
  /**
   * Decoded a CID from its binary representation at the beginning of a byte
   * array.
   *
   * Returns an array with the first element containing the CID and the second
   * element containing the remainder of the original byte array. The remainder
   * will be a zero-length byte array if the provided bytes only contained a
   * binary CID representation.
   *
   * @template {unknown} T
   * @template {number} C
   * @template {number} A
   * @template {API.Version} V
   * @param {API.ByteView<API.Link<T, C, A, V>>} bytes
   * @returns {[CID<T, C, A, V>, Uint8Array]}
   */
  static decodeFirst(bytes) {
    const specs = _CID.inspectBytes(bytes);
    const prefixSize = specs.size - specs.multihashSize;
    const multihashBytes = coerce2(
      bytes.subarray(prefixSize, prefixSize + specs.multihashSize)
    );
    if (multihashBytes.byteLength !== specs.multihashSize) {
      throw new Error("Incorrect length");
    }
    const digestBytes = multihashBytes.subarray(
      specs.multihashSize - specs.digestSize
    );
    const digest4 = new Digest2(
      specs.multihashCode,
      specs.digestSize,
      digestBytes,
      multihashBytes
    );
    const cid = specs.version === 0 ? _CID.createV0(
      /** @type {API.MultihashDigest<API.SHA_256>} */
      digest4
    ) : _CID.createV1(specs.codec, digest4);
    return [
      /** @type {CID<T, C, A, V>} */
      cid,
      bytes.subarray(specs.size)
    ];
  }
  /**
   * Inspect the initial bytes of a CID to determine its properties.
   *
   * Involves decoding up to 4 varints. Typically this will require only 4 to 6
   * bytes but for larger multicodec code values and larger multihash digest
   * lengths these varints can be quite large. It is recommended that at least
   * 10 bytes be made available in the `initialBytes` argument for a complete
   * inspection.
   *
   * @template {unknown} T
   * @template {number} C
   * @template {number} A
   * @template {API.Version} V
   * @param {API.ByteView<API.Link<T, C, A, V>>} initialBytes
   * @returns {{ version:V, codec:C, multihashCode:A, digestSize:number, multihashSize:number, size:number }}
   */
  static inspectBytes(initialBytes) {
    let offset = 0;
    const next = () => {
      const [i, length6] = decode7(initialBytes.subarray(offset));
      offset += length6;
      return i;
    };
    let version = (
      /** @type {V} */
      next()
    );
    let codec = (
      /** @type {C} */
      DAG_PB_CODE2
    );
    if (
      /** @type {number} */
      version === 18
    ) {
      version = /** @type {V} */
      0;
      offset = 0;
    } else {
      codec = /** @type {C} */
      next();
    }
    if (version !== 0 && version !== 1) {
      throw new RangeError(`Invalid CID version ${version}`);
    }
    const prefixSize = offset;
    const multihashCode = (
      /** @type {A} */
      next()
    );
    const digestSize = next();
    const size = offset + digestSize;
    const multihashSize = size - prefixSize;
    return { version, codec, multihashCode, digestSize, multihashSize, size };
  }
  /**
   * Takes cid in a string representation and creates an instance. If `base`
   * decoder is not provided will use a default from the configuration. It will
   * throw an error if encoding of the CID is not compatible with supplied (or
   * a default decoder).
   *
   * @template {string} Prefix
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @template {API.Version} Ver
   * @param {API.ToString<API.Link<Data, Code, Alg, Ver>, Prefix>} source
   * @param {API.MultibaseDecoder<Prefix>} [base]
   * @returns {CID<Data, Code, Alg, Ver>}
   */
  static parse(source, base6) {
    const [prefix, bytes] = parseCIDtoBytes2(source, base6);
    const cid = _CID.decode(bytes);
    if (cid.version === 0 && source[0] !== "Q") {
      throw Error("Version 0 CID string must not include multibase prefix");
    }
    baseCache2(cid).set(prefix, source);
    return cid;
  }
};
var parseCIDtoBytes2 = (source, base6) => {
  switch (source[0]) {
    // CIDv0 is parsed differently
    case "Q": {
      const decoder = base6 || base58btc2;
      return [
        /** @type {Prefix} */
        base58btc2.prefix,
        decoder.decode(`${base58btc2.prefix}${source}`)
      ];
    }
    case base58btc2.prefix: {
      const decoder = base6 || base58btc2;
      return [
        /** @type {Prefix} */
        base58btc2.prefix,
        decoder.decode(source)
      ];
    }
    case base322.prefix: {
      const decoder = base6 || base322;
      return [
        /** @type {Prefix} */
        base322.prefix,
        decoder.decode(source)
      ];
    }
    default: {
      if (base6 == null) {
        throw Error(
          "To parse non base32 or base58btc encoded CID multibase decoder must be provided"
        );
      }
      return [
        /** @type {Prefix} */
        source[0],
        base6.decode(source)
      ];
    }
  }
};
var toStringV02 = (bytes, cache5, base6) => {
  const { prefix } = base6;
  if (prefix !== base58btc2.prefix) {
    throw Error(`Cannot string encode V0 in ${base6.name} encoding`);
  }
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes).slice(1);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
};
var toStringV12 = (bytes, cache5, base6) => {
  const { prefix } = base6;
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
};
var DAG_PB_CODE2 = 112;
var SHA_256_CODE2 = 18;
var encodeCID2 = (version, code6, multihash) => {
  const codeOffset = encodingLength3(version);
  const hashOffset = codeOffset + encodingLength3(code6);
  const bytes = new Uint8Array(hashOffset + multihash.byteLength);
  encodeTo2(version, bytes, 0);
  encodeTo2(code6, bytes, codeOffset);
  bytes.set(multihash, hashOffset);
  return bytes;
};
var cidSymbol2 = /* @__PURE__ */ Symbol.for("@ipld/js-cid/CID");

// node_modules/.pnpm/@ipld+dag-pb@4.2.0/node_modules/@ipld/dag-pb/src/index.js
var src_exports = {};
__export(src_exports, {
  code: () => code2,
  createLink: () => createLink,
  createNode: () => createNode,
  decode: () => decode14,
  encode: () => encode9,
  name: () => name2,
  prepare: () => prepare,
  validate: () => validate
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base32.js
var base32_exports2 = {};
__export(base32_exports2, {
  base32: () => base323,
  base32hex: () => base32hex3,
  base32hexpad: () => base32hexpad3,
  base32hexpadupper: () => base32hexpadupper3,
  base32hexupper: () => base32hexupper3,
  base32pad: () => base32pad3,
  base32padupper: () => base32padupper3,
  base32upper: () => base32upper3,
  base32z: () => base32z3
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bytes.js
var empty3 = new Uint8Array(0);
function equals5(aa, bb) {
  if (aa === bb) {
    return true;
  }
  if (aa.byteLength !== bb.byteLength) {
    return false;
  }
  for (let ii = 0; ii < aa.byteLength; ii++) {
    if (aa[ii] !== bb[ii]) {
      return false;
    }
  }
  return true;
}
function coerce3(o) {
  if (o instanceof Uint8Array && o.constructor.name === "Uint8Array") {
    return toArrayBufferBackedArray(o);
  }
  if (o instanceof ArrayBuffer) {
    return new Uint8Array(o);
  }
  if (ArrayBuffer.isView(o)) {
    return toArrayBufferBackedArray(new Uint8Array(o.buffer, o.byteOffset, o.byteLength));
  }
  throw new Error("Unknown type, must be binary type");
}
function fromString3(str) {
  const output = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    output[i] = str.charCodeAt(i);
  }
  return output;
}
var MAX_ARGUMENTS_LENGTH = 4096;
function toString2(b) {
  const len = b.length;
  if (len <= MAX_ARGUMENTS_LENGTH) {
    return String.fromCharCode.apply(String, b);
  }
  let res = "";
  let i = 0;
  while (i < len) {
    res += String.fromCharCode.apply(
      String,
      // @ts-expect-error cannot ordinarily apply a Uint8Array
      b.subarray(i, i += MAX_ARGUMENTS_LENGTH)
    );
  }
  return res;
}
function isByteArrayWithArrayBuffer(b) {
  return b?.buffer instanceof ArrayBuffer;
}
function toArrayBufferBackedArray(b) {
  if (isByteArrayWithArrayBuffer(b)) {
    return b;
  }
  return b.slice();
}

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/vendor/base-x.js
function base4(ALPHABET, name6, caseInsensitive) {
  if (ALPHABET.length >= 255) {
    throw new TypeError("Alphabet too long");
  }
  var BASE_MAP = new Uint8Array(256);
  for (var j = 0; j < BASE_MAP.length; j++) {
    BASE_MAP[j] = 255;
  }
  for (var i = 0; i < ALPHABET.length; i++) {
    var x = ALPHABET.charAt(i);
    var xc = x.charCodeAt(0);
    if (BASE_MAP[xc] !== 255) {
      throw new TypeError(x + " is ambiguous");
    }
    BASE_MAP[xc] = i;
    if (caseInsensitive) {
      var xl = x.toLowerCase().charCodeAt(0);
      var xu = x.toUpperCase().charCodeAt(0);
      if (xl !== xc) {
        BASE_MAP[xl] = i;
      }
      if (xu !== xc) {
        BASE_MAP[xu] = i;
      }
    }
  }
  var BASE = ALPHABET.length;
  var LEADER = ALPHABET.charAt(0);
  var FACTOR = Math.log(BASE) / Math.log(256);
  var iFACTOR = Math.log(256) / Math.log(BASE);
  function encode17(source) {
    if (source instanceof Uint8Array)
      ;
    else if (ArrayBuffer.isView(source)) {
      source = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    } else if (Array.isArray(source)) {
      source = Uint8Array.from(source);
    }
    if (!(source instanceof Uint8Array)) {
      throw new TypeError("Expected Uint8Array");
    }
    if (source.length === 0) {
      return "";
    }
    var zeroes = 0;
    var length6 = 0;
    var pbegin = 0;
    var pend = source.length;
    while (pbegin !== pend && source[pbegin] === 0) {
      pbegin++;
      zeroes++;
    }
    var size = (pend - pbegin) * iFACTOR + 1 >>> 0;
    var b58 = new Uint8Array(size);
    while (pbegin !== pend) {
      var carry = source[pbegin];
      var i2 = 0;
      for (var it1 = size - 1; (carry !== 0 || i2 < length6) && it1 !== -1; it1--, i2++) {
        carry += 256 * b58[it1] >>> 0;
        b58[it1] = carry % BASE >>> 0;
        carry = carry / BASE >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      pbegin++;
    }
    var it2 = size - length6;
    while (it2 !== size && b58[it2] === 0) {
      it2++;
    }
    var str = LEADER.repeat(zeroes);
    for (; it2 < size; ++it2) {
      str += ALPHABET.charAt(b58[it2]);
    }
    return str;
  }
  function decodeUnsafe(source) {
    if (typeof source !== "string") {
      throw new TypeError("Expected String");
    }
    if (source.length === 0) {
      return new Uint8Array();
    }
    var psz = 0;
    if (source[psz] === " ") {
      return;
    }
    var zeroes = 0;
    var length6 = 0;
    while (source[psz] === LEADER) {
      zeroes++;
      psz++;
    }
    var size = (source.length - psz) * FACTOR + 1 >>> 0;
    var b256 = new Uint8Array(size);
    while (source[psz]) {
      var carry = BASE_MAP[source.charCodeAt(psz)];
      if (carry === 255) {
        return;
      }
      var i2 = 0;
      for (var it3 = size - 1; (carry !== 0 || i2 < length6) && it3 !== -1; it3--, i2++) {
        carry += BASE * b256[it3] >>> 0;
        b256[it3] = carry % 256 >>> 0;
        carry = carry / 256 >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      psz++;
    }
    if (source[psz] === " ") {
      return;
    }
    var it4 = size - length6;
    while (it4 !== size && b256[it4] === 0) {
      it4++;
    }
    var vch = new Uint8Array(zeroes + (size - it4));
    var j2 = zeroes;
    while (it4 !== size) {
      vch[j2++] = b256[it4++];
    }
    return vch;
  }
  function decode22(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode22
  };
}
var src3 = base4;
var _brrp__multiformats_scope_baseX3 = src3;
var base_x_default3 = _brrp__multiformats_scope_baseX3;

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base.js
var Encoder3 = class {
  name;
  prefix;
  baseEncode;
  constructor(name6, prefix, baseEncode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
  }
  encode(bytes) {
    if (bytes instanceof Uint8Array) {
      return `${this.prefix}${this.baseEncode(bytes)}`;
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
var Decoder3 = class {
  name;
  prefix;
  baseDecode;
  prefixCodePoint;
  constructor(name6, prefix, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    const prefixCodePoint = prefix.codePointAt(0);
    if (prefixCodePoint === void 0) {
      throw new Error("Invalid prefix character");
    }
    this.prefixCodePoint = prefixCodePoint;
    this.baseDecode = baseDecode;
  }
  decode(text) {
    if (typeof text === "string") {
      if (text.codePointAt(0) !== this.prefixCodePoint) {
        throw Error(`Unable to decode multibase string ${JSON.stringify(text)}, ${this.name} decoder only supports inputs prefixed with ${this.prefix}`);
      }
      return this.baseDecode(text.slice(this.prefix.length));
    } else {
      throw Error("Can only multibase decode strings");
    }
  }
  or(decoder) {
    return or3(this, decoder);
  }
};
var ComposedDecoder3 = class {
  decoders;
  constructor(decoders) {
    this.decoders = decoders;
  }
  or(decoder) {
    return or3(this, decoder);
  }
  decode(input) {
    const prefix = input[0];
    const decoder = this.decoders[prefix];
    if (decoder != null) {
      return decoder.decode(input);
    } else {
      throw RangeError(`Unable to decode multibase string ${JSON.stringify(input)}, only inputs prefixed with ${Object.keys(this.decoders)} are supported`);
    }
  }
};
function or3(left, right) {
  return new ComposedDecoder3({
    ...left.decoders ?? { [left.prefix]: left },
    ...right.decoders ?? { [right.prefix]: right }
  });
}
var Codec3 = class {
  name;
  prefix;
  baseEncode;
  baseDecode;
  encoder;
  decoder;
  constructor(name6, prefix, baseEncode, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
    this.baseDecode = baseDecode;
    this.encoder = new Encoder3(name6, prefix, baseEncode);
    this.decoder = new Decoder3(name6, prefix, baseDecode);
  }
  encode(input) {
    return this.encoder.encode(input);
  }
  decode(input) {
    return this.decoder.decode(input);
  }
};
function from4({ name: name6, prefix, encode: encode17, decode: decode22 }) {
  return new Codec3(name6, prefix, encode17, decode22);
}
function baseX3({ name: name6, prefix, alphabet: alphabet4, caseInsensitive = false }) {
  const { encode: encode17, decode: decode22 } = base_x_default3(alphabet4, name6, caseInsensitive);
  return from4({
    prefix,
    name: name6,
    encode: encode17,
    decode: (text) => coerce3(decode22(text))
  });
}
function decode10(string4, alphabetIdx, bitsPerChar, name6) {
  let end = string4.length;
  while (string4[end - 1] === "=") {
    --end;
  }
  const out = new Uint8Array(end * bitsPerChar / 8 | 0);
  let bits = 0;
  let buffer = 0;
  let written = 0;
  for (let i = 0; i < end; ++i) {
    const value = alphabetIdx[string4[i]];
    if (value === void 0) {
      throw new SyntaxError(`Non-${name6} character`);
    }
    buffer = buffer << bitsPerChar | value;
    bits += bitsPerChar;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = 255 & buffer >> bits;
    }
  }
  if (bits >= bitsPerChar || (255 & buffer << 8 - bits) !== 0) {
    throw new SyntaxError("Unexpected end of data");
  }
  return out;
}
function encode7(data, alphabet4, bitsPerChar) {
  const pad = alphabet4[alphabet4.length - 1] === "=";
  const mask = (1 << bitsPerChar) - 1;
  let out = "";
  let bits = 0;
  let buffer = 0;
  for (let i = 0; i < data.length; ++i) {
    buffer = buffer << 8 | data[i];
    bits += 8;
    while (bits > bitsPerChar) {
      bits -= bitsPerChar;
      out += alphabet4[mask & buffer >> bits];
    }
  }
  if (bits !== 0) {
    out += alphabet4[mask & buffer << bitsPerChar - bits];
  }
  if (pad) {
    while ((out.length * bitsPerChar & 7) !== 0) {
      out += "=";
    }
  }
  return out;
}
function createAlphabetIdx2(alphabet4, caseInsensitive) {
  const alphabetIdx = {};
  for (let i = 0; i < alphabet4.length; ++i) {
    alphabetIdx[alphabet4[i]] = i;
    if (caseInsensitive) {
      const lower = alphabet4[i].toLowerCase();
      const upper = alphabet4[i].toUpperCase();
      if (lower !== alphabet4[i]) {
        alphabetIdx[lower] = i;
      }
      if (upper !== alphabet4[i]) {
        alphabetIdx[upper] = i;
      }
    }
  }
  return alphabetIdx;
}
function rfc46483({ name: name6, prefix, bitsPerChar, alphabet: alphabet4, caseInsensitive = false }) {
  const alphabetIdx = createAlphabetIdx2(alphabet4, caseInsensitive);
  return from4({
    prefix,
    name: name6,
    encode(input) {
      return encode7(input, alphabet4, bitsPerChar);
    },
    decode(input) {
      return decode10(input, alphabetIdx, bitsPerChar, name6);
    }
  });
}

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base32.js
var base323 = rfc46483({
  prefix: "b",
  name: "base32",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32upper3 = rfc46483({
  prefix: "B",
  name: "base32upper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32pad3 = rfc46483({
  prefix: "c",
  name: "base32pad",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567=",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32padupper3 = rfc46483({
  prefix: "C",
  name: "base32padupper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567=",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32hex3 = rfc46483({
  prefix: "v",
  name: "base32hex",
  alphabet: "0123456789abcdefghijklmnopqrstuv",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32hexupper3 = rfc46483({
  prefix: "V",
  name: "base32hexupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32hexpad3 = rfc46483({
  prefix: "t",
  name: "base32hexpad",
  alphabet: "0123456789abcdefghijklmnopqrstuv=",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32hexpadupper3 = rfc46483({
  prefix: "T",
  name: "base32hexpadupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV=",
  bitsPerChar: 5,
  caseInsensitive: true
});
var base32z3 = rfc46483({
  prefix: "h",
  name: "base32z",
  alphabet: "ybndrfg8ejkmcpqxot1uwisza345h769",
  bitsPerChar: 5
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base36.js
var base36_exports2 = {};
__export(base36_exports2, {
  base36: () => base362,
  base36upper: () => base36upper2
});
var base362 = baseX3({
  prefix: "k",
  name: "base36",
  alphabet: "0123456789abcdefghijklmnopqrstuvwxyz",
  caseInsensitive: true
});
var base36upper2 = baseX3({
  prefix: "K",
  name: "base36upper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  caseInsensitive: true
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base58.js
var base58_exports2 = {};
__export(base58_exports2, {
  base58btc: () => base58btc3,
  base58flickr: () => base58flickr3
});
var base58btc3 = baseX3({
  name: "base58btc",
  prefix: "z",
  alphabet: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
});
var base58flickr3 = baseX3({
  name: "base58flickr",
  prefix: "Z",
  alphabet: "123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/vendor/varint.js
var encode_13 = encode8;
var MSB4 = 128;
var REST4 = 127;
var MSBALL3 = ~REST4;
var INT3 = Math.pow(2, 31);
function encode8(num, out, offset) {
  out = out || [];
  offset = offset || 0;
  var oldOffset = offset;
  while (num >= INT3) {
    out[offset++] = num & 255 | MSB4;
    num /= 128;
  }
  while (num & MSBALL3) {
    out[offset++] = num & 255 | MSB4;
    num >>>= 7;
  }
  out[offset] = num | 0;
  encode8.bytes = offset - oldOffset + 1;
  return out;
}
var decode11 = read4;
var MSB$13 = 128;
var REST$13 = 127;
function read4(buf, offset) {
  var res = 0, offset = offset || 0, shift = 0, counter = offset, b, l = buf.length;
  do {
    if (counter >= l) {
      read4.bytes = 0;
      throw new RangeError("Could not decode varint");
    }
    b = buf[counter++];
    res += shift < 28 ? (b & REST$13) << shift : (b & REST$13) * Math.pow(2, shift);
    shift += 7;
  } while (b >= MSB$13);
  read4.bytes = counter - offset;
  return res;
}
var N14 = Math.pow(2, 7);
var N24 = Math.pow(2, 14);
var N34 = Math.pow(2, 21);
var N44 = Math.pow(2, 28);
var N54 = Math.pow(2, 35);
var N64 = Math.pow(2, 42);
var N74 = Math.pow(2, 49);
var N83 = Math.pow(2, 56);
var N93 = Math.pow(2, 63);
var length4 = function(value) {
  return value < N14 ? 1 : value < N24 ? 2 : value < N34 ? 3 : value < N44 ? 4 : value < N54 ? 5 : value < N64 ? 6 : value < N74 ? 7 : value < N83 ? 8 : value < N93 ? 9 : 10;
};
var varint3 = {
  encode: encode_13,
  decode: decode11,
  encodingLength: length4
};
var _brrp_varint3 = varint3;
var varint_default3 = _brrp_varint3;

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/varint.js
function decode12(data, offset = 0) {
  const code6 = varint_default3.decode(data, offset);
  const length6 = varint_default3.decode.bytes;
  if (length6 > 9) {
    throw new RangeError("Invalid varint: too long");
  }
  if (length6 > 1 && data[offset + length6 - 1] === 0) {
    throw new RangeError("Invalid varint: not minimally encoded");
  }
  return [code6, length6];
}
function encodeTo3(int, target, offset = 0) {
  varint_default3.encode(int, target, offset);
  return target;
}
function encodingLength4(int) {
  return varint_default3.encodingLength(int);
}

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/hashes/digest.js
function create3(code6, digest4) {
  const size = digest4.byteLength;
  const sizeOffset = encodingLength4(code6);
  const digestOffset = sizeOffset + encodingLength4(size);
  const bytes = new Uint8Array(digestOffset + size);
  encodeTo3(code6, bytes, 0);
  encodeTo3(size, bytes, sizeOffset);
  bytes.set(digest4, digestOffset);
  return new Digest3(code6, size, digest4, bytes);
}
function decode13(multihash) {
  const bytes = coerce3(multihash);
  const [code6, sizeOffset] = decode12(bytes);
  const [size, digestOffset] = decode12(bytes.subarray(sizeOffset));
  const digest4 = bytes.subarray(sizeOffset + digestOffset);
  if (digest4.byteLength !== size) {
    throw new Error("Incorrect length");
  }
  return new Digest3(code6, size, digest4, bytes);
}
function equals6(a, b) {
  if (a === b) {
    return true;
  } else {
    const data = b;
    return a.code === data.code && a.size === data.size && data.bytes instanceof Uint8Array && equals5(a.bytes, data.bytes);
  }
}
var Digest3 = class {
  code;
  size;
  digest;
  bytes;
  /**
   * Creates a multihash digest.
   */
  constructor(code6, size, digest4, bytes) {
    this.code = code6;
    this.size = size;
    this.digest = toArrayBufferBackedArray(digest4);
    this.bytes = toArrayBufferBackedArray(bytes);
  }
};

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/cid.js
function format3(link, base6) {
  const { bytes, version } = link;
  switch (version) {
    case 0:
      return toStringV03(bytes, baseCache3(link), base6 ?? base58btc3.encoder);
    default:
      return toStringV13(bytes, baseCache3(link), base6 ?? base323.encoder);
  }
}
var cache3 = /* @__PURE__ */ new WeakMap();
function baseCache3(cid) {
  const baseCache5 = cache3.get(cid);
  if (baseCache5 == null) {
    const baseCache6 = /* @__PURE__ */ new Map();
    cache3.set(cid, baseCache6);
    return baseCache6;
  }
  return baseCache5;
}
var CID3 = class _CID {
  code;
  version;
  multihash;
  bytes;
  "/";
  /**
   * @param version - Version of the CID
   * @param code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param multihash - (Multi)hash of the of the content.
   */
  constructor(version, code6, multihash, bytes) {
    this.code = code6;
    this.version = version;
    this.multihash = multihash;
    this.bytes = toArrayBufferBackedArray(bytes);
    this["/"] = this.bytes;
  }
  /**
   * Signalling `cid.asCID === cid` has been replaced with `cid['/'] === cid.bytes`
   * please either use `CID.asCID(cid)` or switch to new signalling mechanism
   *
   * @deprecated
   */
  get asCID() {
    return this;
  }
  // ArrayBufferView
  get byteOffset() {
    return this.bytes.byteOffset;
  }
  // ArrayBufferView
  get byteLength() {
    return this.bytes.byteLength;
  }
  toV0() {
    switch (this.version) {
      case 0: {
        return this;
      }
      case 1: {
        const { code: code6, multihash } = this;
        if (code6 !== DAG_PB_CODE3) {
          throw new Error("Cannot convert a non dag-pb CID to CIDv0");
        }
        if (multihash.code !== SHA_256_CODE3) {
          throw new Error("Cannot convert non sha2-256 multihash CID to CIDv0");
        }
        return _CID.createV0(multihash);
      }
      default: {
        throw Error(`Can not convert CID version ${this.version} to version 0. This is a bug please report`);
      }
    }
  }
  toV1() {
    switch (this.version) {
      case 0: {
        const { code: code6, digest: digest4 } = this.multihash;
        const multihash = create3(code6, digest4);
        return _CID.createV1(this.code, multihash);
      }
      case 1: {
        return this;
      }
      default: {
        throw Error(`Can not convert CID version ${this.version} to version 1. This is a bug please report`);
      }
    }
  }
  equals(other) {
    return _CID.equals(this, other);
  }
  static equals(self, other) {
    const unknown = other;
    return unknown != null && self.code === unknown.code && self.version === unknown.version && equals6(self.multihash, unknown.multihash);
  }
  toString(base6) {
    return format3(this, base6);
  }
  toJSON() {
    return { "/": format3(this) };
  }
  link() {
    return this;
  }
  [Symbol.toStringTag] = "CID";
  // Legacy
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `CID(${this.toString()})`;
  }
  /**
   * Takes any input `value` and returns a `CID` instance if it was
   * a `CID` otherwise returns `null`. If `value` is instanceof `CID`
   * it will return value back. If `value` is not instance of this CID
   * class, but is compatible CID it will return new instance of this
   * `CID` class. Otherwise returns null.
   *
   * This allows two different incompatible versions of CID library to
   * co-exist and interop as long as binary interface is compatible.
   */
  static asCID(input) {
    if (input == null) {
      return null;
    }
    const value = input;
    if (value instanceof _CID) {
      return value;
    } else if (value["/"] != null && value["/"] === value.bytes || value.asCID === value) {
      const { version, code: code6, multihash, bytes } = value;
      return new _CID(version, code6, multihash, bytes ?? encodeCID3(version, code6, multihash.bytes));
    } else if (value[cidSymbol3] === true) {
      const { version, multihash, code: code6 } = value;
      const digest4 = decode13(multihash);
      return _CID.create(version, code6, digest4);
    } else {
      return null;
    }
  }
  /**
   * @param version - Version of the CID
   * @param code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param digest - (Multi)hash of the of the content.
   */
  static create(version, code6, digest4) {
    if (typeof code6 !== "number") {
      throw new Error("String codecs are no longer supported");
    }
    if (!(digest4.bytes instanceof Uint8Array)) {
      throw new Error("Invalid digest");
    }
    switch (version) {
      case 0: {
        if (code6 !== DAG_PB_CODE3) {
          throw new Error(`Version 0 CID must use dag-pb (code: ${DAG_PB_CODE3}) block encoding`);
        } else {
          return new _CID(version, code6, digest4, digest4.bytes);
        }
      }
      case 1: {
        const bytes = encodeCID3(version, code6, digest4.bytes);
        return new _CID(version, code6, digest4, bytes);
      }
      default: {
        throw new Error("Invalid version");
      }
    }
  }
  /**
   * Simplified version of `create` for CIDv0.
   */
  static createV0(digest4) {
    return _CID.create(0, DAG_PB_CODE3, digest4);
  }
  /**
   * Simplified version of `create` for CIDv1.
   *
   * @param code - Content encoding format code.
   * @param digest - Multihash of the content.
   */
  static createV1(code6, digest4) {
    return _CID.create(1, code6, digest4);
  }
  /**
   * Decoded a CID from its binary representation. The byte array must contain
   * only the CID with no additional bytes.
   *
   * An error will be thrown if the bytes provided do not contain a valid
   * binary representation of a CID.
   */
  static decode(bytes) {
    const [cid, remainder] = _CID.decodeFirst(bytes);
    if (remainder.length !== 0) {
      throw new Error("Incorrect length");
    }
    return cid;
  }
  /**
   * Decoded a CID from its binary representation at the beginning of a byte
   * array.
   *
   * Returns an array with the first element containing the CID and the second
   * element containing the remainder of the original byte array. The remainder
   * will be a zero-length byte array if the provided bytes only contained a
   * binary CID representation.
   */
  static decodeFirst(bytes) {
    const specs = _CID.inspectBytes(bytes);
    const prefixSize = specs.size - specs.multihashSize;
    const multihashBytes = coerce3(bytes.subarray(prefixSize, prefixSize + specs.multihashSize));
    if (multihashBytes.byteLength !== specs.multihashSize) {
      throw new Error("Incorrect length");
    }
    const digestBytes = multihashBytes.subarray(specs.multihashSize - specs.digestSize);
    const digest4 = new Digest3(specs.multihashCode, specs.digestSize, digestBytes, multihashBytes);
    const cid = specs.version === 0 ? _CID.createV0(digest4) : _CID.createV1(specs.codec, digest4);
    return [cid, bytes.subarray(specs.size)];
  }
  /**
   * Inspect the initial bytes of a CID to determine its properties.
   *
   * Involves decoding up to 4 varints. Typically this will require only 4 to 6
   * bytes but for larger multicodec code values and larger multihash digest
   * lengths these varints can be quite large. It is recommended that at least
   * 10 bytes be made available in the `initialBytes` argument for a complete
   * inspection.
   */
  static inspectBytes(initialBytes) {
    let offset = 0;
    const next = () => {
      const [i, length6] = decode12(initialBytes.subarray(offset));
      offset += length6;
      return i;
    };
    let version = next();
    let codec = DAG_PB_CODE3;
    if (version === 18) {
      version = 0;
      offset = 0;
    } else {
      codec = next();
    }
    if (version !== 0 && version !== 1) {
      throw new RangeError(`Invalid CID version ${version}`);
    }
    const prefixSize = offset;
    const multihashCode = next();
    const digestSize = next();
    const size = offset + digestSize;
    const multihashSize = size - prefixSize;
    return { version, codec, multihashCode, digestSize, multihashSize, size };
  }
  /**
   * Takes cid in a string representation and creates an instance. If `base`
   * decoder is not provided will use a default from the configuration. It will
   * throw an error if encoding of the CID is not compatible with supplied (or
   * a default decoder).
   */
  static parse(source, base6) {
    const [prefix, bytes] = parseCIDtoBytes3(source, base6);
    const cid = _CID.decode(bytes);
    if (cid.version === 0 && source[0] !== "Q") {
      throw Error("Version 0 CID string must not include multibase prefix");
    }
    baseCache3(cid).set(prefix, source);
    return cid;
  }
};
function parseCIDtoBytes3(source, base6) {
  switch (source[0]) {
    // CIDv0 is parsed differently
    case "Q": {
      const decoder = base6 ?? base58btc3;
      return [
        base58btc3.prefix,
        decoder.decode(`${base58btc3.prefix}${source}`)
      ];
    }
    case base58btc3.prefix: {
      const decoder = base6 ?? base58btc3;
      return [base58btc3.prefix, decoder.decode(source)];
    }
    case base323.prefix: {
      const decoder = base6 ?? base323;
      return [base323.prefix, decoder.decode(source)];
    }
    case base362.prefix: {
      const decoder = base6 ?? base362;
      return [base362.prefix, decoder.decode(source)];
    }
    default: {
      if (base6 == null) {
        throw Error("To parse non base32, base36 or base58btc encoded CID multibase decoder must be provided");
      }
      return [source[0], base6.decode(source)];
    }
  }
}
function toStringV03(bytes, cache5, base6) {
  const { prefix } = base6;
  if (prefix !== base58btc3.prefix) {
    throw Error(`Cannot string encode V0 in ${base6.name} encoding`);
  }
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes).slice(1);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
}
function toStringV13(bytes, cache5, base6) {
  const { prefix } = base6;
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
}
var DAG_PB_CODE3 = 112;
var SHA_256_CODE3 = 18;
function encodeCID3(version, code6, multihash) {
  const codeOffset = encodingLength4(version);
  const hashOffset = codeOffset + encodingLength4(code6);
  const bytes = new Uint8Array(hashOffset + multihash.byteLength);
  encodeTo3(version, bytes, 0);
  encodeTo3(code6, bytes, codeOffset);
  bytes.set(multihash, hashOffset);
  return bytes;
}
var cidSymbol3 = /* @__PURE__ */ Symbol.for("@ipld/js-cid/CID");

// node_modules/.pnpm/@ipld+dag-pb@4.2.0/node_modules/@ipld/dag-pb/src/pb-decode.js
var textDecoder2 = new TextDecoder();
function decodeVarint(bytes, offset) {
  let v = 0;
  for (let shift = 0; ; shift += 7) {
    if (shift >= 64) {
      throw new Error("protobuf: varint overflow");
    }
    if (offset >= bytes.length) {
      throw new Error("protobuf: unexpected end of data");
    }
    const b = bytes[offset++];
    v += shift < 28 ? (b & 127) << shift : (b & 127) * 2 ** shift;
    if (b < 128) {
      break;
    }
  }
  return [v, offset];
}
function decodeBytes(bytes, offset) {
  let byteLen;
  [byteLen, offset] = decodeVarint(bytes, offset);
  const postOffset = offset + byteLen;
  if (byteLen < 0 || postOffset < 0) {
    throw new Error("protobuf: invalid length");
  }
  if (postOffset > bytes.length) {
    throw new Error("protobuf: unexpected end of data");
  }
  return [bytes.subarray(offset, postOffset), postOffset];
}
function decodeKey(bytes, index) {
  let wire;
  [wire, index] = decodeVarint(bytes, index);
  return [wire & 7, wire >> 3, index];
}
function decodeLink(bytes) {
  const link = {};
  const l = bytes.length;
  let index = 0;
  while (index < l) {
    let wireType, fieldNum;
    [wireType, fieldNum, index] = decodeKey(bytes, index);
    if (fieldNum === 1) {
      if (link.Hash) {
        throw new Error("protobuf: (PBLink) duplicate Hash section");
      }
      if (wireType !== 2) {
        throw new Error(`protobuf: (PBLink) wrong wireType (${wireType}) for Hash`);
      }
      if (link.Name !== void 0) {
        throw new Error("protobuf: (PBLink) invalid order, found Name before Hash");
      }
      if (link.Tsize !== void 0) {
        throw new Error("protobuf: (PBLink) invalid order, found Tsize before Hash");
      }
      [link.Hash, index] = decodeBytes(bytes, index);
    } else if (fieldNum === 2) {
      if (link.Name !== void 0) {
        throw new Error("protobuf: (PBLink) duplicate Name section");
      }
      if (wireType !== 2) {
        throw new Error(`protobuf: (PBLink) wrong wireType (${wireType}) for Name`);
      }
      if (link.Tsize !== void 0) {
        throw new Error("protobuf: (PBLink) invalid order, found Tsize before Name");
      }
      let byts;
      [byts, index] = decodeBytes(bytes, index);
      link.Name = textDecoder2.decode(byts);
    } else if (fieldNum === 3) {
      if (link.Tsize !== void 0) {
        throw new Error("protobuf: (PBLink) duplicate Tsize section");
      }
      if (wireType !== 0) {
        throw new Error(`protobuf: (PBLink) wrong wireType (${wireType}) for Tsize`);
      }
      [link.Tsize, index] = decodeVarint(bytes, index);
    } else {
      throw new Error(`protobuf: (PBLink) invalid fieldNumber, expected 1, 2 or 3, got ${fieldNum}`);
    }
  }
  if (index > l) {
    throw new Error("protobuf: (PBLink) unexpected end of data");
  }
  return link;
}
function decodeNode(bytes) {
  const l = bytes.length;
  let index = 0;
  let links = void 0;
  let linksBeforeData = false;
  let data = void 0;
  while (index < l) {
    let wireType, fieldNum;
    [wireType, fieldNum, index] = decodeKey(bytes, index);
    if (wireType !== 2) {
      throw new Error(`protobuf: (PBNode) invalid wireType, expected 2, got ${wireType}`);
    }
    if (fieldNum === 1) {
      if (data) {
        throw new Error("protobuf: (PBNode) duplicate Data section");
      }
      [data, index] = decodeBytes(bytes, index);
      if (links) {
        linksBeforeData = true;
      }
    } else if (fieldNum === 2) {
      if (linksBeforeData) {
        throw new Error("protobuf: (PBNode) duplicate Links section");
      } else if (!links) {
        links = [];
      }
      let byts;
      [byts, index] = decodeBytes(bytes, index);
      links.push(decodeLink(byts));
    } else {
      throw new Error(`protobuf: (PBNode) invalid fieldNumber, expected 1 or 2, got ${fieldNum}`);
    }
  }
  if (index > l) {
    throw new Error("protobuf: (PBNode) unexpected end of data");
  }
  const node = {};
  if (data) {
    node.Data = data;
  }
  node.Links = links || [];
  return node;
}

// node_modules/.pnpm/@ipld+dag-pb@4.2.0/node_modules/@ipld/dag-pb/src/pb-encode.js
var textEncoder2 = new TextEncoder();
var maxInt32 = 2 ** 32;
var maxUInt32 = 2 ** 31;
function encodeLink(link, bytes) {
  let i = bytes.length;
  if (typeof link.Tsize === "number") {
    if (link.Tsize < 0) {
      throw new Error("Tsize cannot be negative");
    }
    if (!Number.isSafeInteger(link.Tsize)) {
      throw new Error("Tsize too large for encoding");
    }
    i = encodeVarint(bytes, i, link.Tsize) - 1;
    bytes[i] = 24;
  }
  if (typeof link.Name === "string") {
    const nameBytes = textEncoder2.encode(link.Name);
    i -= nameBytes.length;
    bytes.set(nameBytes, i);
    i = encodeVarint(bytes, i, nameBytes.length) - 1;
    bytes[i] = 18;
  }
  if (link.Hash) {
    i -= link.Hash.length;
    bytes.set(link.Hash, i);
    i = encodeVarint(bytes, i, link.Hash.length) - 1;
    bytes[i] = 10;
  }
  return bytes.length - i;
}
function encodeData(i, node, bytes) {
  i -= node.Data.length;
  bytes.set(node.Data, i);
  i = encodeVarint(bytes, i, node.Data.length) - 1;
  bytes[i] = 10;
  return i;
}
function encodeNode(node, options) {
  const size = sizeNode(node);
  const bytes = new Uint8Array(size);
  let i = size;
  const fieldOrder = options?.fieldOrder === "data-first" ? options.fieldOrder : "links-first";
  if (node.Data && fieldOrder === "links-first") {
    i = encodeData(i, node, bytes);
  }
  if (node.Links) {
    for (let index = node.Links.length - 1; index >= 0; index--) {
      const size2 = encodeLink(node.Links[index], bytes.subarray(0, i));
      i -= size2;
      i = encodeVarint(bytes, i, size2) - 1;
      bytes[i] = 18;
    }
  }
  if (node.Data && fieldOrder === "data-first") {
    i = encodeData(i, node, bytes);
  }
  return bytes;
}
function sizeLink(link) {
  let n = 0;
  if (link.Hash) {
    const l = link.Hash.length;
    n += 1 + l + sov(l);
  }
  if (typeof link.Name === "string") {
    const l = textEncoder2.encode(link.Name).length;
    n += 1 + l + sov(l);
  }
  if (typeof link.Tsize === "number") {
    n += 1 + sov(link.Tsize);
  }
  return n;
}
function sizeNode(node) {
  let n = 0;
  if (node.Data) {
    const l = node.Data.length;
    n += 1 + l + sov(l);
  }
  if (node.Links) {
    for (const link of node.Links) {
      const l = sizeLink(link);
      n += 1 + l + sov(l);
    }
  }
  return n;
}
function encodeVarint(bytes, offset, v) {
  offset -= sov(v);
  const base6 = offset;
  while (v >= maxUInt32) {
    bytes[offset++] = v & 127 | 128;
    v /= 128;
  }
  while (v >= 128) {
    bytes[offset++] = v & 127 | 128;
    v >>>= 7;
  }
  bytes[offset] = v;
  return base6;
}
function sov(x) {
  if (x % 2 === 0) {
    x++;
  }
  return Math.floor((len64(x) + 6) / 7);
}
function len64(x) {
  let n = 0;
  if (x >= maxInt32) {
    x = Math.floor(x / maxInt32);
    n = 32;
  }
  if (x >= 1 << 16) {
    x >>>= 16;
    n += 16;
  }
  if (x >= 1 << 8) {
    x >>>= 8;
    n += 8;
  }
  return n + len8tab[x];
}
var len8tab = [
  0,
  1,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  5,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  6,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  7,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8,
  8
];

// node_modules/.pnpm/@ipld+dag-pb@4.2.0/node_modules/@ipld/dag-pb/src/util.js
var pbNodeProperties = ["Data", "Links"];
var pbLinkProperties = ["Hash", "Name", "Tsize"];
var textEncoder3 = new TextEncoder();
function linkComparator(a, b) {
  if (a === b) {
    return 0;
  }
  const abuf = a.Name ? textEncoder3.encode(a.Name) : [];
  const bbuf = b.Name ? textEncoder3.encode(b.Name) : [];
  let x = abuf.length;
  let y = bbuf.length;
  for (let i = 0, len = Math.min(x, y); i < len; ++i) {
    if (abuf[i] !== bbuf[i]) {
      x = abuf[i];
      y = bbuf[i];
      break;
    }
  }
  return x < y ? -1 : y < x ? 1 : 0;
}
function hasOnlyProperties(node, properties) {
  return !Object.keys(node).some((p) => !properties.includes(p));
}
function asLink(link) {
  if (typeof link.asCID === "object") {
    const Hash = CID3.asCID(link);
    if (!Hash) {
      throw new TypeError("Invalid DAG-PB form");
    }
    return { Hash };
  }
  if (typeof link !== "object" || Array.isArray(link)) {
    throw new TypeError("Invalid DAG-PB form");
  }
  const pbl = {};
  if (link.Hash) {
    let cid = CID3.asCID(link.Hash);
    try {
      if (!cid) {
        if (typeof link.Hash === "string") {
          cid = CID3.parse(link.Hash);
        } else if (link.Hash instanceof Uint8Array) {
          cid = CID3.decode(link.Hash);
        }
      }
    } catch (e) {
      throw new TypeError(`Invalid DAG-PB form: ${e.message}`);
    }
    if (cid) {
      pbl.Hash = cid;
    }
  }
  if (!pbl.Hash) {
    throw new TypeError("Invalid DAG-PB form");
  }
  if (typeof link.Name === "string") {
    pbl.Name = link.Name;
  }
  if (typeof link.Tsize === "number") {
    pbl.Tsize = link.Tsize;
  }
  return pbl;
}
function prepare(node) {
  if (node instanceof Uint8Array || typeof node === "string") {
    node = { Data: node };
  }
  if (typeof node !== "object" || Array.isArray(node)) {
    throw new TypeError("Invalid DAG-PB form");
  }
  const pbn = {};
  if (node.Data !== void 0) {
    if (typeof node.Data === "string") {
      pbn.Data = textEncoder3.encode(node.Data);
    } else if (node.Data instanceof Uint8Array) {
      pbn.Data = node.Data;
    } else {
      throw new TypeError("Invalid DAG-PB form");
    }
  }
  if (node.Links !== void 0) {
    if (Array.isArray(node.Links)) {
      pbn.Links = node.Links.map(asLink);
      pbn.Links.sort(linkComparator);
    } else {
      throw new TypeError("Invalid DAG-PB form");
    }
  } else {
    pbn.Links = [];
  }
  return pbn;
}
function validate(node) {
  if (!node || typeof node !== "object" || Array.isArray(node) || node instanceof Uint8Array || node["/"] && node["/"] === node.bytes) {
    throw new TypeError("Invalid DAG-PB form");
  }
  if (!hasOnlyProperties(node, pbNodeProperties)) {
    throw new TypeError("Invalid DAG-PB form (extraneous properties)");
  }
  if (node.Data !== void 0 && !(node.Data instanceof Uint8Array)) {
    throw new TypeError("Invalid DAG-PB form (Data must be bytes)");
  }
  if (!Array.isArray(node.Links)) {
    throw new TypeError("Invalid DAG-PB form (Links must be a list)");
  }
  for (let i = 0; i < node.Links.length; i++) {
    const link = node.Links[i];
    if (!link || typeof link !== "object" || Array.isArray(link) || link instanceof Uint8Array || link["/"] && link["/"] === link.bytes) {
      throw new TypeError("Invalid DAG-PB form (bad link)");
    }
    if (!hasOnlyProperties(link, pbLinkProperties)) {
      throw new TypeError("Invalid DAG-PB form (extraneous properties on link)");
    }
    if (link.Hash === void 0) {
      throw new TypeError("Invalid DAG-PB form (link must have a Hash)");
    }
    if (link.Hash == null || !link.Hash["/"] || link.Hash["/"] !== link.Hash.bytes) {
      throw new TypeError("Invalid DAG-PB form (link Hash must be a CID)");
    }
    if (link.Name !== void 0 && typeof link.Name !== "string") {
      throw new TypeError("Invalid DAG-PB form (link Name must be a string)");
    }
    if (link.Tsize !== void 0) {
      if (typeof link.Tsize !== "number" || link.Tsize % 1 !== 0) {
        throw new TypeError("Invalid DAG-PB form (link Tsize must be an integer)");
      }
      if (link.Tsize < 0) {
        throw new TypeError("Invalid DAG-PB form (link Tsize cannot be negative)");
      }
    }
    if (i > 0 && linkComparator(link, node.Links[i - 1]) === -1) {
      throw new TypeError("Invalid DAG-PB form (links must be sorted by Name bytes)");
    }
  }
}
function createNode(data, links = []) {
  return prepare({ Data: data, Links: links });
}
function createLink(name6, size, cid) {
  return asLink({ Hash: cid, Name: name6, Tsize: size });
}
function toByteView(buf) {
  if (buf instanceof ArrayBuffer) {
    return new Uint8Array(buf, 0, buf.byteLength);
  }
  return buf;
}

// node_modules/.pnpm/@ipld+dag-pb@4.2.0/node_modules/@ipld/dag-pb/src/index.js
var name2 = "dag-pb";
var code2 = 112;
function encode9(node, options) {
  validate(node);
  const pbn = {};
  if (node.Links) {
    pbn.Links = node.Links.map((l) => {
      const link = {};
      if (l.Hash) {
        link.Hash = l.Hash.bytes;
      }
      if (l.Name !== void 0) {
        link.Name = l.Name;
      }
      if (l.Tsize !== void 0) {
        link.Tsize = l.Tsize;
      }
      return link;
    });
  }
  if (node.Data) {
    pbn.Data = node.Data;
  }
  return encodeNode(pbn, options);
}
function decode14(bytes) {
  const buf = toByteView(bytes);
  const pbn = decodeNode(buf);
  const node = {};
  if (pbn.Data) {
    node.Data = pbn.Data;
  }
  if (pbn.Links) {
    node.Links = pbn.Links.map((l) => {
      const link = {};
      try {
        link.Hash = CID3.decode(l.Hash);
      } catch {
      }
      if (!link.Hash) {
        throw new Error("Invalid Hash field found in link, expected CID");
      }
      if (l.Name !== void 0) {
        link.Name = l.Name;
      }
      if (l.Tsize !== void 0) {
        link.Tsize = l.Tsize;
      }
      return link;
    });
  }
  return node;
}

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/hashes/sha2.js
import crypto2 from "crypto";

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/hashes/hasher.js
var from5 = ({ name: name6, code: code6, encode: encode17 }) => new Hasher2(name6, code6, encode17);
var Hasher2 = class {
  /**
   *
   * @param {Name} name
   * @param {Code} code
   * @param {(input: Uint8Array) => Await<Uint8Array>} encode
   */
  constructor(name6, code6, encode17) {
    this.name = name6;
    this.code = code6;
    this.encode = encode17;
  }
  /**
   * @param {Uint8Array} input
   * @returns {Await<Digest.Digest<Code, number>>}
   */
  digest(input) {
    if (input instanceof Uint8Array) {
      const result = this.encode(input);
      return result instanceof Uint8Array ? create2(this.code, result) : result.then((digest4) => create2(this.code, digest4));
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/hashes/sha2.js
var sha2562 = from5({
  name: "sha2-256",
  code: 18,
  encode: (input) => coerce2(crypto2.createHash("sha256").update(input).digest())
});
var sha5122 = from5({
  name: "sha2-512",
  code: 19,
  encode: (input) => coerce2(crypto2.createHash("sha512").update(input).digest())
});

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/utils/persist.js
var persist = async (buffer, blockstore, options) => {
  if (options.codec == null) {
    options.codec = src_exports;
  }
  const multihash = await sha2562.digest(buffer);
  const cid = CID2.create(options.cidVersion, options.codec.code, multihash);
  await blockstore.put(cid, buffer, options);
  return cid;
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/dir.js
var dirBuilder = async (dir, blockstore, options) => {
  const unixfs = new UnixFS({
    type: "directory",
    mtime: dir.mtime,
    mode: dir.mode
  });
  const block = encode9(prepare({ Data: unixfs.marshal() }));
  const cid = await persist(block, blockstore, options);
  const path = dir.path;
  return {
    cid,
    path,
    unixfs,
    size: BigInt(block.length),
    originalPath: dir.originalPath,
    block
  };
};

// node_modules/.pnpm/multiformats@11.0.2/node_modules/multiformats/src/codecs/raw.js
var raw_exports2 = {};
__export(raw_exports2, {
  code: () => code3,
  decode: () => decode15,
  encode: () => encode10,
  name: () => name3
});
var name3 = "raw";
var code3 = 85;
var encode10 = (node) => coerce2(node);
var decode15 = (data) => coerce2(data);

// node_modules/.pnpm/progress-events@1.1.0/node_modules/progress-events/dist/src/index.js
var CustomProgressEvent = class extends Event {
  type;
  detail;
  constructor(type, detail) {
    super(type);
    this.type = type;
    this.detail = detail;
  }
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/file.js
async function* buildFileBatch(file, blockstore, options) {
  let count = -1;
  let previous;
  for await (const entry of parallelBatch(options.bufferImporter(file, blockstore), options.blockWriteConcurrency)) {
    count++;
    if (count === 0) {
      previous = {
        ...entry,
        single: true
      };
      continue;
    } else if (count === 1 && previous != null) {
      yield {
        ...previous,
        block: void 0,
        single: void 0
      };
      previous = void 0;
    }
    yield {
      ...entry,
      block: void 0
    };
  }
  if (previous != null) {
    yield previous;
  }
}
function isSingleBlockImport(result) {
  return result.single === true;
}
var reduce = (file, blockstore, options) => {
  const reducer = async function(leaves) {
    if (leaves.length === 1 && isSingleBlockImport(leaves[0]) && options.reduceSingleLeafToSelf) {
      const leaf = leaves[0];
      let node2 = leaf.block;
      if (isSingleBlockImport(leaf) && (file.mtime !== void 0 || file.mode !== void 0)) {
        leaf.unixfs = new UnixFS({
          type: "file",
          mtime: file.mtime,
          mode: file.mode,
          data: leaf.block
        });
        node2 = { Data: leaf.unixfs.marshal(), Links: [] };
        leaf.block = encode9(prepare(node2));
        leaf.cid = await persist(leaf.block, blockstore, {
          ...options,
          cidVersion: options.cidVersion
        });
        leaf.size = BigInt(leaf.block.length);
      }
      options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:layout", {
        cid: leaf.cid,
        path: leaf.originalPath
      }));
      return {
        cid: leaf.cid,
        path: file.path,
        unixfs: leaf.unixfs,
        size: leaf.size,
        originalPath: leaf.originalPath
      };
    }
    const f = new UnixFS({
      type: "file",
      mtime: file.mtime,
      mode: file.mode
    });
    const links = leaves.filter((leaf) => {
      if (leaf.cid.code === code3 && leaf.size > 0) {
        return true;
      }
      if (leaf.unixfs != null && leaf.unixfs.data == null && leaf.unixfs.fileSize() > 0n) {
        return true;
      }
      return Boolean(leaf.unixfs?.data?.length);
    }).map((leaf) => {
      if (leaf.cid.code === code3) {
        f.addBlockSize(leaf.size);
        return {
          Name: "",
          Tsize: Number(leaf.size),
          Hash: leaf.cid
        };
      }
      if (leaf.unixfs == null || leaf.unixfs.data == null) {
        f.addBlockSize(leaf.unixfs?.fileSize() ?? 0n);
      } else {
        f.addBlockSize(BigInt(leaf.unixfs.data.length));
      }
      return {
        Name: "",
        Tsize: Number(leaf.size),
        Hash: leaf.cid
      };
    });
    const node = {
      Data: f.marshal(),
      Links: links
    };
    const block = encode9(prepare(node));
    const cid = await persist(block, blockstore, options);
    options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:layout", {
      cid,
      path: file.originalPath
    }));
    return {
      cid,
      path: file.path,
      unixfs: f,
      size: BigInt(block.length + node.Links.reduce((acc, curr) => acc + (curr.Tsize ?? 0), 0)),
      originalPath: file.originalPath,
      block
    };
  };
  return reducer;
};
var fileBuilder = async (file, block, options) => {
  return await options.layout(buildFileBatch(file, block, options), reduce(file, block, options));
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/index.js
var import_err_code = __toESM(require_err_code(), 1);
function isIterable(thing) {
  return Symbol.iterator in thing;
}
function isAsyncIterable(thing) {
  return Symbol.asyncIterator in thing;
}
function contentAsAsyncIterable(content) {
  try {
    if (content instanceof Uint8Array) {
      return (async function* () {
        yield content;
      })();
    } else if (isIterable(content)) {
      return (async function* () {
        yield* content;
      })();
    } else if (isAsyncIterable(content)) {
      return content;
    }
  } catch {
    throw (0, import_err_code.default)(new Error("Content was invalid"), "ERR_INVALID_CONTENT");
  }
  throw (0, import_err_code.default)(new Error("Content was invalid"), "ERR_INVALID_CONTENT");
}
function defaultDagBuilder(options) {
  return async function* dagBuilder(source, blockstore) {
    for await (const entry of source) {
      let originalPath;
      if (entry.path != null) {
        originalPath = entry.path;
        entry.path = entry.path.split("/").filter((path) => path != null && path !== ".").join("/");
      }
      if (isFileCandidate(entry)) {
        const file = {
          path: entry.path,
          mtime: entry.mtime,
          mode: entry.mode,
          content: (async function* () {
            let bytesRead = 0n;
            for await (const chunk of options.chunker(options.chunkValidator(contentAsAsyncIterable(entry.content)))) {
              const currentChunkSize = BigInt(chunk.byteLength);
              bytesRead += currentChunkSize;
              options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:read", {
                bytesRead,
                chunkSize: currentChunkSize,
                path: entry.path
              }));
              yield chunk;
            }
          })(),
          originalPath
        };
        yield async () => await fileBuilder(file, blockstore, options);
      } else if (entry.path != null) {
        const dir = {
          path: entry.path,
          mtime: entry.mtime,
          mode: entry.mode,
          originalPath
        };
        yield async () => await dirBuilder(dir, blockstore, options);
      } else {
        throw new Error("Import candidate must have content or path or both");
      }
    }
  };
}
function isFileCandidate(entry) {
  return entry.content != null;
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dir.js
var Dir = class {
  constructor(props, options) {
    this.options = options ?? {};
    this.root = props.root;
    this.dir = props.dir;
    this.path = props.path;
    this.dirty = props.dirty;
    this.flat = props.flat;
    this.parent = props.parent;
    this.parentKey = props.parentKey;
    this.unixfs = props.unixfs;
    this.mode = props.mode;
    this.mtime = props.mtime;
  }
};
var CID_V0 = CID2.parse("QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn");
var CID_V1 = CID2.parse("zdj7WbTaiJT1fgatdet9Ei9iDB5hdCxkbVyhyh8YTUnXMiwYi");

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dir-flat.js
var DirFlat = class extends Dir {
  constructor(props, options) {
    super(props, options);
    this._children = /* @__PURE__ */ new Map();
  }
  async put(name6, value) {
    this.cid = void 0;
    this.size = void 0;
    this.nodeSize = void 0;
    this._children.set(name6, value);
  }
  async get(name6) {
    return await Promise.resolve(this._children.get(name6));
  }
  childCount() {
    return this._children.size;
  }
  directChildrenCount() {
    return this.childCount();
  }
  onlyChild() {
    return this._children.values().next().value;
  }
  async *eachChildSeries() {
    for (const [key, child] of this._children.entries()) {
      yield {
        key,
        child
      };
    }
  }
  estimateNodeSize() {
    if (this.nodeSize !== void 0) {
      return this.nodeSize;
    }
    this.nodeSize = 0;
    for (const [name6, child] of this._children.entries()) {
      if (child.size != null && child.cid != null) {
        this.nodeSize += name6.length + (this.options.cidVersion === 1 ? CID_V1.bytes.byteLength : CID_V0.bytes.byteLength);
      }
    }
    return this.nodeSize;
  }
  async *flush(block) {
    const links = [];
    for (const [name6, child] of this._children.entries()) {
      let result = child;
      if (child instanceof Dir) {
        for await (const entry of child.flush(block)) {
          result = entry;
          yield entry;
        }
      }
      if (result.size != null && result.cid != null) {
        links.push({
          Name: name6,
          Tsize: Number(result.size),
          Hash: result.cid
        });
      }
    }
    const unixfs = new UnixFS({
      type: "directory",
      mtime: this.mtime,
      mode: this.mode
    });
    const node = { Data: unixfs.marshal(), Links: links };
    const buffer = encode9(prepare(node));
    const cid = await persist(buffer, block, this.options);
    const size = buffer.length + node.Links.reduce(
      /**
       * @param {number} acc
       * @param {PBLink} curr
       */
      (acc, curr) => acc + (curr.Tsize == null ? 0 : curr.Tsize),
      0
    );
    this.cid = cid;
    this.size = size;
    yield {
      cid,
      unixfs,
      path: this.path,
      size: BigInt(size)
    };
  }
};

// node_modules/.pnpm/hamt-sharding@3.0.8/node_modules/hamt-sharding/dist/src/bucket.js
var import_sparse_array = __toESM(require_sparse_array(), 1);

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/from-string.node.js
import { Buffer as Buffer5 } from "node:buffer";

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base10.js
var base10_exports2 = {};
__export(base10_exports2, {
  base10: () => base102
});
var base102 = baseX3({
  prefix: "9",
  name: "base10",
  alphabet: "0123456789"
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base16.js
var base16_exports2 = {};
__export(base16_exports2, {
  base16: () => base162,
  base16upper: () => base16upper2
});
var base162 = rfc46483({
  prefix: "f",
  name: "base16",
  alphabet: "0123456789abcdef",
  bitsPerChar: 4,
  caseInsensitive: true
});
var base16upper2 = rfc46483({
  prefix: "F",
  name: "base16upper",
  alphabet: "0123456789ABCDEF",
  bitsPerChar: 4,
  caseInsensitive: true
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base2.js
var base2_exports2 = {};
__export(base2_exports2, {
  base2: () => base22
});
var base22 = rfc46483({
  prefix: "0",
  name: "base2",
  alphabet: "01",
  bitsPerChar: 1
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base256emoji.js
var base256emoji_exports2 = {};
__export(base256emoji_exports2, {
  base256emoji: () => base256emoji2
});
var alphabet2 = Array.from("\u{1F680}\u{1FA90}\u2604\u{1F6F0}\u{1F30C}\u{1F311}\u{1F312}\u{1F313}\u{1F314}\u{1F315}\u{1F316}\u{1F317}\u{1F318}\u{1F30D}\u{1F30F}\u{1F30E}\u{1F409}\u2600\u{1F4BB}\u{1F5A5}\u{1F4BE}\u{1F4BF}\u{1F602}\u2764\u{1F60D}\u{1F923}\u{1F60A}\u{1F64F}\u{1F495}\u{1F62D}\u{1F618}\u{1F44D}\u{1F605}\u{1F44F}\u{1F601}\u{1F525}\u{1F970}\u{1F494}\u{1F496}\u{1F499}\u{1F622}\u{1F914}\u{1F606}\u{1F644}\u{1F4AA}\u{1F609}\u263A\u{1F44C}\u{1F917}\u{1F49C}\u{1F614}\u{1F60E}\u{1F607}\u{1F339}\u{1F926}\u{1F389}\u{1F49E}\u270C\u2728\u{1F937}\u{1F631}\u{1F60C}\u{1F338}\u{1F64C}\u{1F60B}\u{1F497}\u{1F49A}\u{1F60F}\u{1F49B}\u{1F642}\u{1F493}\u{1F929}\u{1F604}\u{1F600}\u{1F5A4}\u{1F603}\u{1F4AF}\u{1F648}\u{1F447}\u{1F3B6}\u{1F612}\u{1F92D}\u2763\u{1F61C}\u{1F48B}\u{1F440}\u{1F62A}\u{1F611}\u{1F4A5}\u{1F64B}\u{1F61E}\u{1F629}\u{1F621}\u{1F92A}\u{1F44A}\u{1F973}\u{1F625}\u{1F924}\u{1F449}\u{1F483}\u{1F633}\u270B\u{1F61A}\u{1F61D}\u{1F634}\u{1F31F}\u{1F62C}\u{1F643}\u{1F340}\u{1F337}\u{1F63B}\u{1F613}\u2B50\u2705\u{1F97A}\u{1F308}\u{1F608}\u{1F918}\u{1F4A6}\u2714\u{1F623}\u{1F3C3}\u{1F490}\u2639\u{1F38A}\u{1F498}\u{1F620}\u261D\u{1F615}\u{1F33A}\u{1F382}\u{1F33B}\u{1F610}\u{1F595}\u{1F49D}\u{1F64A}\u{1F639}\u{1F5E3}\u{1F4AB}\u{1F480}\u{1F451}\u{1F3B5}\u{1F91E}\u{1F61B}\u{1F534}\u{1F624}\u{1F33C}\u{1F62B}\u26BD\u{1F919}\u2615\u{1F3C6}\u{1F92B}\u{1F448}\u{1F62E}\u{1F646}\u{1F37B}\u{1F343}\u{1F436}\u{1F481}\u{1F632}\u{1F33F}\u{1F9E1}\u{1F381}\u26A1\u{1F31E}\u{1F388}\u274C\u270A\u{1F44B}\u{1F630}\u{1F928}\u{1F636}\u{1F91D}\u{1F6B6}\u{1F4B0}\u{1F353}\u{1F4A2}\u{1F91F}\u{1F641}\u{1F6A8}\u{1F4A8}\u{1F92C}\u2708\u{1F380}\u{1F37A}\u{1F913}\u{1F619}\u{1F49F}\u{1F331}\u{1F616}\u{1F476}\u{1F974}\u25B6\u27A1\u2753\u{1F48E}\u{1F4B8}\u2B07\u{1F628}\u{1F31A}\u{1F98B}\u{1F637}\u{1F57A}\u26A0\u{1F645}\u{1F61F}\u{1F635}\u{1F44E}\u{1F932}\u{1F920}\u{1F927}\u{1F4CC}\u{1F535}\u{1F485}\u{1F9D0}\u{1F43E}\u{1F352}\u{1F617}\u{1F911}\u{1F30A}\u{1F92F}\u{1F437}\u260E\u{1F4A7}\u{1F62F}\u{1F486}\u{1F446}\u{1F3A4}\u{1F647}\u{1F351}\u2744\u{1F334}\u{1F4A3}\u{1F438}\u{1F48C}\u{1F4CD}\u{1F940}\u{1F922}\u{1F445}\u{1F4A1}\u{1F4A9}\u{1F450}\u{1F4F8}\u{1F47B}\u{1F910}\u{1F92E}\u{1F3BC}\u{1F975}\u{1F6A9}\u{1F34E}\u{1F34A}\u{1F47C}\u{1F48D}\u{1F4E3}\u{1F942}");
var alphabetBytesToChars2 = alphabet2.reduce((p, c, i) => {
  p[i] = c;
  return p;
}, []);
var alphabetCharsToBytes2 = alphabet2.reduce((p, c, i) => {
  const codePoint = c.codePointAt(0);
  if (codePoint == null) {
    throw new Error(`Invalid character: ${c}`);
  }
  p[codePoint] = i;
  return p;
}, []);
function encode11(data) {
  return data.reduce((p, c) => {
    p += alphabetBytesToChars2[c];
    return p;
  }, "");
}
function decode16(str) {
  const byts = [];
  for (const char of str) {
    const codePoint = char.codePointAt(0);
    if (codePoint == null) {
      throw new Error(`Invalid character: ${char}`);
    }
    const byt = alphabetCharsToBytes2[codePoint];
    if (byt == null) {
      throw new Error(`Non-base256emoji character: ${char}`);
    }
    byts.push(byt);
  }
  return new Uint8Array(byts);
}
var base256emoji2 = from4({
  prefix: "\u{1F680}",
  name: "base256emoji",
  encode: encode11,
  decode: decode16
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base64.js
var base64_exports2 = {};
__export(base64_exports2, {
  base64: () => base642,
  base64pad: () => base64pad2,
  base64url: () => base64url2,
  base64urlpad: () => base64urlpad2
});
var base642 = rfc46483({
  prefix: "m",
  name: "base64",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
  bitsPerChar: 6
});
var base64pad2 = rfc46483({
  prefix: "M",
  name: "base64pad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=",
  bitsPerChar: 6
});
var base64url2 = rfc46483({
  prefix: "u",
  name: "base64url",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
  bitsPerChar: 6
});
var base64urlpad2 = rfc46483({
  prefix: "U",
  name: "base64urlpad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=",
  bitsPerChar: 6
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/base8.js
var base8_exports2 = {};
__export(base8_exports2, {
  base8: () => base82
});
var base82 = rfc46483({
  prefix: "7",
  name: "base8",
  alphabet: "01234567",
  bitsPerChar: 3
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/bases/identity.js
var identity_exports3 = {};
__export(identity_exports3, {
  identity: () => identity3
});
var identity3 = from4({
  prefix: "\0",
  name: "identity",
  encode: (buf) => toString2(coerce3(buf)),
  decode: (str) => coerce3(fromString3(str))
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/codecs/json.js
var textEncoder4 = new TextEncoder();
var textDecoder3 = new TextDecoder();

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/hashes/identity.js
var identity_exports4 = {};
__export(identity_exports4, {
  identity: () => identity4
});
var code4 = 0;
var name4 = "identity";
var encode12 = coerce3;
function digest2(input, options) {
  if (options?.truncate != null && options.truncate !== input.byteLength) {
    if (options.truncate < 0 || options.truncate > input.byteLength) {
      throw new Error(`Invalid truncate option, must be less than or equal to ${input.byteLength}`);
    }
    input = input.subarray(0, options.truncate);
  }
  return create3(code4, encode12(input));
}
var identity4 = { code: code4, name: name4, encode: encode12, digest: digest2 };

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/hashes/sha2.js
var sha2_exports2 = {};
__export(sha2_exports2, {
  sha256: () => sha2563,
  sha512: () => sha5123
});
import crypto3 from "node:crypto";

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/hashes/hasher.js
var DEFAULT_MIN_DIGEST_LENGTH2 = 20;
function from6({ name: name6, code: code6, encode: encode17, minDigestLength, maxDigestLength }) {
  return new Hasher3(name6, code6, encode17, minDigestLength, maxDigestLength);
}
var Hasher3 = class {
  name;
  code;
  encode;
  minDigestLength;
  maxDigestLength;
  constructor(name6, code6, encode17, minDigestLength, maxDigestLength) {
    this.name = name6;
    this.code = code6;
    this.encode = encode17;
    this.minDigestLength = minDigestLength ?? DEFAULT_MIN_DIGEST_LENGTH2;
    this.maxDigestLength = maxDigestLength;
  }
  digest(input, options) {
    if (options?.truncate != null) {
      if (options.truncate < this.minDigestLength) {
        throw new Error(`Invalid truncate option, must be greater than or equal to ${this.minDigestLength}`);
      }
      if (this.maxDigestLength != null && options.truncate > this.maxDigestLength) {
        throw new Error(`Invalid truncate option, must be less than or equal to ${this.maxDigestLength}`);
      }
    }
    if (input instanceof Uint8Array) {
      const result = this.encode(input);
      if (result instanceof Uint8Array) {
        return createDigest2(result, this.code, options?.truncate);
      }
      return result.then((digest4) => createDigest2(digest4, this.code, options?.truncate));
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
function createDigest2(digest4, code6, truncate) {
  if (truncate != null && truncate !== digest4.byteLength) {
    if (truncate > digest4.byteLength) {
      throw new Error(`Invalid truncate option, must be less than or equal to ${digest4.byteLength}`);
    }
    digest4 = digest4.subarray(0, truncate);
  }
  return create3(code6, digest4);
}

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/hashes/sha2.js
var sha2563 = from6({
  name: "sha2-256",
  code: 18,
  encode: (input) => coerce3(crypto3.createHash("sha256").update(input).digest())
});
var sha5123 = from6({
  name: "sha2-512",
  code: 19,
  encode: (input) => coerce3(crypto3.createHash("sha512").update(input).digest())
});

// node_modules/.pnpm/multiformats@14.0.5/node_modules/multiformats/dist/src/basics.js
var bases2 = { ...identity_exports3, ...base2_exports2, ...base8_exports2, ...base10_exports2, ...base16_exports2, ...base32_exports2, ...base36_exports2, ...base58_exports2, ...base64_exports2, ...base256emoji_exports2 };
var hashes2 = { ...sha2_exports2, ...identity_exports4 };

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/alloc.node.js
import { Buffer as Buffer4 } from "node:buffer";

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/util/as-uint8array.node.js
function asUint8Array2(buf) {
  if (buf.buffer instanceof ArrayBuffer) {
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const b = buf.slice();
  return new Uint8Array(b.buffer, 0, b.byteLength);
}

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/alloc.node.js
function allocUnsafe2(size = 0) {
  return asUint8Array2(Buffer4.allocUnsafe(size));
}

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/util/bases.js
function createCodec3(name6, prefix, encode17, decode22) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode22
    }
  };
}
var string2 = createCodec3("utf8", "u", (buf) => {
  const decoder = new TextDecoder("utf8");
  return "u" + decoder.decode(buf);
}, (str) => {
  const encoder = new TextEncoder();
  return encoder.encode(str.substring(1));
});
var ascii2 = createCodec3("ascii", "a", (buf) => {
  let string4 = "a";
  for (let i = 0; i < buf.length; i++) {
    string4 += String.fromCharCode(buf[i]);
  }
  return string4;
}, (str) => {
  str = str.substring(1);
  const buf = allocUnsafe2(str.length);
  for (let i = 0; i < str.length; i++) {
    buf[i] = str.charCodeAt(i);
  }
  return buf;
});
var BASES2 = {
  utf8: string2,
  "utf-8": string2,
  hex: bases2.base16,
  latin1: ascii2,
  ascii: ascii2,
  binary: ascii2,
  ...bases2
};
var bases_default2 = BASES2;

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/from-string.node.js
function fromString4(string4, encoding = "utf8") {
  const base6 = bases_default2[encoding];
  if (base6 == null) {
    throw new Error(`Unsupported encoding "${encoding}"`);
  }
  if (encoding === "utf8" || encoding === "utf-8") {
    return asUint8Array2(Buffer5.from(string4, "utf-8"));
  }
  return base6.decoder.decode(`${base6.prefix}${string4}`);
}

// node_modules/.pnpm/hamt-sharding@3.0.8/node_modules/hamt-sharding/dist/src/bucket.js
var Bucket = class _Bucket {
  _options;
  _popCount;
  _parent;
  _posAtParent;
  _children;
  key;
  constructor(options, parent, posAtParent = 0) {
    this._options = options;
    this._popCount = 0;
    this._parent = parent;
    this._posAtParent = posAtParent;
    this._children = new import_sparse_array.default();
    this.key = null;
  }
  async put(key, value) {
    const place = await this._findNewBucketAndPos(key);
    place.bucket._putAt(place, key, value);
  }
  async get(key) {
    const child = await this._findChild(key);
    if (child != null) {
      return child.value;
    }
  }
  async del(key) {
    const place = await this._findPlace(key);
    const child = place.bucket._at(place.pos);
    if (child != null && child.key === key) {
      place.bucket._delAt(place.pos);
    }
  }
  leafCount() {
    const children = this._children.compactArray();
    return children.reduce((acc, child) => {
      if (child instanceof _Bucket) {
        return acc + child.leafCount();
      }
      return acc + 1;
    }, 0);
  }
  childrenCount() {
    return this._children.length;
  }
  onlyChild() {
    return this._children.get(0);
  }
  *eachLeafSeries() {
    const children = this._children.compactArray();
    for (const child of children) {
      if (child instanceof _Bucket) {
        yield* child.eachLeafSeries();
      } else {
        yield child;
      }
    }
  }
  serialize(map, reduce2) {
    const acc = [];
    return reduce2(this._children.reduce((acc2, child, index) => {
      if (child != null) {
        if (child instanceof _Bucket) {
          acc2.push(child.serialize(map, reduce2));
        } else {
          acc2.push(map(child, index));
        }
      }
      return acc2;
    }, acc));
  }
  async asyncTransform(asyncMap, asyncReduce) {
    return asyncTransformBucket(this, asyncMap, asyncReduce);
  }
  toJSON() {
    return this.serialize(mapNode, reduceNodes);
  }
  prettyPrint() {
    return JSON.stringify(this.toJSON(), null, "  ");
  }
  tableSize() {
    return Math.pow(2, this._options.bits);
  }
  async _findChild(key) {
    const result = await this._findPlace(key);
    const child = result.bucket._at(result.pos);
    if (child instanceof _Bucket) {
      return void 0;
    }
    if (child != null && child.key === key) {
      return child;
    }
  }
  async _findPlace(key) {
    const hashValue = this._options.hash(typeof key === "string" ? fromString4(key) : key);
    const index = await hashValue.take(this._options.bits);
    const child = this._children.get(index);
    if (child instanceof _Bucket) {
      return child._findPlace(hashValue);
    }
    return {
      bucket: this,
      pos: index,
      hash: hashValue,
      existingChild: child
    };
  }
  async _findNewBucketAndPos(key) {
    const place = await this._findPlace(key);
    if (place.existingChild != null && place.existingChild.key !== key) {
      const bucket = new _Bucket(this._options, place.bucket, place.pos);
      place.bucket._putObjectAt(place.pos, bucket);
      const newPlace = await bucket._findPlace(place.existingChild.hash);
      newPlace.bucket._putAt(newPlace, place.existingChild.key, place.existingChild.value);
      return bucket._findNewBucketAndPos(place.hash);
    }
    return place;
  }
  _putAt(place, key, value) {
    this._putObjectAt(place.pos, {
      key,
      value,
      hash: place.hash
    });
  }
  _putObjectAt(pos, object) {
    if (this._children.get(pos) == null) {
      this._popCount++;
    }
    this._children.set(pos, object);
  }
  _delAt(pos) {
    if (pos === -1) {
      throw new Error("Invalid position");
    }
    if (this._children.get(pos) != null) {
      this._popCount--;
    }
    this._children.unset(pos);
    this._level();
  }
  _level() {
    if (this._parent != null && this._popCount <= 1) {
      if (this._popCount === 1) {
        const onlyChild = this._children.find(exists);
        if (onlyChild != null && !(onlyChild instanceof _Bucket)) {
          const hash = onlyChild.hash;
          hash.untake(this._options.bits);
          const place = {
            pos: this._posAtParent,
            hash,
            bucket: this._parent
          };
          this._parent._putAt(place, onlyChild.key, onlyChild.value);
        }
      } else {
        this._parent._delAt(this._posAtParent);
      }
    }
  }
  _at(index) {
    return this._children.get(index);
  }
};
function exists(o) {
  return Boolean(o);
}
function mapNode(node, _) {
  return node.key;
}
function reduceNodes(nodes) {
  return nodes;
}
async function asyncTransformBucket(bucket, asyncMap, asyncReduce) {
  const output = [];
  for (const child of bucket._children.compactArray()) {
    if (child instanceof Bucket) {
      await asyncTransformBucket(child, asyncMap, asyncReduce);
    } else {
      const mappedChildren = await asyncMap(child);
      output.push({
        bitField: bucket._children.bitField(),
        children: mappedChildren
      });
    }
  }
  return asyncReduce(output);
}

// node_modules/.pnpm/uint8arrays@6.1.1/node_modules/uint8arrays/dist/src/concat.node.js
import { Buffer as Buffer6 } from "node:buffer";
function concat(arrays, length6) {
  return asUint8Array2(Buffer6.concat(arrays, length6));
}

// node_modules/.pnpm/hamt-sharding@3.0.8/node_modules/hamt-sharding/dist/src/consumable-buffer.js
var START_MASKS = [
  255,
  254,
  252,
  248,
  240,
  224,
  192,
  128
];
var STOP_MASKS = [
  1,
  3,
  7,
  15,
  31,
  63,
  127,
  255
];
var ConsumableBuffer = class {
  _value;
  _currentBytePos;
  _currentBitPos;
  constructor(value) {
    this._value = value;
    this._currentBytePos = value.length - 1;
    this._currentBitPos = 7;
  }
  availableBits() {
    return this._currentBitPos + 1 + this._currentBytePos * 8;
  }
  totalBits() {
    return this._value.length * 8;
  }
  take(bits) {
    let pendingBits = bits;
    let result = 0;
    while (pendingBits > 0 && this._haveBits()) {
      const byte = this._value[this._currentBytePos];
      const availableBits = this._currentBitPos + 1;
      const taking = Math.min(availableBits, pendingBits);
      const value = byteBitsToInt(byte, availableBits - taking, taking);
      result = (result << taking) + value;
      pendingBits -= taking;
      this._currentBitPos -= taking;
      if (this._currentBitPos < 0) {
        this._currentBitPos = 7;
        this._currentBytePos--;
      }
    }
    return result;
  }
  untake(bits) {
    this._currentBitPos += bits;
    while (this._currentBitPos > 7) {
      this._currentBitPos -= 8;
      this._currentBytePos += 1;
    }
  }
  _haveBits() {
    return this._currentBytePos >= 0;
  }
};
function byteBitsToInt(byte, start, length6) {
  const mask = maskFor(start, length6);
  return (byte & mask) >>> start;
}
function maskFor(start, length6) {
  return START_MASKS[start] & STOP_MASKS[Math.min(length6 + start - 1, 7)];
}

// node_modules/.pnpm/hamt-sharding@3.0.8/node_modules/hamt-sharding/dist/src/consumable-hash.js
function wrapHash(hashFn) {
  function hashing(value) {
    if (value instanceof InfiniteHash) {
      return value;
    } else {
      return new InfiniteHash(value, hashFn);
    }
  }
  return hashing;
}
var InfiniteHash = class {
  _value;
  _hashFn;
  _depth;
  _availableBits;
  _currentBufferIndex;
  _buffers;
  constructor(value, hashFn) {
    if (!(value instanceof Uint8Array)) {
      throw new Error("can only hash Uint8Arrays");
    }
    this._value = value;
    this._hashFn = hashFn;
    this._depth = -1;
    this._availableBits = 0;
    this._currentBufferIndex = 0;
    this._buffers = [];
  }
  async take(bits) {
    let pendingBits = bits;
    while (this._availableBits < pendingBits) {
      await this._produceMoreBits();
    }
    let result = 0;
    while (pendingBits > 0) {
      const hash = this._buffers[this._currentBufferIndex];
      const available = Math.min(hash.availableBits(), pendingBits);
      const took = hash.take(available);
      result = (result << available) + took;
      pendingBits -= available;
      this._availableBits -= available;
      if (hash.availableBits() === 0) {
        this._currentBufferIndex++;
      }
    }
    return result;
  }
  untake(bits) {
    let pendingBits = bits;
    while (pendingBits > 0) {
      const hash = this._buffers[this._currentBufferIndex];
      const availableForUntake = Math.min(hash.totalBits() - hash.availableBits(), pendingBits);
      hash.untake(availableForUntake);
      pendingBits -= availableForUntake;
      this._availableBits += availableForUntake;
      if (this._currentBufferIndex > 0 && hash.totalBits() === hash.availableBits()) {
        this._depth--;
        this._currentBufferIndex--;
      }
    }
  }
  async _produceMoreBits() {
    this._depth++;
    const value = this._depth > 0 ? concat([this._value, Uint8Array.from([this._depth])]) : this._value;
    const hashValue = await this._hashFn(value);
    const buffer = new ConsumableBuffer(hashValue);
    this._buffers.push(buffer);
    this._availableBits += buffer.availableBits();
  }
};

// node_modules/.pnpm/hamt-sharding@3.0.8/node_modules/hamt-sharding/dist/src/index.js
function createHAMT(options) {
  if (options == null || options.hashFn == null) {
    throw new Error("please define an options.hashFn");
  }
  const bucketOptions = {
    bits: options.bits ?? 8,
    hash: wrapHash(options.hashFn)
  };
  return new Bucket(bucketOptions);
}

// node_modules/.pnpm/@multiformats+murmur3@2.2.8/node_modules/@multiformats/murmur3/src/vendor/murmur.js
function add64(a, b) {
  const lo = a.lo + b.lo >>> 0;
  const hi = a.hi + b.hi + (lo < a.lo ? 1 : 0) >>> 0;
  return { lo, hi };
}
function add32(a, b) {
  return a + b >>> 0;
}
function mul64(a, b) {
  const al = a.lo & 65535;
  const ah = a.lo >>> 16;
  const bl = b.lo & 65535;
  const bh = b.lo >>> 16;
  const p0 = al * bl;
  const p1 = al * bh;
  const p2 = ah * bl;
  const p3 = ah * bh;
  const lo1 = (p0 >>> 16) + (p1 & 65535) + (p2 & 65535) >>> 0;
  const lo = (lo1 << 16 | p0 & 65535) >>> 0;
  const hi0 = p3 + (p1 >>> 16) + (p2 >>> 16) + (lo1 >>> 16);
  const hi1 = Math.imul(a.lo, b.hi);
  const hi2 = Math.imul(a.hi, b.lo);
  const hi = hi0 + hi1 + hi2 >>> 0;
  return { lo, hi };
}
function mul32(a, b) {
  return Math.imul(a, b) >>> 0;
}
function rotl64(x, n) {
  if (n === 0) {
    return x;
  }
  if (n === 32) {
    return { lo: x.hi, hi: x.lo };
  }
  if (n < 32) {
    const lo2 = (x.lo << n | x.hi >>> 32 - n) >>> 0;
    const hi2 = (x.hi << n | x.lo >>> 32 - n) >>> 0;
    return { lo: lo2, hi: hi2 };
  }
  n -= 32;
  const lo = (x.hi << n | x.lo >>> 32 - n) >>> 0;
  const hi = (x.lo << n | x.hi >>> 32 - n) >>> 0;
  return { lo, hi };
}
function xor64(a, b) {
  return { lo: (a.lo ^ b.lo) >>> 0, hi: (a.hi ^ b.hi) >>> 0 };
}
function shr64(x, n) {
  if (n === 0) {
    return x;
  }
  if (n < 32) {
    const lo = (x.lo >>> n | x.hi << 32 - n) >>> 0;
    const hi = x.hi >>> n;
    return { lo, hi };
  }
  return { lo: x.hi >>> n - 32, hi: 0 };
}
function u64(lo, hi) {
  return { lo: lo >>> 0, hi: hi >>> 0 };
}
function rotl32(x, r) {
  return (x << r | x >>> 32 - r) >>> 0;
}
function getBlock64(key, i) {
  const offset = i * 8;
  const lo = key[offset] | key[offset + 1] << 8 | key[offset + 2] << 16 | key[offset + 3] << 24;
  const hi = key[offset + 4] | key[offset + 5] << 8 | key[offset + 6] << 16 | key[offset + 7] << 24;
  return { lo: lo >>> 0, hi: hi >>> 0 };
}
function getBlock32(key, i) {
  const offset = i * 4;
  return (key[offset] | key[offset + 1] << 8 | key[offset + 2] << 16 | key[offset + 3] << 24) >>> 0;
}
function fmix64(k) {
  k = xor64(k, shr64(k, 33));
  k = mul64(k, u64(3981806797, 4283543511));
  k = xor64(k, shr64(k, 33));
  k = mul64(k, u64(444984403, 3301882366));
  k = xor64(k, shr64(k, 33));
  return k;
}
function fmix32(k) {
  k ^= k >>> 16;
  k = mul32(k, 2246822507);
  k ^= k >>> 13;
  k = mul32(k, 3266489909);
  k ^= k >>> 16;
  return k;
}
function murmurHash3_x64_128(key, seed = 0) {
  let h1 = u64(seed, 0);
  let h2 = u64(seed, 0);
  const length6 = key.length;
  const blocks = Math.floor(length6 / 16);
  const c1 = u64(289559509, 2277735313);
  const c2 = u64(658871167, 1291169091);
  for (let i = 0; i < blocks; i++) {
    let k12 = getBlock64(key, i * 2);
    let k22 = getBlock64(key, i * 2 + 1);
    k12 = mul64(k12, c1);
    k12 = rotl64(k12, 31);
    k12 = mul64(k12, c2);
    h1 = xor64(h1, k12);
    h1 = rotl64(h1, 27);
    h1 = add64(h1, h2);
    h1 = add64(mul64(h1, u64(5, 0)), u64(1390208809, 0));
    k22 = mul64(k22, c2);
    k22 = rotl64(k22, 33);
    k22 = mul64(k22, c1);
    h2 = xor64(h2, k22);
    h2 = rotl64(h2, 31);
    h2 = add64(h2, h1);
    h2 = add64(mul64(h2, u64(5, 0)), u64(944331445, 0));
  }
  let k1 = u64(0, 0);
  let k2 = u64(0, 0);
  const tail = key.slice(blocks * 16);
  switch (tail.length) {
    case 15:
      k2 = xor64(k2, u64(0, tail[14] << 16));
    // fallthrough
    case 14:
      k2 = xor64(k2, u64(0, tail[13] << 8));
    // fallthrough
    case 13:
      k2 = xor64(k2, u64(0, tail[12]));
    // fallthrough
    case 12:
      k2 = xor64(k2, u64(tail[11] << 24, 0));
    // fallthrough
    case 11:
      k2 = xor64(k2, u64(tail[10] << 16, 0));
    // fallthrough
    case 10:
      k2 = xor64(k2, u64(tail[9] << 8, 0));
    // fallthrough
    case 9:
      k2 = xor64(k2, u64(tail[8], 0));
      k2 = mul64(k2, c2);
      k2 = rotl64(k2, 33);
      k2 = mul64(k2, c1);
      h2 = xor64(h2, k2);
    // fallthrough
    case 8:
      k1 = xor64(k1, u64(0, tail[7] << 24));
    // fallthrough
    case 7:
      k1 = xor64(k1, u64(0, tail[6] << 16));
    // fallthrough
    case 6:
      k1 = xor64(k1, u64(0, tail[5] << 8));
    // fallthrough
    case 5:
      k1 = xor64(k1, u64(0, tail[4]));
    // fallthrough
    case 4:
      k1 = xor64(k1, u64(tail[3] << 24, 0));
    // fallthrough
    case 3:
      k1 = xor64(k1, u64(tail[2] << 16, 0));
    // fallthrough
    case 2:
      k1 = xor64(k1, u64(tail[1] << 8, 0));
    // fallthrough
    case 1:
      k1 = xor64(k1, u64(tail[0], 0));
      k1 = mul64(k1, c1);
      k1 = rotl64(k1, 31);
      k1 = mul64(k1, c2);
      h1 = xor64(h1, k1);
  }
  const len642 = u64(length6, 0);
  h1 = xor64(h1, len642);
  h2 = xor64(h2, len642);
  h1 = add64(h1, h2);
  h2 = add64(h2, h1);
  h1 = fmix64(h1);
  h2 = fmix64(h2);
  h1 = add64(h1, h2);
  h2 = add64(h2, h1);
  return new Uint8Array([
    h1.hi >>> 24 & 255,
    h1.hi >>> 16 & 255,
    h1.hi >>> 8 & 255,
    h1.hi & 255,
    h1.lo >>> 24 & 255,
    h1.lo >>> 16 & 255,
    h1.lo >>> 8 & 255,
    h1.lo & 255,
    h2.hi >>> 24 & 255,
    h2.hi >>> 16 & 255,
    h2.hi >>> 8 & 255,
    h2.hi & 255,
    h2.lo >>> 24 & 255,
    h2.lo >>> 16 & 255,
    h2.lo >>> 8 & 255,
    h2.lo & 255
  ]);
}
function murmurHash3_x86_32(key, seed = 0) {
  let h1 = seed >>> 0;
  const length6 = key.length;
  const blocks = Math.floor(length6 / 4);
  const c1 = 3432918353;
  const c2 = 461845907;
  for (let i = 0; i < blocks; i++) {
    let k12 = getBlock32(key, i);
    k12 = mul32(k12, c1);
    k12 = rotl32(k12, 15);
    k12 = mul32(k12, c2);
    h1 ^= k12;
    h1 = rotl32(h1, 13);
    h1 = add32(mul32(h1, 5), 3864292196);
  }
  const tail = key.slice(blocks * 4);
  let k1 = 0;
  switch (tail.length) {
    case 3:
      k1 ^= tail[2] << 16;
    // fallthrough
    case 2:
      k1 ^= tail[1] << 8;
    // fallthrough
    case 1:
      k1 ^= tail[0];
      k1 = mul32(k1, c1);
      k1 = rotl32(k1, 15);
      k1 = mul32(k1, c2);
      h1 ^= k1;
  }
  h1 ^= length6;
  h1 = fmix32(h1);
  return h1;
}

// node_modules/.pnpm/@multiformats+murmur3@2.2.8/node_modules/@multiformats/murmur3/src/index.js
function fromNumberTo32BitBuf(number) {
  const bytes = new Array(4);
  for (let i = 0; i < 4; i++) {
    bytes[i] = number & 255;
    number = number >> 8;
  }
  return new Uint8Array(bytes);
}
var murmur332 = from6({
  name: "murmur3-32",
  code: 35,
  encode: (input) => fromNumberTo32BitBuf(murmurHash3_x86_32(input))
});
var murmur3128 = from6({
  name: "murmur3-128",
  code: 34,
  encode: (input) => murmurHash3_x64_128(input)
});
var murmur364 = from6({
  name: "murmur3-x64-64",
  code: 34,
  encode: (input) => murmurHash3_x64_128(input).subarray(0, 8)
});

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dir-sharded.js
async function hamtHashFn(buf) {
  return (await murmur3128.encode(buf)).slice(0, 8).reverse();
}
var HAMT_HASH_CODE = BigInt(34);
var DirSharded = class extends Dir {
  constructor(props, options) {
    super(props, options);
    this._bucket = createHAMT({
      hashFn: hamtHashFn,
      bits: 8
    });
  }
  async put(name6, value) {
    this.cid = void 0;
    this.size = void 0;
    this.nodeSize = void 0;
    await this._bucket.put(name6, value);
  }
  async get(name6) {
    return await this._bucket.get(name6);
  }
  childCount() {
    return this._bucket.leafCount();
  }
  directChildrenCount() {
    return this._bucket.childrenCount();
  }
  onlyChild() {
    return this._bucket.onlyChild();
  }
  async *eachChildSeries() {
    for await (const { key, value } of this._bucket.eachLeafSeries()) {
      yield {
        key,
        child: value
      };
    }
  }
  estimateNodeSize() {
    if (this.nodeSize !== void 0) {
      return this.nodeSize;
    }
    this.nodeSize = calculateSize(this._bucket, this, this.options);
    return this.nodeSize;
  }
  async *flush(blockstore) {
    for await (const entry of flush(this._bucket, blockstore, this, this.options)) {
      yield {
        ...entry,
        path: this.path
      };
    }
  }
};
var dir_sharded_default = DirSharded;
async function* flush(bucket, blockstore, shardRoot, options) {
  const children = bucket._children;
  const links = [];
  let childrenSize = 0n;
  for (let i = 0; i < children.length; i++) {
    const child = children.get(i);
    if (child == null) {
      continue;
    }
    const labelPrefix = i.toString(16).toUpperCase().padStart(2, "0");
    if (child instanceof Bucket) {
      let shard;
      for await (const subShard of flush(child, blockstore, null, options)) {
        shard = subShard;
      }
      if (shard == null) {
        throw new Error("Could not flush sharded directory, no subshard found");
      }
      links.push({
        Name: labelPrefix,
        Tsize: Number(shard.size),
        Hash: shard.cid
      });
      childrenSize += shard.size;
    } else if (isDir(child.value)) {
      const dir2 = child.value;
      let flushedDir;
      for await (const entry of dir2.flush(blockstore)) {
        flushedDir = entry;
        yield flushedDir;
      }
      if (flushedDir == null) {
        throw new Error("Did not flush dir");
      }
      const label = labelPrefix + child.key;
      links.push({
        Name: label,
        Tsize: Number(flushedDir.size),
        Hash: flushedDir.cid
      });
      childrenSize += flushedDir.size;
    } else {
      const value = child.value;
      if (value.cid == null) {
        continue;
      }
      const label = labelPrefix + child.key;
      const size2 = value.size;
      links.push({
        Name: label,
        Tsize: Number(size2),
        Hash: value.cid
      });
      childrenSize += BigInt(size2 ?? 0);
    }
  }
  const data = Uint8Array.from(children.bitField().reverse());
  const dir = new UnixFS({
    type: "hamt-sharded-directory",
    data,
    fanout: BigInt(bucket.tableSize()),
    hashType: HAMT_HASH_CODE,
    mtime: shardRoot?.mtime,
    mode: shardRoot?.mode
  });
  const node = {
    Data: dir.marshal(),
    Links: links
  };
  const buffer = encode9(prepare(node));
  const cid = await persist(buffer, blockstore, options);
  const size = BigInt(buffer.byteLength) + childrenSize;
  yield {
    cid,
    unixfs: dir,
    size
  };
}
function isDir(obj) {
  return typeof obj.flush === "function";
}
function calculateSize(bucket, shardRoot, options) {
  const children = bucket._children;
  const links = [];
  for (let i = 0; i < children.length; i++) {
    const child = children.get(i);
    if (child == null) {
      continue;
    }
    const labelPrefix = i.toString(16).toUpperCase().padStart(2, "0");
    if (child instanceof Bucket) {
      const size = calculateSize(child, null, options);
      links.push({
        Name: labelPrefix,
        Tsize: Number(size),
        Hash: options.cidVersion === 0 ? CID_V0 : CID_V1
      });
    } else if (typeof child.value.flush === "function") {
      const dir2 = child.value;
      const size = dir2.nodeSize();
      links.push({
        Name: labelPrefix + child.key,
        Tsize: Number(size),
        Hash: options.cidVersion === 0 ? CID_V0 : CID_V1
      });
    } else {
      const value = child.value;
      if (value.cid == null) {
        continue;
      }
      const label = labelPrefix + child.key;
      const size = value.size;
      links.push({
        Name: label,
        Tsize: Number(size),
        Hash: value.cid
      });
    }
  }
  const data = Uint8Array.from(children.bitField().reverse());
  const dir = new UnixFS({
    type: "hamt-sharded-directory",
    data,
    fanout: BigInt(bucket.tableSize()),
    hashType: HAMT_HASH_CODE,
    mtime: shardRoot?.mtime,
    mode: shardRoot?.mode
  });
  const buffer = encode9(prepare({
    Data: dir.marshal(),
    Links: links
  }));
  return buffer.length;
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/flat-to-shard.js
async function flatToShard(child, dir, threshold, options) {
  let newDir = dir;
  if (dir instanceof DirFlat && dir.estimateNodeSize() > threshold) {
    newDir = await convertToShard(dir, options);
  }
  const parent = newDir.parent;
  if (parent != null) {
    if (newDir !== dir) {
      if (child != null) {
        child.parent = newDir;
      }
      if (newDir.parentKey == null) {
        throw new Error("No parent key found");
      }
      await parent.put(newDir.parentKey, newDir);
    }
    return await flatToShard(newDir, parent, threshold, options);
  }
  return newDir;
}
async function convertToShard(oldDir, options) {
  const newDir = new dir_sharded_default({
    root: oldDir.root,
    dir: true,
    parent: oldDir.parent,
    parentKey: oldDir.parentKey,
    path: oldDir.path,
    dirty: oldDir.dirty,
    flat: false,
    mtime: oldDir.mtime,
    mode: oldDir.mode
  }, options);
  for await (const { key, child } of oldDir.eachChildSeries()) {
    await newDir.put(key, child);
  }
  return newDir;
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/utils/to-path-components.js
var toPathComponents = (path = "") => {
  return (path.trim().match(/([^\\/]|\\\/)+/g) ?? []).filter(Boolean);
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/tree-builder.js
async function addToTree(elem, tree, options) {
  const pathElems = toPathComponents(elem.path ?? "");
  const lastIndex = pathElems.length - 1;
  let parent = tree;
  let currentPath = "";
  for (let i = 0; i < pathElems.length; i++) {
    const pathElem = pathElems[i];
    currentPath += `${currentPath !== "" ? "/" : ""}${pathElem}`;
    const last = i === lastIndex;
    parent.dirty = true;
    parent.cid = void 0;
    parent.size = void 0;
    if (last) {
      await parent.put(pathElem, elem);
      tree = await flatToShard(null, parent, options.shardSplitThresholdBytes, options);
    } else {
      let dir = await parent.get(pathElem);
      if (dir == null || !(dir instanceof Dir)) {
        dir = new DirFlat({
          root: false,
          dir: true,
          parent,
          parentKey: pathElem,
          path: currentPath,
          dirty: true,
          flat: true,
          mtime: dir?.unixfs?.mtime,
          mode: dir?.unixfs?.mode
        }, options);
      }
      await parent.put(pathElem, dir);
      parent = dir;
    }
  }
  return tree;
}
async function* flushAndYield(tree, blockstore) {
  if (!(tree instanceof Dir)) {
    if (tree.unixfs?.isDirectory() === true) {
      yield tree;
    }
    return;
  }
  yield* tree.flush(blockstore);
}
function defaultTreeBuilder(options) {
  return async function* treeBuilder(source, block) {
    let tree = new DirFlat({
      root: true,
      dir: true,
      path: "",
      dirty: true,
      flat: true
    }, options);
    let rootDir;
    let singleRoot = false;
    for await (const entry of source) {
      if (entry == null) {
        continue;
      }
      const dir = `${entry.originalPath ?? ""}`.split("/")[0];
      if (dir != null && dir !== "") {
        if (rootDir == null) {
          rootDir = dir;
          singleRoot = true;
        } else if (rootDir !== dir) {
          singleRoot = false;
        }
      }
      tree = await addToTree(entry, tree, options);
      if (entry.unixfs == null || !entry.unixfs.isDirectory()) {
        yield entry;
      }
    }
    if (options.wrapWithDirectory || singleRoot && tree.childCount() > 1) {
      yield* flushAndYield(tree, block);
    } else {
      for await (const unwrapped of tree.eachChildSeries()) {
        if (unwrapped == null) {
          continue;
        }
        yield* flushAndYield(unwrapped.child, block);
      }
    }
  };
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/validate-chunks.js
var import_err_code2 = __toESM(require_err_code(), 1);

// node_modules/.pnpm/uint8arrays@4.0.10/node_modules/uint8arrays/dist/src/util/as-uint8array.js
function asUint8Array3(buf) {
  if (globalThis.Buffer != null) {
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  return buf;
}

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base10.js
var base10_exports3 = {};
__export(base10_exports3, {
  base10: () => base103
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/vendor/base-x.js
function base5(ALPHABET, name6) {
  if (ALPHABET.length >= 255) {
    throw new TypeError("Alphabet too long");
  }
  var BASE_MAP = new Uint8Array(256);
  for (var j = 0; j < BASE_MAP.length; j++) {
    BASE_MAP[j] = 255;
  }
  for (var i = 0; i < ALPHABET.length; i++) {
    var x = ALPHABET.charAt(i);
    var xc = x.charCodeAt(0);
    if (BASE_MAP[xc] !== 255) {
      throw new TypeError(x + " is ambiguous");
    }
    BASE_MAP[xc] = i;
  }
  var BASE = ALPHABET.length;
  var LEADER = ALPHABET.charAt(0);
  var FACTOR = Math.log(BASE) / Math.log(256);
  var iFACTOR = Math.log(256) / Math.log(BASE);
  function encode17(source) {
    if (source instanceof Uint8Array) ;
    else if (ArrayBuffer.isView(source)) {
      source = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    } else if (Array.isArray(source)) {
      source = Uint8Array.from(source);
    }
    if (!(source instanceof Uint8Array)) {
      throw new TypeError("Expected Uint8Array");
    }
    if (source.length === 0) {
      return "";
    }
    var zeroes = 0;
    var length6 = 0;
    var pbegin = 0;
    var pend = source.length;
    while (pbegin !== pend && source[pbegin] === 0) {
      pbegin++;
      zeroes++;
    }
    var size = (pend - pbegin) * iFACTOR + 1 >>> 0;
    var b58 = new Uint8Array(size);
    while (pbegin !== pend) {
      var carry = source[pbegin];
      var i2 = 0;
      for (var it1 = size - 1; (carry !== 0 || i2 < length6) && it1 !== -1; it1--, i2++) {
        carry += 256 * b58[it1] >>> 0;
        b58[it1] = carry % BASE >>> 0;
        carry = carry / BASE >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      pbegin++;
    }
    var it2 = size - length6;
    while (it2 !== size && b58[it2] === 0) {
      it2++;
    }
    var str = LEADER.repeat(zeroes);
    for (; it2 < size; ++it2) {
      str += ALPHABET.charAt(b58[it2]);
    }
    return str;
  }
  function decodeUnsafe(source) {
    if (typeof source !== "string") {
      throw new TypeError("Expected String");
    }
    if (source.length === 0) {
      return new Uint8Array();
    }
    var psz = 0;
    if (source[psz] === " ") {
      return;
    }
    var zeroes = 0;
    var length6 = 0;
    while (source[psz] === LEADER) {
      zeroes++;
      psz++;
    }
    var size = (source.length - psz) * FACTOR + 1 >>> 0;
    var b256 = new Uint8Array(size);
    while (source[psz]) {
      var carry = BASE_MAP[source.charCodeAt(psz)];
      if (carry === 255) {
        return;
      }
      var i2 = 0;
      for (var it3 = size - 1; (carry !== 0 || i2 < length6) && it3 !== -1; it3--, i2++) {
        carry += BASE * b256[it3] >>> 0;
        b256[it3] = carry % 256 >>> 0;
        carry = carry / 256 >>> 0;
      }
      if (carry !== 0) {
        throw new Error("Non-zero carry");
      }
      length6 = i2;
      psz++;
    }
    if (source[psz] === " ") {
      return;
    }
    var it4 = size - length6;
    while (it4 !== size && b256[it4] === 0) {
      it4++;
    }
    var vch = new Uint8Array(zeroes + (size - it4));
    var j2 = zeroes;
    while (it4 !== size) {
      vch[j2++] = b256[it4++];
    }
    return vch;
  }
  function decode22(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode22
  };
}
var src4 = base5;
var _brrp__multiformats_scope_baseX4 = src4;
var base_x_default4 = _brrp__multiformats_scope_baseX4;

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bytes.js
var empty4 = new Uint8Array(0);
var equals7 = (aa, bb) => {
  if (aa === bb) return true;
  if (aa.byteLength !== bb.byteLength) {
    return false;
  }
  for (let ii = 0; ii < aa.byteLength; ii++) {
    if (aa[ii] !== bb[ii]) {
      return false;
    }
  }
  return true;
};
var coerce4 = (o) => {
  if (o instanceof Uint8Array && o.constructor.name === "Uint8Array") return o;
  if (o instanceof ArrayBuffer) return new Uint8Array(o);
  if (ArrayBuffer.isView(o)) {
    return new Uint8Array(o.buffer, o.byteOffset, o.byteLength);
  }
  throw new Error("Unknown type, must be binary type");
};
var fromString5 = (str) => new TextEncoder().encode(str);
var toString3 = (b) => new TextDecoder().decode(b);

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base.js
var Encoder4 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(bytes:Uint8Array) => string} baseEncode
   */
  constructor(name6, prefix, baseEncode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
  }
  /**
   * @param {Uint8Array} bytes
   * @returns {API.Multibase<Prefix>}
   */
  encode(bytes) {
    if (bytes instanceof Uint8Array) {
      return `${this.prefix}${this.baseEncode(bytes)}`;
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};
var Decoder4 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(text:string) => Uint8Array} baseDecode
   */
  constructor(name6, prefix, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    if (prefix.codePointAt(0) === void 0) {
      throw new Error("Invalid prefix character");
    }
    this.prefixCodePoint = /** @type {number} */
    prefix.codePointAt(0);
    this.baseDecode = baseDecode;
  }
  /**
   * @param {string} text
   */
  decode(text) {
    if (typeof text === "string") {
      if (text.codePointAt(0) !== this.prefixCodePoint) {
        throw Error(`Unable to decode multibase string ${JSON.stringify(text)}, ${this.name} decoder only supports inputs prefixed with ${this.prefix}`);
      }
      return this.baseDecode(text.slice(this.prefix.length));
    } else {
      throw Error("Can only multibase decode strings");
    }
  }
  /**
   * @template {string} OtherPrefix
   * @param {API.UnibaseDecoder<OtherPrefix>|ComposedDecoder<OtherPrefix>} decoder
   * @returns {ComposedDecoder<Prefix|OtherPrefix>}
   */
  or(decoder) {
    return or4(this, decoder);
  }
};
var ComposedDecoder4 = class {
  /**
   * @param {Decoders<Prefix>} decoders
   */
  constructor(decoders) {
    this.decoders = decoders;
  }
  /**
   * @template {string} OtherPrefix
   * @param {API.UnibaseDecoder<OtherPrefix>|ComposedDecoder<OtherPrefix>} decoder
   * @returns {ComposedDecoder<Prefix|OtherPrefix>}
   */
  or(decoder) {
    return or4(this, decoder);
  }
  /**
   * @param {string} input
   * @returns {Uint8Array}
   */
  decode(input) {
    const prefix = (
      /** @type {Prefix} */
      input[0]
    );
    const decoder = this.decoders[prefix];
    if (decoder) {
      return decoder.decode(input);
    } else {
      throw RangeError(`Unable to decode multibase string ${JSON.stringify(input)}, only inputs prefixed with ${Object.keys(this.decoders)} are supported`);
    }
  }
};
var or4 = (left, right) => new ComposedDecoder4(
  /** @type {Decoders<L|R>} */
  {
    ...left.decoders || { [
      /** @type API.UnibaseDecoder<L> */
      left.prefix
    ]: left },
    ...right.decoders || { [
      /** @type API.UnibaseDecoder<R> */
      right.prefix
    ]: right }
  }
);
var Codec4 = class {
  /**
   * @param {Base} name
   * @param {Prefix} prefix
   * @param {(bytes:Uint8Array) => string} baseEncode
   * @param {(text:string) => Uint8Array} baseDecode
   */
  constructor(name6, prefix, baseEncode, baseDecode) {
    this.name = name6;
    this.prefix = prefix;
    this.baseEncode = baseEncode;
    this.baseDecode = baseDecode;
    this.encoder = new Encoder4(name6, prefix, baseEncode);
    this.decoder = new Decoder4(name6, prefix, baseDecode);
  }
  /**
   * @param {Uint8Array} input
   */
  encode(input) {
    return this.encoder.encode(input);
  }
  /**
   * @param {string} input
   */
  decode(input) {
    return this.decoder.decode(input);
  }
};
var from7 = ({ name: name6, prefix, encode: encode17, decode: decode22 }) => new Codec4(name6, prefix, encode17, decode22);
var baseX4 = ({ prefix, name: name6, alphabet: alphabet4 }) => {
  const { encode: encode17, decode: decode22 } = base_x_default4(alphabet4, name6);
  return from7({
    prefix,
    name: name6,
    encode: encode17,
    /**
     * @param {string} text
     */
    decode: (text) => coerce4(decode22(text))
  });
};
var decode17 = (string4, alphabet4, bitsPerChar, name6) => {
  const codes = {};
  for (let i = 0; i < alphabet4.length; ++i) {
    codes[alphabet4[i]] = i;
  }
  let end = string4.length;
  while (string4[end - 1] === "=") {
    --end;
  }
  const out = new Uint8Array(end * bitsPerChar / 8 | 0);
  let bits = 0;
  let buffer = 0;
  let written = 0;
  for (let i = 0; i < end; ++i) {
    const value = codes[string4[i]];
    if (value === void 0) {
      throw new SyntaxError(`Non-${name6} character`);
    }
    buffer = buffer << bitsPerChar | value;
    bits += bitsPerChar;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = 255 & buffer >> bits;
    }
  }
  if (bits >= bitsPerChar || 255 & buffer << 8 - bits) {
    throw new SyntaxError("Unexpected end of data");
  }
  return out;
};
var encode13 = (data, alphabet4, bitsPerChar) => {
  const pad = alphabet4[alphabet4.length - 1] === "=";
  const mask = (1 << bitsPerChar) - 1;
  let out = "";
  let bits = 0;
  let buffer = 0;
  for (let i = 0; i < data.length; ++i) {
    buffer = buffer << 8 | data[i];
    bits += 8;
    while (bits > bitsPerChar) {
      bits -= bitsPerChar;
      out += alphabet4[mask & buffer >> bits];
    }
  }
  if (bits) {
    out += alphabet4[mask & buffer << bitsPerChar - bits];
  }
  if (pad) {
    while (out.length * bitsPerChar & 7) {
      out += "=";
    }
  }
  return out;
};
var rfc46484 = ({ name: name6, prefix, bitsPerChar, alphabet: alphabet4 }) => {
  return from7({
    prefix,
    name: name6,
    encode(input) {
      return encode13(input, alphabet4, bitsPerChar);
    },
    decode(input) {
      return decode17(input, alphabet4, bitsPerChar, name6);
    }
  });
};

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base10.js
var base103 = baseX4({
  prefix: "9",
  name: "base10",
  alphabet: "0123456789"
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base16.js
var base16_exports3 = {};
__export(base16_exports3, {
  base16: () => base163,
  base16upper: () => base16upper3
});
var base163 = rfc46484({
  prefix: "f",
  name: "base16",
  alphabet: "0123456789abcdef",
  bitsPerChar: 4
});
var base16upper3 = rfc46484({
  prefix: "F",
  name: "base16upper",
  alphabet: "0123456789ABCDEF",
  bitsPerChar: 4
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base2.js
var base2_exports3 = {};
__export(base2_exports3, {
  base2: () => base23
});
var base23 = rfc46484({
  prefix: "0",
  name: "base2",
  alphabet: "01",
  bitsPerChar: 1
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base256emoji.js
var base256emoji_exports3 = {};
__export(base256emoji_exports3, {
  base256emoji: () => base256emoji3
});
var alphabet3 = Array.from("\u{1F680}\u{1FA90}\u2604\u{1F6F0}\u{1F30C}\u{1F311}\u{1F312}\u{1F313}\u{1F314}\u{1F315}\u{1F316}\u{1F317}\u{1F318}\u{1F30D}\u{1F30F}\u{1F30E}\u{1F409}\u2600\u{1F4BB}\u{1F5A5}\u{1F4BE}\u{1F4BF}\u{1F602}\u2764\u{1F60D}\u{1F923}\u{1F60A}\u{1F64F}\u{1F495}\u{1F62D}\u{1F618}\u{1F44D}\u{1F605}\u{1F44F}\u{1F601}\u{1F525}\u{1F970}\u{1F494}\u{1F496}\u{1F499}\u{1F622}\u{1F914}\u{1F606}\u{1F644}\u{1F4AA}\u{1F609}\u263A\u{1F44C}\u{1F917}\u{1F49C}\u{1F614}\u{1F60E}\u{1F607}\u{1F339}\u{1F926}\u{1F389}\u{1F49E}\u270C\u2728\u{1F937}\u{1F631}\u{1F60C}\u{1F338}\u{1F64C}\u{1F60B}\u{1F497}\u{1F49A}\u{1F60F}\u{1F49B}\u{1F642}\u{1F493}\u{1F929}\u{1F604}\u{1F600}\u{1F5A4}\u{1F603}\u{1F4AF}\u{1F648}\u{1F447}\u{1F3B6}\u{1F612}\u{1F92D}\u2763\u{1F61C}\u{1F48B}\u{1F440}\u{1F62A}\u{1F611}\u{1F4A5}\u{1F64B}\u{1F61E}\u{1F629}\u{1F621}\u{1F92A}\u{1F44A}\u{1F973}\u{1F625}\u{1F924}\u{1F449}\u{1F483}\u{1F633}\u270B\u{1F61A}\u{1F61D}\u{1F634}\u{1F31F}\u{1F62C}\u{1F643}\u{1F340}\u{1F337}\u{1F63B}\u{1F613}\u2B50\u2705\u{1F97A}\u{1F308}\u{1F608}\u{1F918}\u{1F4A6}\u2714\u{1F623}\u{1F3C3}\u{1F490}\u2639\u{1F38A}\u{1F498}\u{1F620}\u261D\u{1F615}\u{1F33A}\u{1F382}\u{1F33B}\u{1F610}\u{1F595}\u{1F49D}\u{1F64A}\u{1F639}\u{1F5E3}\u{1F4AB}\u{1F480}\u{1F451}\u{1F3B5}\u{1F91E}\u{1F61B}\u{1F534}\u{1F624}\u{1F33C}\u{1F62B}\u26BD\u{1F919}\u2615\u{1F3C6}\u{1F92B}\u{1F448}\u{1F62E}\u{1F646}\u{1F37B}\u{1F343}\u{1F436}\u{1F481}\u{1F632}\u{1F33F}\u{1F9E1}\u{1F381}\u26A1\u{1F31E}\u{1F388}\u274C\u270A\u{1F44B}\u{1F630}\u{1F928}\u{1F636}\u{1F91D}\u{1F6B6}\u{1F4B0}\u{1F353}\u{1F4A2}\u{1F91F}\u{1F641}\u{1F6A8}\u{1F4A8}\u{1F92C}\u2708\u{1F380}\u{1F37A}\u{1F913}\u{1F619}\u{1F49F}\u{1F331}\u{1F616}\u{1F476}\u{1F974}\u25B6\u27A1\u2753\u{1F48E}\u{1F4B8}\u2B07\u{1F628}\u{1F31A}\u{1F98B}\u{1F637}\u{1F57A}\u26A0\u{1F645}\u{1F61F}\u{1F635}\u{1F44E}\u{1F932}\u{1F920}\u{1F927}\u{1F4CC}\u{1F535}\u{1F485}\u{1F9D0}\u{1F43E}\u{1F352}\u{1F617}\u{1F911}\u{1F30A}\u{1F92F}\u{1F437}\u260E\u{1F4A7}\u{1F62F}\u{1F486}\u{1F446}\u{1F3A4}\u{1F647}\u{1F351}\u2744\u{1F334}\u{1F4A3}\u{1F438}\u{1F48C}\u{1F4CD}\u{1F940}\u{1F922}\u{1F445}\u{1F4A1}\u{1F4A9}\u{1F450}\u{1F4F8}\u{1F47B}\u{1F910}\u{1F92E}\u{1F3BC}\u{1F975}\u{1F6A9}\u{1F34E}\u{1F34A}\u{1F47C}\u{1F48D}\u{1F4E3}\u{1F942}");
var alphabetBytesToChars3 = (
  /** @type {string[]} */
  alphabet3.reduce(
    (p, c, i) => {
      p[i] = c;
      return p;
    },
    /** @type {string[]} */
    []
  )
);
var alphabetCharsToBytes3 = (
  /** @type {number[]} */
  alphabet3.reduce(
    (p, c, i) => {
      p[
        /** @type {number} */
        c.codePointAt(0)
      ] = i;
      return p;
    },
    /** @type {number[]} */
    []
  )
);
function encode14(data) {
  return data.reduce((p, c) => {
    p += alphabetBytesToChars3[c];
    return p;
  }, "");
}
function decode18(str) {
  const byts = [];
  for (const char of str) {
    const byt = alphabetCharsToBytes3[
      /** @type {number} */
      char.codePointAt(0)
    ];
    if (byt === void 0) {
      throw new Error(`Non-base256emoji character: ${char}`);
    }
    byts.push(byt);
  }
  return new Uint8Array(byts);
}
var base256emoji3 = from7({
  prefix: "\u{1F680}",
  name: "base256emoji",
  encode: encode14,
  decode: decode18
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base32.js
var base32_exports3 = {};
__export(base32_exports3, {
  base32: () => base324,
  base32hex: () => base32hex4,
  base32hexpad: () => base32hexpad4,
  base32hexpadupper: () => base32hexpadupper4,
  base32hexupper: () => base32hexupper4,
  base32pad: () => base32pad4,
  base32padupper: () => base32padupper4,
  base32upper: () => base32upper4,
  base32z: () => base32z4
});
var base324 = rfc46484({
  prefix: "b",
  name: "base32",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567",
  bitsPerChar: 5
});
var base32upper4 = rfc46484({
  prefix: "B",
  name: "base32upper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  bitsPerChar: 5
});
var base32pad4 = rfc46484({
  prefix: "c",
  name: "base32pad",
  alphabet: "abcdefghijklmnopqrstuvwxyz234567=",
  bitsPerChar: 5
});
var base32padupper4 = rfc46484({
  prefix: "C",
  name: "base32padupper",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567=",
  bitsPerChar: 5
});
var base32hex4 = rfc46484({
  prefix: "v",
  name: "base32hex",
  alphabet: "0123456789abcdefghijklmnopqrstuv",
  bitsPerChar: 5
});
var base32hexupper4 = rfc46484({
  prefix: "V",
  name: "base32hexupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  bitsPerChar: 5
});
var base32hexpad4 = rfc46484({
  prefix: "t",
  name: "base32hexpad",
  alphabet: "0123456789abcdefghijklmnopqrstuv=",
  bitsPerChar: 5
});
var base32hexpadupper4 = rfc46484({
  prefix: "T",
  name: "base32hexpadupper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUV=",
  bitsPerChar: 5
});
var base32z4 = rfc46484({
  prefix: "h",
  name: "base32z",
  alphabet: "ybndrfg8ejkmcpqxot1uwisza345h769",
  bitsPerChar: 5
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base36.js
var base36_exports3 = {};
__export(base36_exports3, {
  base36: () => base363,
  base36upper: () => base36upper3
});
var base363 = baseX4({
  prefix: "k",
  name: "base36",
  alphabet: "0123456789abcdefghijklmnopqrstuvwxyz"
});
var base36upper3 = baseX4({
  prefix: "K",
  name: "base36upper",
  alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base58.js
var base58_exports3 = {};
__export(base58_exports3, {
  base58btc: () => base58btc4,
  base58flickr: () => base58flickr4
});
var base58btc4 = baseX4({
  name: "base58btc",
  prefix: "z",
  alphabet: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
});
var base58flickr4 = baseX4({
  name: "base58flickr",
  prefix: "Z",
  alphabet: "123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base64.js
var base64_exports3 = {};
__export(base64_exports3, {
  base64: () => base643,
  base64pad: () => base64pad3,
  base64url: () => base64url3,
  base64urlpad: () => base64urlpad3
});
var base643 = rfc46484({
  prefix: "m",
  name: "base64",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
  bitsPerChar: 6
});
var base64pad3 = rfc46484({
  prefix: "M",
  name: "base64pad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=",
  bitsPerChar: 6
});
var base64url3 = rfc46484({
  prefix: "u",
  name: "base64url",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
  bitsPerChar: 6
});
var base64urlpad3 = rfc46484({
  prefix: "U",
  name: "base64urlpad",
  alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=",
  bitsPerChar: 6
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/base8.js
var base8_exports3 = {};
__export(base8_exports3, {
  base8: () => base83
});
var base83 = rfc46484({
  prefix: "7",
  name: "base8",
  alphabet: "01234567",
  bitsPerChar: 3
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/bases/identity.js
var identity_exports5 = {};
__export(identity_exports5, {
  identity: () => identity5
});
var identity5 = from7({
  prefix: "\0",
  name: "identity",
  encode: (buf) => toString3(buf),
  decode: (str) => fromString5(str)
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/codecs/json.js
var textEncoder5 = new TextEncoder();
var textDecoder4 = new TextDecoder();

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/identity.js
var identity_exports6 = {};
__export(identity_exports6, {
  identity: () => identity6
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/vendor/varint.js
var encode_14 = encode15;
var MSB5 = 128;
var REST5 = 127;
var MSBALL4 = ~REST5;
var INT4 = Math.pow(2, 31);
function encode15(num, out, offset) {
  out = out || [];
  offset = offset || 0;
  var oldOffset = offset;
  while (num >= INT4) {
    out[offset++] = num & 255 | MSB5;
    num /= 128;
  }
  while (num & MSBALL4) {
    out[offset++] = num & 255 | MSB5;
    num >>>= 7;
  }
  out[offset] = num | 0;
  encode15.bytes = offset - oldOffset + 1;
  return out;
}
var decode19 = read5;
var MSB$14 = 128;
var REST$14 = 127;
function read5(buf, offset) {
  var res = 0, offset = offset || 0, shift = 0, counter = offset, b, l = buf.length;
  do {
    if (counter >= l) {
      read5.bytes = 0;
      throw new RangeError("Could not decode varint");
    }
    b = buf[counter++];
    res += shift < 28 ? (b & REST$14) << shift : (b & REST$14) * Math.pow(2, shift);
    shift += 7;
  } while (b >= MSB$14);
  read5.bytes = counter - offset;
  return res;
}
var N15 = Math.pow(2, 7);
var N25 = Math.pow(2, 14);
var N35 = Math.pow(2, 21);
var N45 = Math.pow(2, 28);
var N55 = Math.pow(2, 35);
var N65 = Math.pow(2, 42);
var N75 = Math.pow(2, 49);
var N84 = Math.pow(2, 56);
var N94 = Math.pow(2, 63);
var length5 = function(value) {
  return value < N15 ? 1 : value < N25 ? 2 : value < N35 ? 3 : value < N45 ? 4 : value < N55 ? 5 : value < N65 ? 6 : value < N75 ? 7 : value < N84 ? 8 : value < N94 ? 9 : 10;
};
var varint4 = {
  encode: encode_14,
  decode: decode19,
  encodingLength: length5
};
var _brrp_varint4 = varint4;
var varint_default4 = _brrp_varint4;

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/varint.js
var decode20 = (data, offset = 0) => {
  const code6 = varint_default4.decode(data, offset);
  return [code6, varint_default4.decode.bytes];
};
var encodeTo4 = (int, target, offset = 0) => {
  varint_default4.encode(int, target, offset);
  return target;
};
var encodingLength5 = (int) => {
  return varint_default4.encodingLength(int);
};

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/digest.js
var create4 = (code6, digest4) => {
  const size = digest4.byteLength;
  const sizeOffset = encodingLength5(code6);
  const digestOffset = sizeOffset + encodingLength5(size);
  const bytes = new Uint8Array(digestOffset + size);
  encodeTo4(code6, bytes, 0);
  encodeTo4(size, bytes, sizeOffset);
  bytes.set(digest4, digestOffset);
  return new Digest4(code6, size, digest4, bytes);
};
var decode21 = (multihash) => {
  const bytes = coerce4(multihash);
  const [code6, sizeOffset] = decode20(bytes);
  const [size, digestOffset] = decode20(bytes.subarray(sizeOffset));
  const digest4 = bytes.subarray(sizeOffset + digestOffset);
  if (digest4.byteLength !== size) {
    throw new Error("Incorrect length");
  }
  return new Digest4(code6, size, digest4, bytes);
};
var equals8 = (a, b) => {
  if (a === b) {
    return true;
  } else {
    const data = (
      /** @type {{code?:unknown, size?:unknown, bytes?:unknown}} */
      b
    );
    return a.code === data.code && a.size === data.size && data.bytes instanceof Uint8Array && equals7(a.bytes, data.bytes);
  }
};
var Digest4 = class {
  /**
   * Creates a multihash digest.
   *
   * @param {Code} code
   * @param {Size} size
   * @param {Uint8Array} digest
   * @param {Uint8Array} bytes
   */
  constructor(code6, size, digest4, bytes) {
    this.code = code6;
    this.size = size;
    this.digest = digest4;
    this.bytes = bytes;
  }
};

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/identity.js
var code5 = 0;
var name5 = "identity";
var encode16 = coerce4;
var digest3 = (input) => create4(code5, encode16(input));
var identity6 = { code: code5, name: name5, encode: encode16, digest: digest3 };

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/sha2.js
var sha2_exports3 = {};
__export(sha2_exports3, {
  sha256: () => sha2564,
  sha512: () => sha5124
});
import crypto4 from "crypto";

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/hasher.js
var from8 = ({ name: name6, code: code6, encode: encode17 }) => new Hasher4(name6, code6, encode17);
var Hasher4 = class {
  /**
   *
   * @param {Name} name
   * @param {Code} code
   * @param {(input: Uint8Array) => Await<Uint8Array>} encode
   */
  constructor(name6, code6, encode17) {
    this.name = name6;
    this.code = code6;
    this.encode = encode17;
  }
  /**
   * @param {Uint8Array} input
   * @returns {Await<Digest.Digest<Code, number>>}
   */
  digest(input) {
    if (input instanceof Uint8Array) {
      const result = this.encode(input);
      return result instanceof Uint8Array ? create4(this.code, result) : result.then((digest4) => create4(this.code, digest4));
    } else {
      throw Error("Unknown type, must be binary type");
    }
  }
};

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/hashes/sha2.js
var sha2564 = from8({
  name: "sha2-256",
  code: 18,
  encode: (input) => coerce4(crypto4.createHash("sha256").update(input).digest())
});
var sha5124 = from8({
  name: "sha2-512",
  code: 19,
  encode: (input) => coerce4(crypto4.createHash("sha512").update(input).digest())
});

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/cid.js
var format4 = (link, base6) => {
  const { bytes, version } = link;
  switch (version) {
    case 0:
      return toStringV04(
        bytes,
        baseCache4(link),
        /** @type {API.MultibaseEncoder<"z">} */
        base6 || base58btc4.encoder
      );
    default:
      return toStringV14(
        bytes,
        baseCache4(link),
        /** @type {API.MultibaseEncoder<Prefix>} */
        base6 || base324.encoder
      );
  }
};
var cache4 = /* @__PURE__ */ new WeakMap();
var baseCache4 = (cid) => {
  const baseCache5 = cache4.get(cid);
  if (baseCache5 == null) {
    const baseCache6 = /* @__PURE__ */ new Map();
    cache4.set(cid, baseCache6);
    return baseCache6;
  }
  return baseCache5;
};
var CID4 = class _CID {
  /**
   * @param {Version} version - Version of the CID
   * @param {Format} code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param {API.MultihashDigest<Alg>} multihash - (Multi)hash of the of the content.
   * @param {Uint8Array} bytes
   */
  constructor(version, code6, multihash, bytes) {
    this.code = code6;
    this.version = version;
    this.multihash = multihash;
    this.bytes = bytes;
    this["/"] = bytes;
  }
  /**
   * Signalling `cid.asCID === cid` has been replaced with `cid['/'] === cid.bytes`
   * please either use `CID.asCID(cid)` or switch to new signalling mechanism
   *
   * @deprecated
   */
  get asCID() {
    return this;
  }
  // ArrayBufferView
  get byteOffset() {
    return this.bytes.byteOffset;
  }
  // ArrayBufferView
  get byteLength() {
    return this.bytes.byteLength;
  }
  /**
   * @returns {CID<Data, API.DAG_PB, API.SHA_256, 0>}
   */
  toV0() {
    switch (this.version) {
      case 0: {
        return (
          /** @type {CID<Data, API.DAG_PB, API.SHA_256, 0>} */
          this
        );
      }
      case 1: {
        const { code: code6, multihash } = this;
        if (code6 !== DAG_PB_CODE4) {
          throw new Error("Cannot convert a non dag-pb CID to CIDv0");
        }
        if (multihash.code !== SHA_256_CODE4) {
          throw new Error("Cannot convert non sha2-256 multihash CID to CIDv0");
        }
        return (
          /** @type {CID<Data, API.DAG_PB, API.SHA_256, 0>} */
          _CID.createV0(
            /** @type {API.MultihashDigest<API.SHA_256>} */
            multihash
          )
        );
      }
      default: {
        throw Error(
          `Can not convert CID version ${this.version} to version 0. This is a bug please report`
        );
      }
    }
  }
  /**
   * @returns {CID<Data, Format, Alg, 1>}
   */
  toV1() {
    switch (this.version) {
      case 0: {
        const { code: code6, digest: digest4 } = this.multihash;
        const multihash = create4(code6, digest4);
        return (
          /** @type {CID<Data, Format, Alg, 1>} */
          _CID.createV1(this.code, multihash)
        );
      }
      case 1: {
        return (
          /** @type {CID<Data, Format, Alg, 1>} */
          this
        );
      }
      default: {
        throw Error(
          `Can not convert CID version ${this.version} to version 1. This is a bug please report`
        );
      }
    }
  }
  /**
   * @param {unknown} other
   * @returns {other is CID<Data, Format, Alg, Version>}
   */
  equals(other) {
    return _CID.equals(this, other);
  }
  /**
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @param {API.Link<Data, Format, Alg, Version>} self
   * @param {unknown} other
   * @returns {other is CID}
   */
  static equals(self, other) {
    const unknown = (
      /** @type {{code?:unknown, version?:unknown, multihash?:unknown}} */
      other
    );
    return unknown && self.code === unknown.code && self.version === unknown.version && equals8(self.multihash, unknown.multihash);
  }
  /**
   * @param {API.MultibaseEncoder<string>} [base]
   * @returns {string}
   */
  toString(base6) {
    return format4(this, base6);
  }
  /**
   * @returns {API.LinkJSON<this>}
   */
  toJSON() {
    return { "/": format4(this) };
  }
  link() {
    return this;
  }
  get [Symbol.toStringTag]() {
    return "CID";
  }
  // Legacy
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `CID(${this.toString()})`;
  }
  /**
   * Takes any input `value` and returns a `CID` instance if it was
   * a `CID` otherwise returns `null`. If `value` is instanceof `CID`
   * it will return value back. If `value` is not instance of this CID
   * class, but is compatible CID it will return new instance of this
   * `CID` class. Otherwise returns null.
   *
   * This allows two different incompatible versions of CID library to
   * co-exist and interop as long as binary interface is compatible.
   *
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @template {unknown} U
   * @param {API.Link<Data, Format, Alg, Version>|U} input
   * @returns {CID<Data, Format, Alg, Version>|null}
   */
  static asCID(input) {
    if (input == null) {
      return null;
    }
    const value = (
      /** @type {any} */
      input
    );
    if (value instanceof _CID) {
      return value;
    } else if (value["/"] != null && value["/"] === value.bytes || value.asCID === value) {
      const { version, code: code6, multihash, bytes } = value;
      return new _CID(
        version,
        code6,
        /** @type {API.MultihashDigest<Alg>} */
        multihash,
        bytes || encodeCID4(version, code6, multihash.bytes)
      );
    } else if (value[cidSymbol4] === true) {
      const { version, multihash, code: code6 } = value;
      const digest4 = (
        /** @type {API.MultihashDigest<Alg>} */
        decode21(multihash)
      );
      return _CID.create(version, code6, digest4);
    } else {
      return null;
    }
  }
  /**
   *
   * @template {unknown} Data
   * @template {number} Format
   * @template {number} Alg
   * @template {API.Version} Version
   * @param {Version} version - Version of the CID
   * @param {Format} code - Code of the codec content is encoded in, see https://github.com/multiformats/multicodec/blob/master/table.csv
   * @param {API.MultihashDigest<Alg>} digest - (Multi)hash of the of the content.
   * @returns {CID<Data, Format, Alg, Version>}
   */
  static create(version, code6, digest4) {
    if (typeof code6 !== "number") {
      throw new Error("String codecs are no longer supported");
    }
    if (!(digest4.bytes instanceof Uint8Array)) {
      throw new Error("Invalid digest");
    }
    switch (version) {
      case 0: {
        if (code6 !== DAG_PB_CODE4) {
          throw new Error(
            `Version 0 CID must use dag-pb (code: ${DAG_PB_CODE4}) block encoding`
          );
        } else {
          return new _CID(version, code6, digest4, digest4.bytes);
        }
      }
      case 1: {
        const bytes = encodeCID4(version, code6, digest4.bytes);
        return new _CID(version, code6, digest4, bytes);
      }
      default: {
        throw new Error("Invalid version");
      }
    }
  }
  /**
   * Simplified version of `create` for CIDv0.
   *
   * @template {unknown} [T=unknown]
   * @param {API.MultihashDigest<typeof SHA_256_CODE>} digest - Multihash.
   * @returns {CID<T, typeof DAG_PB_CODE, typeof SHA_256_CODE, 0>}
   */
  static createV0(digest4) {
    return _CID.create(0, DAG_PB_CODE4, digest4);
  }
  /**
   * Simplified version of `create` for CIDv1.
   *
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @param {Code} code - Content encoding format code.
   * @param {API.MultihashDigest<Alg>} digest - Miltihash of the content.
   * @returns {CID<Data, Code, Alg, 1>}
   */
  static createV1(code6, digest4) {
    return _CID.create(1, code6, digest4);
  }
  /**
   * Decoded a CID from its binary representation. The byte array must contain
   * only the CID with no additional bytes.
   *
   * An error will be thrown if the bytes provided do not contain a valid
   * binary representation of a CID.
   *
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @template {API.Version} Ver
   * @param {API.ByteView<API.Link<Data, Code, Alg, Ver>>} bytes
   * @returns {CID<Data, Code, Alg, Ver>}
   */
  static decode(bytes) {
    const [cid, remainder] = _CID.decodeFirst(bytes);
    if (remainder.length) {
      throw new Error("Incorrect length");
    }
    return cid;
  }
  /**
   * Decoded a CID from its binary representation at the beginning of a byte
   * array.
   *
   * Returns an array with the first element containing the CID and the second
   * element containing the remainder of the original byte array. The remainder
   * will be a zero-length byte array if the provided bytes only contained a
   * binary CID representation.
   *
   * @template {unknown} T
   * @template {number} C
   * @template {number} A
   * @template {API.Version} V
   * @param {API.ByteView<API.Link<T, C, A, V>>} bytes
   * @returns {[CID<T, C, A, V>, Uint8Array]}
   */
  static decodeFirst(bytes) {
    const specs = _CID.inspectBytes(bytes);
    const prefixSize = specs.size - specs.multihashSize;
    const multihashBytes = coerce4(
      bytes.subarray(prefixSize, prefixSize + specs.multihashSize)
    );
    if (multihashBytes.byteLength !== specs.multihashSize) {
      throw new Error("Incorrect length");
    }
    const digestBytes = multihashBytes.subarray(
      specs.multihashSize - specs.digestSize
    );
    const digest4 = new Digest4(
      specs.multihashCode,
      specs.digestSize,
      digestBytes,
      multihashBytes
    );
    const cid = specs.version === 0 ? _CID.createV0(
      /** @type {API.MultihashDigest<API.SHA_256>} */
      digest4
    ) : _CID.createV1(specs.codec, digest4);
    return [
      /** @type {CID<T, C, A, V>} */
      cid,
      bytes.subarray(specs.size)
    ];
  }
  /**
   * Inspect the initial bytes of a CID to determine its properties.
   *
   * Involves decoding up to 4 varints. Typically this will require only 4 to 6
   * bytes but for larger multicodec code values and larger multihash digest
   * lengths these varints can be quite large. It is recommended that at least
   * 10 bytes be made available in the `initialBytes` argument for a complete
   * inspection.
   *
   * @template {unknown} T
   * @template {number} C
   * @template {number} A
   * @template {API.Version} V
   * @param {API.ByteView<API.Link<T, C, A, V>>} initialBytes
   * @returns {{ version:V, codec:C, multihashCode:A, digestSize:number, multihashSize:number, size:number }}
   */
  static inspectBytes(initialBytes) {
    let offset = 0;
    const next = () => {
      const [i, length6] = decode20(initialBytes.subarray(offset));
      offset += length6;
      return i;
    };
    let version = (
      /** @type {V} */
      next()
    );
    let codec = (
      /** @type {C} */
      DAG_PB_CODE4
    );
    if (
      /** @type {number} */
      version === 18
    ) {
      version = /** @type {V} */
      0;
      offset = 0;
    } else {
      codec = /** @type {C} */
      next();
    }
    if (version !== 0 && version !== 1) {
      throw new RangeError(`Invalid CID version ${version}`);
    }
    const prefixSize = offset;
    const multihashCode = (
      /** @type {A} */
      next()
    );
    const digestSize = next();
    const size = offset + digestSize;
    const multihashSize = size - prefixSize;
    return { version, codec, multihashCode, digestSize, multihashSize, size };
  }
  /**
   * Takes cid in a string representation and creates an instance. If `base`
   * decoder is not provided will use a default from the configuration. It will
   * throw an error if encoding of the CID is not compatible with supplied (or
   * a default decoder).
   *
   * @template {string} Prefix
   * @template {unknown} Data
   * @template {number} Code
   * @template {number} Alg
   * @template {API.Version} Ver
   * @param {API.ToString<API.Link<Data, Code, Alg, Ver>, Prefix>} source
   * @param {API.MultibaseDecoder<Prefix>} [base]
   * @returns {CID<Data, Code, Alg, Ver>}
   */
  static parse(source, base6) {
    const [prefix, bytes] = parseCIDtoBytes4(source, base6);
    const cid = _CID.decode(bytes);
    if (cid.version === 0 && source[0] !== "Q") {
      throw Error("Version 0 CID string must not include multibase prefix");
    }
    baseCache4(cid).set(prefix, source);
    return cid;
  }
};
var parseCIDtoBytes4 = (source, base6) => {
  switch (source[0]) {
    // CIDv0 is parsed differently
    case "Q": {
      const decoder = base6 || base58btc4;
      return [
        /** @type {Prefix} */
        base58btc4.prefix,
        decoder.decode(`${base58btc4.prefix}${source}`)
      ];
    }
    case base58btc4.prefix: {
      const decoder = base6 || base58btc4;
      return [
        /** @type {Prefix} */
        base58btc4.prefix,
        decoder.decode(source)
      ];
    }
    case base324.prefix: {
      const decoder = base6 || base324;
      return [
        /** @type {Prefix} */
        base324.prefix,
        decoder.decode(source)
      ];
    }
    default: {
      if (base6 == null) {
        throw Error(
          "To parse non base32 or base58btc encoded CID multibase decoder must be provided"
        );
      }
      return [
        /** @type {Prefix} */
        source[0],
        base6.decode(source)
      ];
    }
  }
};
var toStringV04 = (bytes, cache5, base6) => {
  const { prefix } = base6;
  if (prefix !== base58btc4.prefix) {
    throw Error(`Cannot string encode V0 in ${base6.name} encoding`);
  }
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes).slice(1);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
};
var toStringV14 = (bytes, cache5, base6) => {
  const { prefix } = base6;
  const cid = cache5.get(prefix);
  if (cid == null) {
    const cid2 = base6.encode(bytes);
    cache5.set(prefix, cid2);
    return cid2;
  } else {
    return cid;
  }
};
var DAG_PB_CODE4 = 112;
var SHA_256_CODE4 = 18;
var encodeCID4 = (version, code6, multihash) => {
  const codeOffset = encodingLength5(version);
  const hashOffset = codeOffset + encodingLength5(code6);
  const bytes = new Uint8Array(hashOffset + multihash.byteLength);
  encodeTo4(version, bytes, 0);
  encodeTo4(code6, bytes, codeOffset);
  bytes.set(multihash, hashOffset);
  return bytes;
};
var cidSymbol4 = /* @__PURE__ */ Symbol.for("@ipld/js-cid/CID");

// node_modules/.pnpm/multiformats@12.1.3/node_modules/multiformats/src/basics.js
var bases3 = { ...identity_exports5, ...base2_exports3, ...base8_exports3, ...base10_exports3, ...base16_exports3, ...base32_exports3, ...base36_exports3, ...base58_exports3, ...base64_exports3, ...base256emoji_exports3 };
var hashes3 = { ...sha2_exports3, ...identity_exports6 };

// node_modules/.pnpm/uint8arrays@4.0.10/node_modules/uint8arrays/dist/src/alloc.js
function allocUnsafe3(size = 0) {
  if (globalThis.Buffer?.allocUnsafe != null) {
    return asUint8Array3(globalThis.Buffer.allocUnsafe(size));
  }
  return new Uint8Array(size);
}

// node_modules/.pnpm/uint8arrays@4.0.10/node_modules/uint8arrays/dist/src/util/bases.js
function createCodec4(name6, prefix, encode17, decode22) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode22
    }
  };
}
var string3 = createCodec4("utf8", "u", (buf) => {
  const decoder = new TextDecoder("utf8");
  return "u" + decoder.decode(buf);
}, (str) => {
  const encoder = new TextEncoder();
  return encoder.encode(str.substring(1));
});
var ascii3 = createCodec4("ascii", "a", (buf) => {
  let string4 = "a";
  for (let i = 0; i < buf.length; i++) {
    string4 += String.fromCharCode(buf[i]);
  }
  return string4;
}, (str) => {
  str = str.substring(1);
  const buf = allocUnsafe3(str.length);
  for (let i = 0; i < str.length; i++) {
    buf[i] = str.charCodeAt(i);
  }
  return buf;
});
var BASES3 = {
  utf8: string3,
  "utf-8": string3,
  hex: bases3.base16,
  latin1: ascii3,
  ascii: ascii3,
  binary: ascii3,
  ...bases3
};
var bases_default3 = BASES3;

// node_modules/.pnpm/uint8arrays@4.0.10/node_modules/uint8arrays/dist/src/from-string.js
function fromString6(string4, encoding = "utf8") {
  const base6 = bases_default3[encoding];
  if (base6 == null) {
    throw new Error(`Unsupported encoding "${encoding}"`);
  }
  if ((encoding === "utf8" || encoding === "utf-8") && globalThis.Buffer != null && globalThis.Buffer.from != null) {
    return asUint8Array3(globalThis.Buffer.from(string4, "utf-8"));
  }
  return base6.decoder.decode(`${base6.prefix}${string4}`);
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/validate-chunks.js
var defaultChunkValidator = () => {
  return async function* validateChunks(source) {
    for await (const content of source) {
      if (content.length === void 0) {
        throw (0, import_err_code2.default)(new Error("Content was invalid"), "ERR_INVALID_CONTENT");
      }
      if (typeof content === "string" || content instanceof String) {
        yield fromString6(content.toString());
      } else if (Array.isArray(content)) {
        yield Uint8Array.from(content);
      } else if (content instanceof Uint8Array) {
        yield content;
      } else {
        throw (0, import_err_code2.default)(new Error("Content was invalid"), "ERR_INVALID_CONTENT");
      }
    }
  };
};

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/concat.node.js
import { Buffer as Buffer7 } from "node:buffer";
function concat2(arrays, length6) {
  return asUint8Array(Buffer7.concat(arrays, length6));
}

// node_modules/.pnpm/uint8arrays@5.1.1/node_modules/uint8arrays/dist/src/equals.js
function equals9(a, b) {
  if (a === b) {
    return true;
  }
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

// node_modules/.pnpm/uint8arraylist@2.4.9/node_modules/uint8arraylist/dist/src/index.js
var symbol = /* @__PURE__ */ Symbol.for("@achingbrain/uint8arraylist");
function findBufAndOffset(bufs, index) {
  if (index == null || index < 0) {
    throw new RangeError("index is out of bounds");
  }
  let offset = 0;
  for (const buf of bufs) {
    const bufEnd = offset + buf.byteLength;
    if (index < bufEnd) {
      return {
        buf,
        index: index - offset
      };
    }
    offset = bufEnd;
  }
  throw new RangeError("index is out of bounds");
}
function isUint8ArrayList(value) {
  return Boolean(value?.[symbol]);
}
var Uint8ArrayList = class _Uint8ArrayList {
  bufs;
  length;
  [symbol] = true;
  constructor(...data) {
    this.bufs = [];
    this.length = 0;
    if (data.length > 0) {
      this.appendAll(data);
    }
  }
  *[Symbol.iterator]() {
    yield* this.bufs;
  }
  get byteLength() {
    return this.length;
  }
  /**
   * Add one or more `bufs` to the end of this Uint8ArrayList
   */
  append(...bufs) {
    this.appendAll(bufs);
  }
  /**
   * Add all `bufs` to the end of this Uint8ArrayList
   */
  appendAll(bufs) {
    let length6 = 0;
    for (const buf of bufs) {
      if (buf instanceof Uint8Array) {
        length6 += buf.byteLength;
        this.bufs.push(buf);
      } else if (isUint8ArrayList(buf)) {
        length6 += buf.byteLength;
        for (const chunk of buf.bufs) {
          this.bufs.push(chunk);
        }
      } else {
        throw new Error("Could not append value, must be an Uint8Array or a Uint8ArrayList");
      }
    }
    this.length += length6;
  }
  /**
   * Add one or more `bufs` to the start of this Uint8ArrayList
   */
  prepend(...bufs) {
    this.prependAll(bufs);
  }
  /**
   * Add all `bufs` to the start of this Uint8ArrayList
   */
  prependAll(bufs) {
    let length6 = 0;
    for (const buf of bufs.reverse()) {
      if (buf instanceof Uint8Array) {
        length6 += buf.byteLength;
        this.bufs.unshift(buf);
      } else if (isUint8ArrayList(buf)) {
        length6 += buf.byteLength;
        this.bufs.unshift(...buf.bufs);
      } else {
        throw new Error("Could not prepend value, must be an Uint8Array or a Uint8ArrayList");
      }
    }
    this.length += length6;
  }
  /**
   * Read the value at `index`
   */
  get(index) {
    const res = findBufAndOffset(this.bufs, index);
    return res.buf[res.index];
  }
  /**
   * Set the value at `index` to `value`
   */
  set(index, value) {
    const res = findBufAndOffset(this.bufs, index);
    res.buf[res.index] = value;
  }
  /**
   * Copy bytes from `buf` to the index specified by `offset`
   */
  write(buf, offset = 0) {
    if (buf instanceof Uint8Array) {
      for (let i = 0; i < buf.length; i++) {
        this.set(offset + i, buf[i]);
      }
    } else if (isUint8ArrayList(buf)) {
      for (let i = 0; i < buf.length; i++) {
        this.set(offset + i, buf.get(i));
      }
    } else {
      throw new Error("Could not write value, must be an Uint8Array or a Uint8ArrayList");
    }
  }
  /**
   * Remove bytes from the front of the pool
   */
  consume(bytes) {
    bytes = Math.trunc(bytes);
    if (Number.isNaN(bytes) || bytes <= 0) {
      return;
    }
    if (bytes === this.byteLength) {
      this.bufs = [];
      this.length = 0;
      return;
    }
    while (this.bufs.length > 0) {
      if (bytes >= this.bufs[0].byteLength) {
        bytes -= this.bufs[0].byteLength;
        this.length -= this.bufs[0].byteLength;
        this.bufs.shift();
      } else {
        this.bufs[0] = this.bufs[0].subarray(bytes);
        this.length -= bytes;
        break;
      }
    }
  }
  /**
   * Extracts a section of an array and returns a new array.
   *
   * This is a copy operation as it is with Uint8Arrays and Arrays
   * - note this is different to the behaviour of Node Buffers.
   */
  slice(beginInclusive, endExclusive) {
    const { bufs, length: length6 } = this._subList(beginInclusive, endExclusive);
    return concat2(bufs, length6);
  }
  /**
   * Returns a alloc from the given start and end element index.
   *
   * In the best case where the data extracted comes from a single Uint8Array
   * internally this is a no-copy operation otherwise it is a copy operation.
   */
  subarray(beginInclusive, endExclusive) {
    const { bufs, length: length6 } = this._subList(beginInclusive, endExclusive);
    if (bufs.length === 1) {
      return bufs[0];
    }
    return concat2(bufs, length6);
  }
  /**
   * Returns a new Uint8ArrayList from the given start and end element index.
   *
   * This is a no-copy operation.
   */
  sublist(beginInclusive, endExclusive) {
    const { bufs, length: length6 } = this._subList(beginInclusive, endExclusive);
    const list = new _Uint8ArrayList();
    list.length = length6;
    list.bufs = bufs;
    return list;
  }
  _subList(beginInclusive, endExclusive) {
    beginInclusive = beginInclusive ?? 0;
    endExclusive = endExclusive ?? this.length;
    if (beginInclusive < 0) {
      beginInclusive = this.length + beginInclusive;
    }
    if (endExclusive < 0) {
      endExclusive = this.length + endExclusive;
    }
    if (beginInclusive < 0 || endExclusive > this.length) {
      throw new RangeError("index is out of bounds");
    }
    if (beginInclusive === endExclusive) {
      return { bufs: [], length: 0 };
    }
    if (beginInclusive === 0 && endExclusive === this.length) {
      return { bufs: [...this.bufs], length: this.length };
    }
    const bufs = [];
    let offset = 0;
    for (let i = 0; i < this.bufs.length; i++) {
      const buf = this.bufs[i];
      const bufStart = offset;
      const bufEnd = bufStart + buf.byteLength;
      offset = bufEnd;
      if (beginInclusive >= bufEnd) {
        continue;
      }
      const sliceStartInBuf = beginInclusive >= bufStart && beginInclusive < bufEnd;
      const sliceEndsInBuf = endExclusive > bufStart && endExclusive <= bufEnd;
      if (sliceStartInBuf && sliceEndsInBuf) {
        if (beginInclusive === bufStart && endExclusive === bufEnd) {
          bufs.push(buf);
          break;
        }
        const start = beginInclusive - bufStart;
        bufs.push(buf.subarray(start, start + (endExclusive - beginInclusive)));
        break;
      }
      if (sliceStartInBuf) {
        if (beginInclusive === 0) {
          bufs.push(buf);
          continue;
        }
        bufs.push(buf.subarray(beginInclusive - bufStart));
        continue;
      }
      if (sliceEndsInBuf) {
        if (endExclusive === bufEnd) {
          bufs.push(buf);
          break;
        }
        bufs.push(buf.subarray(0, endExclusive - bufStart));
        break;
      }
      bufs.push(buf);
    }
    return { bufs, length: endExclusive - beginInclusive };
  }
  indexOf(search, offset = 0) {
    if (!isUint8ArrayList(search) && !(search instanceof Uint8Array)) {
      throw new TypeError('The "value" argument must be a Uint8ArrayList or Uint8Array');
    }
    const needle = search instanceof Uint8Array ? search : search.subarray();
    offset = Number(offset ?? 0);
    if (isNaN(offset)) {
      offset = 0;
    }
    if (offset < 0) {
      offset = this.length + offset;
    }
    if (offset < 0) {
      offset = 0;
    }
    if (search.length === 0) {
      return offset > this.length ? this.length : offset;
    }
    const M = needle.byteLength;
    if (M === 0) {
      throw new TypeError("search must be at least 1 byte long");
    }
    const radix = 256;
    const rightmostPositions = new Int32Array(radix);
    for (let c = 0; c < radix; c++) {
      rightmostPositions[c] = -1;
    }
    for (let j = 0; j < M; j++) {
      rightmostPositions[needle[j]] = j;
    }
    const right = rightmostPositions;
    const lastIndex = this.byteLength - needle.byteLength;
    const lastPatIndex = needle.byteLength - 1;
    let skip;
    for (let i = offset; i <= lastIndex; i += skip) {
      skip = 0;
      for (let j = lastPatIndex; j >= 0; j--) {
        const char = this.get(i + j);
        if (needle[j] !== char) {
          skip = Math.max(1, j - right[char]);
          break;
        }
      }
      if (skip === 0) {
        return i;
      }
    }
    return -1;
  }
  getInt8(byteOffset) {
    const buf = this.subarray(byteOffset, byteOffset + 1);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getInt8(0);
  }
  setInt8(byteOffset, value) {
    const buf = allocUnsafe(1);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setInt8(0, value);
    this.write(buf, byteOffset);
  }
  getInt16(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 2);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getInt16(0, littleEndian);
  }
  setInt16(byteOffset, value, littleEndian) {
    const buf = alloc(2);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setInt16(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getInt32(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getInt32(0, littleEndian);
  }
  setInt32(byteOffset, value, littleEndian) {
    const buf = alloc(4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setInt32(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getBigInt64(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getBigInt64(0, littleEndian);
  }
  setBigInt64(byteOffset, value, littleEndian) {
    const buf = alloc(8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setBigInt64(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getUint8(byteOffset) {
    const buf = this.subarray(byteOffset, byteOffset + 1);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getUint8(0);
  }
  setUint8(byteOffset, value) {
    const buf = allocUnsafe(1);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setUint8(0, value);
    this.write(buf, byteOffset);
  }
  getUint16(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 2);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getUint16(0, littleEndian);
  }
  setUint16(byteOffset, value, littleEndian) {
    const buf = alloc(2);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setUint16(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getUint32(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getUint32(0, littleEndian);
  }
  setUint32(byteOffset, value, littleEndian) {
    const buf = alloc(4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setUint32(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getBigUint64(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getBigUint64(0, littleEndian);
  }
  setBigUint64(byteOffset, value, littleEndian) {
    const buf = alloc(8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setBigUint64(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getFloat32(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getFloat32(0, littleEndian);
  }
  setFloat32(byteOffset, value, littleEndian) {
    const buf = alloc(4);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setFloat32(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  getFloat64(byteOffset, littleEndian) {
    const buf = this.subarray(byteOffset, byteOffset + 8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return view.getFloat64(0, littleEndian);
  }
  setFloat64(byteOffset, value, littleEndian) {
    const buf = alloc(8);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    view.setFloat64(0, value, littleEndian);
    this.write(buf, byteOffset);
  }
  equals(other) {
    if (other == null) {
      return false;
    }
    if (!(other instanceof _Uint8ArrayList)) {
      return false;
    }
    if (other.bufs.length !== this.bufs.length) {
      return false;
    }
    for (let i = 0; i < this.bufs.length; i++) {
      if (!equals9(this.bufs[i], other.bufs[i])) {
        return false;
      }
    }
    return true;
  }
  /**
   * Create a Uint8ArrayList from a pre-existing list of Uint8Arrays.  Use this
   * method if you know the total size of all the Uint8Arrays ahead of time.
   */
  static fromUint8Arrays(bufs, length6) {
    const list = new _Uint8ArrayList();
    list.bufs = bufs;
    if (length6 == null) {
      length6 = bufs.reduce((acc, curr) => acc + curr.byteLength, 0);
    }
    list.length = length6;
    return list;
  }
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/chunker/fixed-size.js
var DEFAULT_CHUNK_SIZE = 262144;
var fixedSize = (options = {}) => {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  return async function* fixedSizeChunker(source) {
    let list = new Uint8ArrayList();
    let currentLength = 0;
    let emitted = false;
    for await (const buffer of source) {
      list.append(buffer);
      currentLength += buffer.length;
      while (currentLength >= chunkSize) {
        yield list.slice(0, chunkSize);
        emitted = true;
        if (chunkSize === list.length) {
          list = new Uint8ArrayList();
          currentLength = 0;
        } else {
          const newBl = new Uint8ArrayList();
          newBl.append(list.sublist(chunkSize));
          list = newBl;
          currentLength -= chunkSize;
        }
      }
    }
    if (!emitted || currentLength > 0) {
      yield list.subarray(0, currentLength);
    }
  };
};

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/layout/balanced.js
var DEFAULT_MAX_CHILDREN_PER_NODE = 174;
function balanced(options) {
  const maxChildrenPerNode = options?.maxChildrenPerNode ?? DEFAULT_MAX_CHILDREN_PER_NODE;
  return async function balancedLayout(source, reduce2) {
    const roots = [];
    for await (const chunked of batch(source, maxChildrenPerNode)) {
      roots.push(await reduce2(chunked));
    }
    if (roots.length > 1) {
      return await balancedLayout(roots, reduce2);
    }
    return roots[0];
  };
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/dag-builder/buffer-importer.js
function defaultBufferImporter(options) {
  return async function* bufferImporter(file, blockstore) {
    let bytesWritten = 0n;
    for await (let block of file.content) {
      yield async () => {
        let unixfs;
        const opts = {
          codec: src_exports,
          cidVersion: options.cidVersion,
          onProgress: options.onProgress
        };
        if (options.rawLeaves) {
          opts.codec = raw_exports2;
          opts.cidVersion = 1;
        } else {
          unixfs = new UnixFS({
            type: options.leafType,
            data: block
          });
          block = encode9({
            Data: unixfs.marshal(),
            Links: []
          });
        }
        const cid = await persist(block, blockstore, opts);
        bytesWritten += BigInt(block.byteLength);
        options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:write", {
          bytesWritten,
          cid,
          path: file.path
        }));
        return {
          cid,
          unixfs,
          size: BigInt(block.length),
          block
        };
      };
    }
  };
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/index.js
var import_err_code3 = __toESM(require_err_code(), 1);
async function* importer(source, blockstore, options = {}) {
  let candidates;
  if (Symbol.asyncIterator in source || Symbol.iterator in source) {
    candidates = source;
  } else {
    candidates = [source];
  }
  const wrapWithDirectory = options.wrapWithDirectory ?? false;
  const shardSplitThresholdBytes = options.shardSplitThresholdBytes ?? 262144;
  const cidVersion = options.cidVersion ?? 1;
  const rawLeaves = options.rawLeaves ?? true;
  const leafType = options.leafType ?? "file";
  const fileImportConcurrency = options.fileImportConcurrency ?? 50;
  const blockWriteConcurrency = options.blockWriteConcurrency ?? 10;
  const reduceSingleLeafToSelf = options.reduceSingleLeafToSelf ?? true;
  const chunker = options.chunker ?? fixedSize();
  const chunkValidator = options.chunkValidator ?? defaultChunkValidator();
  const buildDag = options.dagBuilder ?? defaultDagBuilder({
    chunker,
    chunkValidator,
    wrapWithDirectory,
    layout: options.layout ?? balanced(),
    bufferImporter: options.bufferImporter ?? defaultBufferImporter({
      cidVersion,
      rawLeaves,
      leafType,
      onProgress: options.onProgress
    }),
    blockWriteConcurrency,
    reduceSingleLeafToSelf,
    cidVersion,
    onProgress: options.onProgress
  });
  const buildTree = options.treeBuilder ?? defaultTreeBuilder({
    wrapWithDirectory,
    shardSplitThresholdBytes,
    cidVersion,
    onProgress: options.onProgress
  });
  for await (const entry of buildTree(parallelBatch(buildDag(candidates, blockstore), fileImportConcurrency), blockstore)) {
    yield {
      cid: entry.cid,
      path: entry.path,
      unixfs: entry.unixfs,
      size: entry.size
    };
  }
}

// node_modules/.pnpm/ipfs-unixfs-importer@15.1.1_supports-color@10.2.2/node_modules/ipfs-unixfs-importer/dist/src/chunker/rabin.js
var import_err_code4 = __toESM(require_err_code(), 1);

// src/cid.mjs
var IPAB_UNIXFS_BASE_OPTIONS = {
  cidVersion: 1,
  rawLeaves: true,
  reduceSingleLeafToSelf: false,
  shardSplitThresholdBytes: 262144,
  shardSplitStrategy: "block-bytes",
  shardFanoutBits: 8,
  fileImportConcurrency: 1,
  blockWriteConcurrency: 1,
  chunker: fixedSize({ chunkSize: 262144 }),
  layout: balanced({ maxChildrenPerNode: 174 })
};
function createMemoryBlockstore() {
  const blocks = /* @__PURE__ */ new Map();
  return {
    async put(cid, value) {
      const chunks = [];
      let total = 0;
      const iterable = value instanceof Uint8Array ? [value] : value;
      for await (const part of iterable) {
        chunks.push(part);
        total += part.length;
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const part of chunks) {
        bytes.set(part, offset);
        offset += part.length;
      }
      blocks.set(cid.toV1().toString(), bytes);
      return cid;
    },
    async get(cid) {
      const bytes = blocks.get(cid.toV1().toString());
      if (!bytes) {
        throw new Error(`Missing block ${cid.toString()}`);
      }
      return bytes;
    }
  };
}
async function computeBytesCid(bytes) {
  const blockstore = createMemoryBlockstore();
  let root;
  for await (const entry of importer([{ content: bytes }], blockstore, {
    ...IPAB_UNIXFS_BASE_OPTIONS,
    wrapWithDirectory: false
  })) {
    root = entry.cid;
  }
  if (!root) {
    throw new Error("Failed to compute UnixFS CID for content.");
  }
  return root.toV1().toString();
}
async function computeFileCid(filePath) {
  const bytes = await readFile(filePath);
  return computeBytesCid(bytes);
}
async function collectDirectoryEntries(rootDir, relDir, out) {
  const fullDir = relDir ? join(rootDir, relDir) : rootDir;
  const entries = await readdir(fullDir, { withFileTypes: true });
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
    const fullPath = join(fullDir, entry.name);
    if (entry.isDirectory()) {
      out.push({ path: relPath });
      await collectDirectoryEntries(rootDir, relPath, out);
    } else if (entry.isFile()) {
      out.push({
        path: relPath,
        content: (async function* () {
          yield await readFile(fullPath);
        })()
      });
    }
  }
}
async function computeDirectoryCid(dirPath) {
  const candidates = [];
  await collectDirectoryEntries(dirPath, "", candidates);
  if (candidates.length === 0) {
    throw new Error(
      `Cannot compute UnixFS CID for empty directory: ${dirPath}`
    );
  }
  candidates.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const blockstore = createMemoryBlockstore();
  let root;
  for await (const entry of importer(candidates, blockstore, {
    ...IPAB_UNIXFS_BASE_OPTIONS,
    wrapWithDirectory: true
  })) {
    root = entry.cid;
  }
  if (!root) {
    throw new Error(`Failed to compute UnixFS CID for directory: ${dirPath}`);
  }
  return root.toV1().toString();
}

// src/objects.mjs
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync
} from "node:fs";
import { join as join2, resolve } from "node:path";
var OBJECTS_DIRNAME = "objects";
var SAFE_CID_RE = /^[a-zA-Z0-9_-]+$/;
function getObjectsDir(ledgerDir) {
  return join2(ledgerDir, OBJECTS_DIRNAME);
}
function assertSafeCid(cid) {
  const val = String(cid || "").trim();
  if (!val || !SAFE_CID_RE.test(val) || val === "." || val === "..") {
    throw new Error(`Invalid object CID: "${cid}"`);
  }
  return val;
}
function copyDirSync(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const srcPath = join2(srcDir, entry.name);
    const destPath = join2(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else if (entry.isFile()) {
      copyFileSync(srcPath, destPath);
    }
  }
}
function syncWorkingView(srcDir, destDir) {
  const parent = resolve(destDir, "..");
  mkdirSync(parent, { recursive: true });
  if (existsSync(destDir)) {
    rmSync(destDir, { recursive: true, force: true });
  }
  copyDirSync(srcDir, destDir);
}
async function storeObject(ledgerDir, sourceDir) {
  const absSource = resolve(sourceDir);
  if (!existsSync(absSource) || !statSync(absSource).isDirectory()) {
    throw new Error(`Cannot store non-directory object: ${absSource}`);
  }
  const objectsDir = getObjectsDir(ledgerDir);
  mkdirSync(objectsDir, { recursive: true });
  const tmpDir = join2(
    objectsDir,
    `.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  try {
    copyDirSync(absSource, tmpDir);
    const cid = await computeDirectoryCid(tmpDir);
    const targetDir = join2(objectsDir, cid);
    if (existsSync(targetDir)) {
      const existingCid = await computeDirectoryCid(targetDir);
      if (existingCid !== cid) {
        const err = new Error(
          `Corrupted immutable object at ${targetDir}: expected CID ${cid}, computed ${existingCid}.`
        );
        err.code = "OBJECT_CORRUPTED";
        throw err;
      }
      rmSync(tmpDir, { recursive: true, force: true });
      return { cid, objectDir: targetDir, existed: true };
    }
    try {
      renameSync(tmpDir, targetDir);
      return { cid, objectDir: targetDir, existed: false };
    } catch (err) {
      if (existsSync(targetDir)) {
        const existingCid = await computeDirectoryCid(targetDir);
        if (existingCid !== cid) {
          const corruptErr = new Error(
            `Corrupted immutable object at ${targetDir}: expected CID ${cid}, computed ${existingCid}.`
          );
          corruptErr.code = "OBJECT_CORRUPTED";
          throw corruptErr;
        }
        rmSync(tmpDir, { recursive: true, force: true });
        return { cid, objectDir: targetDir, existed: true };
      }
      throw err;
    }
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}
async function resolveObject(ledgerDir, cid) {
  const safeCid = assertSafeCid(cid);
  const objectDir = join2(getObjectsDir(ledgerDir), safeCid);
  if (!existsSync(objectDir) || !statSync(objectDir).isDirectory()) {
    const err = new Error(
      `Immutable object not found in ledger store: ${safeCid} (${objectDir})`
    );
    err.code = "OBJECT_NOT_FOUND";
    throw err;
  }
  const actualCid = await computeDirectoryCid(objectDir);
  if (actualCid !== safeCid) {
    const err = new Error(
      `Immutable object integrity check failed for ${safeCid}: computed ${actualCid} (${objectDir}).`
    );
    err.code = "OBJECT_CORRUPTED";
    throw err;
  }
  return objectDir;
}

// src/bundle.mjs
import {
  existsSync as existsSync2,
  mkdirSync as mkdirSync2,
  readFileSync,
  readdirSync as readdirSync2,
  writeFileSync
} from "node:fs";
import { join as join3 } from "node:path";
function yamlQuote(value) {
  return JSON.stringify(String(value ?? ""));
}
function writeBundleManifest(dir, { title, description, entry, contentType = "text/markdown" }) {
  mkdirSync2(dir, { recursive: true });
  const bundleYaml = [
    `title: ${yamlQuote(title)}`,
    description ? `description: ${yamlQuote(description)}` : null,
    `entry: ${yamlQuote(entry)}`,
    `type: ".bundle-type.yaml"`,
    ""
  ].filter((line) => line !== null).join("\n");
  const bundleTypeYaml = `contentType: ${yamlQuote(contentType)}
`;
  writeFileSync(join3(dir, ".bundle.yaml"), bundleYaml, "utf8");
  writeFileSync(join3(dir, ".bundle-type.yaml"), bundleTypeYaml, "utf8");
}
function ensureValidBundle(dir, {
  fallbackTitle,
  fallbackDescription,
  fallbackEntry = "index.md",
  contentType = "text/markdown"
}) {
  const entries = readdirSync2(dir);
  if (entries.length === 0) {
    throw new Error(`Bundle directory is empty: ${dir}`);
  }
  const manifestPath = join3(dir, ".bundle.yaml");
  const typePath = join3(dir, ".bundle-type.yaml");
  if (!existsSync2(manifestPath)) {
    let entryFile = fallbackEntry;
    if (!existsSync2(join3(dir, entryFile))) {
      const mdFiles = entries.filter((f) => f.endsWith(".md"));
      if (mdFiles.length === 1) {
        entryFile = mdFiles[0];
      } else {
        throw new Error(
          `Missing .bundle.yaml and ${fallbackEntry} in ${dir}. Create ${fallbackEntry} or provide .bundle.yaml.`
        );
      }
    }
    writeBundleManifest(dir, {
      title: fallbackTitle,
      description: fallbackDescription,
      entry: entryFile,
      contentType
    });
  } else {
    if (!existsSync2(typePath)) {
      writeFileSync(
        typePath,
        `contentType: ${yamlQuote(contentType)}
`,
        "utf8"
      );
    }
    const raw = readFileSync(manifestPath, "utf8");
    const match = raw.match(/^\s*entry:\s*(.+?)\s*$/m);
    if (!match) {
      throw new Error(
        `Invalid .bundle.yaml in ${dir}: missing required "entry" field.`
      );
    }
    const entryVal = match[1].replace(/^["']|["']$/g, "");
    if (!existsSync2(join3(dir, entryVal))) {
      throw new Error(
        `Invalid .bundle.yaml in ${dir}: entry "${entryVal}" does not exist.`
      );
    }
  }
}
function scaffoldProjectBundle(ledgerDir, { slug, goal }) {
  mkdirSync2(ledgerDir, { recursive: true });
  mkdirSync2(join3(ledgerDir, "events"), { recursive: true });
  mkdirSync2(join3(ledgerDir, "snapshots"), { recursive: true });
  mkdirSync2(join3(ledgerDir, "objects"), { recursive: true });
  mkdirSync2(join3(ledgerDir, "roles"), { recursive: true });
  mkdirSync2(join3(ledgerDir, "templates"), { recursive: true });
  mkdirSync2(join3(ledgerDir, "tasks"), { recursive: true });
  const wikiDir = join3(ledgerDir, "wiki");
  mkdirSync2(wikiDir, { recursive: true });
  const currentSegment = join3(ledgerDir, "events", "current.jsonl");
  if (!existsSync2(currentSegment)) {
    writeFileSync(currentSegment, "", "utf8");
  }
  writeBundleManifest(ledgerDir, {
    title: `Silvermoon Project: ${slug}`,
    description: goal,
    entry: "README.md"
  });
  const projectReadme = [
    `# Project: ${slug}`,
    "",
    `> ${goal}`,
    "",
    "## Ledger Layout",
    "",
    "- `events/` \u2014 Segmented append-only event log (`000001-000500.jsonl`, ..., `current.jsonl`).",
    "- `snapshots/` \u2014 Rebuildable raw-state checkpoints (`000500.json`, ...).",
    "- `objects/` \u2014 Immutable content-addressed object store (`<cid>/...`).",
    "- `roles/` \u2014 Latest working views of project roles.",
    "- `templates/` \u2014 Latest working views of project task templates.",
    "- `wiki/` \u2014 Shared project wiki IPAB artifact bundle.",
    "- `tasks/` \u2014 Task working directories (`context/<role>.md` and `<deliverable>/`).",
    ""
  ].join("\n");
  writeFileSync(join3(ledgerDir, "README.md"), projectReadme, "utf8");
  writeBundleManifest(wikiDir, {
    title: `${slug} Wiki`,
    description: `Shared knowledge and decisions for project ${slug}.`,
    entry: "index.md"
  });
  const wikiIndex = [
    `# ${slug} Wiki`,
    "",
    `Project goal: ${goal}`,
    "",
    "Record shared architecture notes, domain glossaries, decisions, and references here.",
    ""
  ].join("\n");
  writeFileSync(join3(wikiDir, "index.md"), wikiIndex, "utf8");
}
function scaffoldTaskBundle(ledgerDir, { id, title, kind, parentId, description }) {
  const taskDir = join3(ledgerDir, "tasks", String(id));
  mkdirSync2(taskDir, { recursive: true });
  mkdirSync2(join3(taskDir, "context"), { recursive: true });
  writeBundleManifest(taskDir, {
    title: `${id}: ${title}`,
    description: description || `${kind} task ${id}`,
    entry: "README.md"
  });
  const readmePath = join3(taskDir, "README.md");
  if (!existsSync2(readmePath)) {
    const lines = [
      `# ${id}: ${title}`,
      "",
      `- **Kind**: ${kind}`,
      `- **Parent**: ${parentId || "None"}`,
      "",
      description || "See stage deliverables in this task directory.",
      ""
    ];
    writeFileSync(readmePath, lines.join("\n"), "utf8");
  }
  return taskDir;
}
function scaffoldStageBundle(dir, { taskId, stageId, stageLabel }) {
  mkdirSync2(dir, { recursive: true });
  writeBundleManifest(dir, {
    title: `Task ${taskId} \u2014 ${stageLabel} (${stageId})`,
    description: `Stage deliverable bundle for task ${taskId} (${stageId}).`,
    entry: "index.md"
  });
  const indexPath = join3(dir, "index.md");
  if (!existsSync2(indexPath)) {
    writeFileSync(
      indexPath,
      `# Task ${taskId}: ${stageLabel} (${stageId})

`,
      "utf8"
    );
  }
}
function ensureValidStageBundle(dir, { taskId, stageId, stageLabel }) {
  ensureValidBundle(dir, {
    fallbackTitle: `Task ${taskId} \u2014 ${stageLabel} (${stageId})`,
    fallbackDescription: `Stage deliverable bundle for task ${taskId} (${stageId}).`,
    fallbackEntry: "index.md"
  });
}
function splitFrontmatter(markdown) {
  const normalized = String(markdown || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { hasFrontmatter: false, header: null, body: normalized };
  }
  return { hasFrontmatter: true, header: match[1], body: match[2] };
}
function parseFrontmatter(markdown) {
  const { hasFrontmatter, header, body } = splitFrontmatter(markdown);
  if (!hasFrontmatter) {
    return { meta: {}, body };
  }
  const meta = {};
  const lines = header.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"') || val.startsWith("'") && val.endsWith("'")) {
      val = val.slice(1, -1);
    }
    meta[key] = val;
  }
  return { meta, body };
}

// src/config.mjs
import { existsSync as existsSync3, readFileSync as readFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { join as join4, resolve as resolve2 } from "node:path";
var BUILTIN_ADAPTER_NAMES = ["copilot", "codex", "claude"];
function getSilvermoonHome() {
  if (process.env.SILVERMOON_HOME !== void 0) {
    const trimmed = String(process.env.SILVERMOON_HOME).trim();
    if (!trimmed) {
      const err = new Error(
        "SILVERMOON_HOME is set but empty/whitespace. Unset SILVERMOON_HOME to use the default directory or provide a valid path."
      );
      err.code = "INVALID_SILVERMOON_HOME";
      throw err;
    }
    return resolve2(trimmed);
  }
  return resolve2(join4(homedir(), ".silvermoon"));
}
function getUserConfigPath() {
  return join4(getSilvermoonHome(), "config.json");
}
function getDefaultProjectsDir() {
  return join4(getSilvermoonHome(), "projects");
}
function slugifyProjectName(input) {
  const cleaned = String(input || "").trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "");
  if (!cleaned) {
    throw new Error("Project slug cannot be empty.");
  }
  return cleaned;
}
function resolveLedgerDir(ledgerOption, projectSlug) {
  if (ledgerOption) {
    return resolve2(ledgerOption);
  }
  if (process.env.SILVERMOON_LEDGER) {
    return resolve2(process.env.SILVERMOON_LEDGER);
  }
  if (projectSlug) {
    return join4(getDefaultProjectsDir(), slugifyProjectName(projectSlug));
  }
  throw new Error(
    "Missing project ledger path. Provide --ledger <path>, --project <slug>, or SILVERMOON_LEDGER."
  );
}
function readUserConfig() {
  const configPath = getUserConfigPath();
  if (!existsSync3(configPath)) {
    return { adapters: {}, configPath, exists: false };
  }
  const raw = readFileSync2(configPath, "utf8").replace(/^\uFEFF/, "");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in Silvermoon config (${configPath}): ${err.message}`,
      { cause: err }
    );
  }
  return {
    adapters: parsed && parsed.adapters && typeof parsed.adapters === "object" ? parsed.adapters : {},
    configPath,
    exists: true
  };
}
function resolveAdapter(rawAdapterId, { skillRoot }) {
  const id = String(rawAdapterId || "").trim();
  const userConfig = readUserConfig();
  if (!id) {
    const err2 = new Error(
      `Missing --adapter <id>. Supported builtins: ${BUILTIN_ADAPTER_NAMES.join(", ")}, or register custom IDs in ${userConfig.configPath}.`
    );
    err2.code = "ADAPTER_NOT_FOUND";
    throw err2;
  }
  const customEntry = userConfig.adapters[id];
  if (customEntry && typeof customEntry === "object" && customEntry.executable) {
    const executable = String(customEntry.executable).trim();
    const args = Array.isArray(customEntry.args) ? customEntry.args.map((a) => String(a)) : [];
    return {
      id,
      executable,
      args,
      source: "user-config",
      profiles: customEntry.profiles && typeof customEntry.profiles === "object" ? customEntry.profiles : {},
      configPath: userConfig.configPath
    };
  }
  if (BUILTIN_ADAPTER_NAMES.includes(id)) {
    const adapterScript = join4(skillRoot, "adapters", `${id}.mjs`);
    return {
      id,
      executable: process.execPath,
      args: [adapterScript],
      source: "builtin",
      profiles: customEntry && typeof customEntry === "object" && customEntry.profiles && typeof customEntry.profiles === "object" ? customEntry.profiles : {},
      configPath: userConfig.configPath
    };
  }
  const err = new Error(
    `Unknown adapter "${id}". Only built-in adapters (${BUILTIN_ADAPTER_NAMES.join(", ")}) or adapters explicitly registered with "executable" in ${userConfig.configPath} are allowed.`
  );
  err.code = "ADAPTER_NOT_FOUND";
  throw err;
}
function resolveBoundModel(state, harness, role) {
  const byHarness = state?.roleModels?.[harness];
  const binding = byHarness ? byHarness[role] : null;
  if (binding && typeof binding.model === "string" && binding.model.trim()) {
    return {
      bound: true,
      harness,
      role,
      model: binding.model.trim(),
      reason: binding.reason || null,
      source: "ledger"
    };
  }
  return {
    bound: false,
    harness,
    role,
    model: null,
    reason: "missing-role-model",
    source: "unbound"
  };
}
function recommendModel(harness, roleMeta, localConfig = readUserConfig()) {
  const adapterCfg = localConfig?.adapters?.[harness];
  const profiles = adapterCfg && typeof adapterCfg === "object" && adapterCfg.profiles ? adapterCfg.profiles : {};
  const desiredProfile = roleMeta?.modelProfile || "balanced";
  if (typeof profiles[desiredProfile] === "string" && profiles[desiredProfile].trim()) {
    return {
      harness,
      role: roleMeta?.id || null,
      profile: desiredProfile,
      model: profiles[desiredProfile].trim(),
      source: "local-config-profile"
    };
  }
  if (typeof profiles.default === "string" && profiles.default.trim()) {
    return {
      harness,
      role: roleMeta?.id || null,
      profile: desiredProfile,
      model: profiles.default.trim(),
      source: "local-config-default"
    };
  }
  return {
    harness,
    role: roleMeta?.id || null,
    profile: desiredProfile,
    model: null,
    source: "none"
  };
}

// src/soul.mjs
import {
  existsSync as existsSync4,
  mkdirSync as mkdirSync3,
  readFileSync as readFileSync4,
  realpathSync,
  statSync as statSync3,
  unlinkSync as unlinkSync2
} from "node:fs";
import { basename as basename2, dirname as dirname2, join as join6, normalize, resolve as resolve4 } from "node:path";

// src/cli-shared.mjs
import { readFileSync as readFileSync3, statSync as statSync2 } from "node:fs";
import { resolve as resolve3 } from "node:path";
var STRICT_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
var TEXT_INPUT_SPECS = Object.freeze({
  master: Object.freeze({
    "init-project": Object.freeze([
      Object.freeze({ key: "goal", required: false })
    ]),
    "export-preset": Object.freeze([
      Object.freeze({ key: "description", required: false })
    ]),
    "create-task": Object.freeze([
      Object.freeze({ key: "description", required: false })
    ]),
    "add-directive": Object.freeze([
      Object.freeze({ key: "text", required: true })
    ]),
    "approve-stage": Object.freeze([
      Object.freeze({ key: "confirmation", required: true }),
      Object.freeze({ key: "comment", required: false })
    ]),
    "reject-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true }),
      Object.freeze({ key: "confirmation", required: false })
    ]),
    "deactivate-task": Object.freeze([
      Object.freeze({ key: "reason", required: false })
    ]),
    "pause-runner": Object.freeze([
      Object.freeze({ key: "reason", required: false })
    ]),
    "set-role-model": Object.freeze([
      Object.freeze({ key: "reason", required: false })
    ]),
    "set-soul": Object.freeze([
      Object.freeze({ key: "from", required: false })
    ]),
    "set-preferences": Object.freeze([
      Object.freeze({ key: "from", required: false })
    ])
  }),
  worker: Object.freeze({
    "create-task": Object.freeze([
      Object.freeze({ key: "description", required: false })
    ]),
    "approve-stage": Object.freeze([
      Object.freeze({ key: "comment", required: false })
    ]),
    "reject-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true })
    ])
  })
});
var TEXT_INPUT_CANDIDATE_KEYS = /* @__PURE__ */ new Set([
  "goal",
  "description",
  "text",
  "confirmation",
  "comment",
  "reason",
  "from"
]);
function isTextCandidateKey(key) {
  if (TEXT_INPUT_CANDIDATE_KEYS.has(key)) return true;
  if (key.endsWith("-file")) {
    return TEXT_INPUT_CANDIDATE_KEYS.has(key.slice(0, -5));
  }
  return false;
}
function makeTextInputError(code6, message2, details) {
  const err = new Error(message2);
  err.code = code6;
  if (details !== void 0) err.details = details;
  return err;
}
function decodeStrictUtf8(bytes, sourceLabel = "input") {
  try {
    return STRICT_UTF8_DECODER.decode(bytes);
  } catch (cause) {
    throw makeTextInputError(
      "INVALID_UTF8",
      `Failed to decode ${sourceLabel} as strict UTF-8: ${cause.message}`,
      { source: sourceLabel }
    );
  }
}
function planTextInputs(cli, command, flags) {
  const cliTable = TEXT_INPUT_SPECS[cli];
  if (!cliTable || !command) return [];
  if (cli === "master" && command === "set-soul" && Object.prototype.hasOwnProperty.call(flags, "text") && flags.text !== void 0) {
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      "set-soul: --text was removed; use --from <file|-> (- reads stdin).",
      { command, flag: "--text" }
    );
  }
  if (cli === "master" && command === "set-soul" && Object.prototype.hasOwnProperty.call(flags, "text-file") && flags["text-file"] !== void 0) {
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      "set-soul: --text-file is not supported; use --from <file|-> (- reads stdin).",
      { command, flag: "--text-file" }
    );
  }
  const specs = cliTable[command];
  if (!specs) return [];
  const plan = [];
  for (const spec of specs) {
    const aliasKey = `${spec.key}-file`;
    if (Object.prototype.hasOwnProperty.call(flags, aliasKey) && flags[aliasKey] !== void 0) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${aliasKey} is not supported; use --${spec.key} <file|-> (- reads stdin).`,
        { command, flag: `--${aliasKey}` }
      );
    }
    const raw = flags[spec.key];
    if (raw === void 0) {
      if (spec.required) {
        throw makeTextInputError(
          "INVALID_TEXT_INPUT",
          `${command} requires --${spec.key} <file|-> (- reads stdin).`,
          { command, flag: `--${spec.key}` }
        );
      }
      continue;
    }
    if (Array.isArray(raw)) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} cannot be specified more than once; expected a single <file|->.`,
        { command, flag: `--${spec.key}` }
      );
    }
    if (typeof raw === "boolean") {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} requires a value; expected <file|-> (- reads stdin).`,
        { command, flag: `--${spec.key}` }
      );
    }
    const source = String(raw);
    if (source.length === 0 || !source.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} cannot be empty; expected <file|-> (- reads stdin).`,
        { command, flag: `--${spec.key}` }
      );
    }
    plan.push({
      command,
      key: spec.key,
      source,
      required: spec.required
    });
  }
  const stdinItems = plan.filter((item) => item.source === "-");
  if (stdinItems.length > 1) {
    const conflicting = stdinItems.map((item) => `--${item.key}`);
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      `${command}: Only one stdin (-) allowed: ${conflicting.join(", ")}.`,
      { command, flags: conflicting }
    );
  }
  return plan;
}
function describeNonRegularFile(stat) {
  if (stat.isDirectory()) return "a directory";
  if (stat.isFIFO()) return "a FIFO/pipe";
  if (stat.isSocket()) return "a socket";
  if (stat.isCharacterDevice()) return "a character device";
  if (stat.isBlockDevice()) return "a block device";
  return "a non-regular file";
}
async function readStdinBytes(stdin) {
  const chunks = [];
  for await (const chunk of stdin) {
    if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk);
    } else if (chunk instanceof Uint8Array) {
      chunks.push(
        Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
      );
    } else {
      chunks.push(Buffer.from(String(chunk), "utf8"));
    }
  }
  return Buffer.concat(chunks);
}
async function readTextInputs(plan, {
  stdin = process.stdin,
  cwd = process.cwd(),
  statSyncFn = statSync2,
  readFileSyncFn = readFileSync3
} = {}) {
  const result = {};
  if (!plan || plan.length === 0) return result;
  const fileItems = plan.filter((item) => item.source !== "-");
  const stdinItems = plan.filter((item) => item.source === "-");
  if (stdinItems.length > 1) {
    const conflicting = stdinItems.map((item) => `--${item.key}`);
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      `${stdinItems[0].command}: Only one stdin (-) allowed: ${conflicting.join(", ")}.`,
      { command: stdinItems[0].command, flags: conflicting }
    );
  }
  for (const item of fileItems) {
    const resolvedPath = resolve3(cwd, item.source);
    let stat;
    try {
      stat = statSyncFn(resolvedPath);
    } catch (cause) {
      const code6 = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code6,
        `${item.command}: --${item.key} failed to access "${item.source}" (${resolvedPath}): ${cause.message}; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source }
      );
    }
    if (!stat.isFile()) {
      const kind = describeNonRegularFile(stat);
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} path "${item.source}" (${resolvedPath}) is ${kind}, not a regular file; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source }
      );
    }
    let bytes;
    try {
      bytes = readFileSyncFn(resolvedPath);
    } catch (cause) {
      const code6 = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code6,
        `${item.command}: --${item.key} failed to read "${item.source}" (${resolvedPath}): ${cause.message}; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source }
      );
    }
    const decoded = decodeStrictUtf8(
      bytes,
      `${item.command} --${item.key} file "${item.source}"`
    );
    if (item.required && !decoded.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} from "${item.source}" cannot be empty or whitespace-only.`,
        { command: item.command, flag: `--${item.key}`, path: item.source }
      );
    }
    result[item.key] = decoded;
  }
  if (stdinItems.length === 1) {
    const item = stdinItems[0];
    let bytes;
    try {
      bytes = await readStdinBytes(stdin);
    } catch (cause) {
      const code6 = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code6,
        `${item.command}: --${item.key} failed to read stdin (-): ${cause.message}.`,
        { command: item.command, flag: `--${item.key}`, source: "stdin" }
      );
    }
    const decoded = decodeStrictUtf8(
      bytes,
      `${item.command} --${item.key} stdin (-)`
    );
    if (item.required && !decoded.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} from stdin (-) cannot be empty or whitespace-only.`,
        { command: item.command, flag: `--${item.key}`, source: "stdin" }
      );
    }
    result[item.key] = decoded;
  }
  return result;
}
function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        setFlag(flags, key, val);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== void 0 && (!next.startsWith("-") || next === "-" && isTextCandidateKey(key))) {
          setFlag(flags, key, next);
          i += 1;
        } else {
          setFlag(flags, key, true);
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else {
      positionals.push(arg);
    }
  }
  return { command: positionals[0] || null, args: positionals.slice(1), flags };
}
function setFlag(flags, key, val) {
  if (flags[key] === void 0) {
    flags[key] = val;
  } else if (Array.isArray(flags[key])) {
    flags[key].push(val);
  } else {
    flags[key] = [flags[key], val];
  }
}
function getFlagArray(flags, key) {
  const v = flags[key];
  if (v === void 0 || v === false || v === true) return [];
  const list = Array.isArray(v) ? v : [v];
  const out = [];
  for (const item of list) {
    for (const part of String(item).split(",")) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
}
function getFlagString(flags, key, fallback = null) {
  const v = flags[key];
  if (v === void 0 || v === false || v === true) return fallback;
  return Array.isArray(v) ? String(v[v.length - 1]) : String(v);
}
function getFlagInt(flags, key, fallback = null) {
  const raw = getFlagString(flags, key, null);
  if (raw === null) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Flag --${key} must be an integer, got "${raw}".`);
  }
  return parsed;
}
function getFlagBool(flags, key, fallback = false) {
  const v = flags[key];
  if (v === void 0) return fallback;
  if (typeof v === "boolean") return v;
  const raw = Array.isArray(v) ? v[v.length - 1] : v;
  if (typeof raw === "boolean") return raw;
  const lower = String(raw).trim().toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  throw new Error(
    `Flag --${key} must be a boolean (true/false), got "${raw}".`
  );
}
function printOutput(flags, payload, humanFormatter) {
  if (flags.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else if (humanFormatter) {
    console.log(humanFormatter(payload));
  } else {
    console.log(JSON.stringify(payload, null, 2));
  }
}
function handleCliError(flags, err) {
  const code6 = err?.code || "ERROR";
  const message2 = err?.message || String(err);
  if (flags?.json) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          code: code6,
          error: message2,
          ...err?.details ? { details: err.details } : {}
        },
        null,
        2
      )
    );
  } else {
    console.error(`[${code6}] ${message2}`);
    if (err?.details) {
      console.error(JSON.stringify(err.details, null, 2));
    }
  }
  process.exit(1);
}

// src/interaction-files.mjs
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  renameSync as renameSync2,
  unlinkSync,
  writeFileSync as writeFileSync2
} from "node:fs";
import { basename, dirname, join as join5 } from "node:path";
function pathComparisonKey(path) {
  return process.platform === "win32" ? path.toLowerCase() : path;
}
function lstatIfPresent(path) {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}
function atomicWriteInteractionFile(target, content, { restrictOwner, enforceMode = false }) {
  const tmp = join5(dirname(target), `.${basename(target)}.tmp-${randomUUID()}`);
  let fd;
  let created = false;
  try {
    fd = openSync(tmp, "wx", restrictOwner ? 384 : 420);
    created = true;
    writeFileSync2(fd, content, "utf8");
    fsyncSync(fd);
    const writtenFd = fd;
    fd = void 0;
    closeSync(writtenFd);
    if (enforceMode) {
      try {
        chmodSync(tmp, 384);
      } catch {
      }
    }
    renameSync2(tmp, target);
  } catch (error) {
    if (fd !== void 0) {
      try {
        closeSync(fd);
      } catch {
      }
    }
    if (created) {
      try {
        unlinkSync(tmp);
      } catch {
      }
    }
    throw error;
  }
}

// src/soul.mjs
var SOUL_FILENAME = "soul.md";
var SOUL_MODES = ["extend", "replace"];
var SOUL_MODE_PREFIX = "<!-- silvermoon-soul-mode:";
var SOUL_MODE_HEADER_RE = /^<!-- silvermoon-soul-mode: (extend|replace) -->$/;
function makeSoulError(code6, message2) {
  const err = new Error(message2);
  err.code = code6;
  return err;
}
function assertValidSoulMode(mode) {
  if (mode !== void 0 && !SOUL_MODES.includes(mode)) {
    throw makeSoulError(
      "INVALID_SOUL_MODE",
      `Invalid soul mode "${mode}". Allowed: ${SOUL_MODES.join(", ")}.`
    );
  }
}
function readStrictUtf8File(filePath) {
  const bytes = readFileSync4(filePath);
  return decodeStrictUtf8(bytes, `Soul file ${filePath}`);
}
function getUserSoulPath() {
  return join6(getSilvermoonHome(), SOUL_FILENAME);
}
function getProjectSoulPath(ledgerDir) {
  if (!ledgerDir || !String(ledgerDir).trim()) {
    throw makeSoulError(
      "SOUL_LEDGER_REQUIRED",
      "Project soul path requires a non-empty ledgerDir."
    );
  }
  return join6(resolve4(ledgerDir), SOUL_FILENAME);
}
function normalizeLineEndings(raw) {
  return String(raw).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}
function canonicalPathForComparison(filePath) {
  const abs = resolve4(filePath);
  try {
    return pathComparisonKey(realpathSync(abs));
  } catch {
    const parent = dirname2(abs);
    const base6 = basename2(abs);
    try {
      const rpParent = realpathSync(parent);
      const combined = join6(rpParent, base6);
      return pathComparisonKey(combined);
    } catch {
      const norm = normalize(abs);
      return pathComparisonKey(norm);
    }
  }
}
function assertNotSameSoulFile(userPath, projectPath) {
  if (canonicalPathForComparison(userPath) === canonicalPathForComparison(projectPath)) {
    throw makeSoulError(
      "SOUL_PATH_CONFLICT",
      `User soul path and project soul path resolve to the same file: ${userPath}`
    );
  }
}
function assertNotSymlinkIfExists(filePath) {
  const st = lstatIfPresent(filePath);
  if (!st) return null;
  if (st.isSymbolicLink()) {
    throw makeSoulError(
      "SOUL_SYMLINK_FORBIDDEN",
      `Soul file must not be a symbolic link: ${filePath}`
    );
  }
  if (!st.isFile()) {
    throw makeSoulError(
      "SOUL_NOT_A_FILE",
      `Soul path must be a regular file: ${filePath}`
    );
  }
  return st;
}
function assertInitializedProjectLedger(ledgerDir) {
  const absLedger = resolve4(ledgerDir);
  const eventsDir = join6(absLedger, "events");
  if (!existsSync4(eventsDir) || !statSync3(eventsDir).isDirectory()) {
    throw makeSoulError(
      "LEDGER_NOT_INITIALIZED",
      `Project ledger not initialized (missing ${eventsDir}).`
    );
  }
}
function readUserSoulFile(filePath) {
  const st = assertNotSymlinkIfExists(filePath);
  if (!st) {
    return { path: filePath, present: false, body: "" };
  }
  const raw = readStrictUtf8File(filePath);
  const body = normalizeLineEndings(raw).trim();
  return { path: filePath, present: true, body };
}
function parseProjectSoulContent(raw, filePath) {
  const normalized = normalizeLineEndings(raw);
  const nlIdx = normalized.indexOf("\n");
  const firstLine2 = nlIdx === -1 ? normalized : normalized.slice(0, nlIdx);
  const rest = nlIdx === -1 ? "" : normalized.slice(nlIdx + 1);
  if (firstLine2.startsWith(SOUL_MODE_PREFIX)) {
    const match = SOUL_MODE_HEADER_RE.exec(firstLine2);
    if (!match) {
      throw makeSoulError(
        "INVALID_SOUL_HEADER",
        `Invalid soul mode header in ${filePath}. Expected "<!-- silvermoon-soul-mode: extend -->" or "<!-- silvermoon-soul-mode: replace -->" on the first line (or use --clear to remove the file).`
      );
    }
    return { mode: match[1], body: rest.trim() };
  }
  return { mode: "extend", body: normalized.trim() };
}
function readProjectSoulFile(filePath) {
  const st = assertNotSymlinkIfExists(filePath);
  if (!st) {
    return { path: filePath, present: false, mode: "extend", body: "" };
  }
  const raw = readStrictUtf8File(filePath);
  const { mode, body } = parseProjectSoulContent(raw, filePath);
  return { path: filePath, present: true, mode, body };
}
function atomicWriteSoulFile(targetPath, content, { restrictOwner = false } = {}) {
  assertNotSymlinkIfExists(targetPath);
  atomicWriteInteractionFile(targetPath, content, {
    restrictOwner,
    enforceMode: restrictOwner
  });
}
function removeSoulFileIfExists(targetPath) {
  const st = assertNotSymlinkIfExists(targetPath);
  if (!st) return;
  try {
    unlinkSync2(targetPath);
  } catch (err) {
    if (err && err.code === "ENOENT") return;
    throw err;
  }
}
function resolveSoul({ ledgerDir = null } = {}) {
  const userPath = getUserSoulPath();
  const projectPath = ledgerDir ? getProjectSoulPath(ledgerDir) : null;
  if (projectPath) {
    assertNotSameSoulFile(userPath, projectPath);
  }
  const userFile = readUserSoulFile(userPath);
  const projectFile = projectPath ? readProjectSoulFile(projectPath) : null;
  const hasUserBody = userFile.body.length > 0;
  const hasProjectBody = Boolean(projectFile && projectFile.body.length > 0);
  const mode = projectFile ? projectFile.mode : "extend";
  let effective = "";
  let sources = [];
  if (hasUserBody && hasProjectBody) {
    if (mode === "replace") {
      effective = projectFile.body;
      sources = ["project"];
    } else {
      effective = `${userFile.body}

${projectFile.body}`;
      sources = ["user", "project"];
    }
  } else if (hasUserBody) {
    effective = userFile.body;
    sources = ["user"];
  } else if (hasProjectBody) {
    effective = projectFile.body;
    sources = ["project"];
  }
  return {
    user: {
      path: userFile.path,
      present: userFile.present,
      active: hasUserBody
    },
    project: projectFile ? {
      path: projectFile.path,
      present: projectFile.present,
      active: hasProjectBody
    } : null,
    mode,
    sources,
    active: sources.length > 0,
    effective
  };
}
function setSoul({
  scope = "user",
  ledgerDir = null,
  text = void 0,
  mode = void 0,
  clear = false
} = {}) {
  if (scope !== "user" && scope !== "project") {
    throw makeSoulError(
      "INVALID_SOUL_SCOPE",
      `Invalid soul scope "${scope}". Allowed: user, project.`
    );
  }
  if (scope === "user") {
    if (mode !== void 0) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--mode is only supported for project scope."
      );
    }
    if (ledgerDir) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--ledger/--project cannot be used with --scope user."
      );
    }
  } else {
    if (!ledgerDir) {
      throw makeSoulError(
        "SOUL_LEDGER_REQUIRED",
        "Project scope requires --ledger <dir> or --project <slug>."
      );
    }
    assertInitializedProjectLedger(ledgerDir);
    assertValidSoulMode(mode);
  }
  const userPath = getUserSoulPath();
  const targetPath = scope === "user" ? userPath : getProjectSoulPath(ledgerDir);
  if (scope === "project") {
    assertNotSameSoulFile(userPath, targetPath);
  }
  if (clear) {
    if (text !== void 0 || mode !== void 0) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--clear cannot be combined with --from or --mode."
      );
    }
    removeSoulFileIfExists(targetPath);
    return {
      scope,
      path: targetPath,
      cleared: true,
      mode: null
    };
  }
  if (text === void 0 && mode === void 0) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "Specify --from <file|->, --mode <extend|replace> (project only), or --clear."
    );
  }
  if (text !== void 0) {
    if (typeof text !== "string") {
      throw makeSoulError("INVALID_SOUL_TEXT", "Soul text must be a string.");
    }
    const body = normalizeLineEndings(text).trim();
    if (!body) {
      removeSoulFileIfExists(targetPath);
      return {
        scope,
        path: targetPath,
        cleared: true,
        mode: null
      };
    }
    if (scope === "user") {
      mkdirSync3(dirname2(targetPath), { recursive: true });
      atomicWriteSoulFile(targetPath, `${body}
`, { restrictOwner: true });
      return {
        scope: "user",
        path: targetPath,
        cleared: false,
        mode: null
      };
    }
    let finalMode = mode;
    if (finalMode === void 0) {
      const existing2 = readProjectSoulFile(targetPath);
      finalMode = existing2.present ? existing2.mode : "extend";
    }
    const formatted2 = `<!-- silvermoon-soul-mode: ${finalMode} -->
${body}
`;
    atomicWriteSoulFile(targetPath, formatted2, { restrictOwner: false });
    return {
      scope: "project",
      path: targetPath,
      cleared: false,
      mode: finalMode
    };
  }
  const existing = readProjectSoulFile(targetPath);
  if (!existing.present || !existing.body) {
    throw makeSoulError(
      "SOUL_EMPTY_FOR_MODE",
      "Cannot update project soul mode because no non-empty project soul exists. Provide --from <file|-> alongside --mode."
    );
  }
  const formatted = `<!-- silvermoon-soul-mode: ${mode} -->
${existing.body}
`;
  atomicWriteSoulFile(targetPath, formatted, { restrictOwner: false });
  return {
    scope: "project",
    path: targetPath,
    cleared: false,
    mode
  };
}

// src/preferences.mjs
import { mkdirSync as mkdirSync5, readFileSync as readFileSync6, realpathSync as realpathSync2, unlinkSync as unlinkSync4 } from "node:fs";
import { join as join8, resolve as resolve6 } from "node:path";

// src/events.mjs
import { createHash, randomUUID as randomUUID2 } from "node:crypto";
import { spawn } from "node:child_process";
import {
  closeSync as closeSync2,
  existsSync as existsSync5,
  fsyncSync as fsyncSync2,
  mkdirSync as mkdirSync4,
  openSync as openSync2,
  readdirSync as readdirSync3,
  readFileSync as readFileSync5,
  renameSync as renameSync3,
  rmSync as rmSync2,
  unlinkSync as unlinkSync3,
  writeFileSync as writeFileSync3
} from "node:fs";
import net from "node:net";
import { join as join7, normalize as normalize2, resolve as resolve5 } from "node:path";

// src/tower.mjs
var EVENT_SCHEMA_VERSION = 1;
var SNAPSHOT_SCHEMA_VERSION = 1;
var KNOWN_EVENT_TYPES = /* @__PURE__ */ new Set([
  "project.initialized",
  "preset.imported",
  "role.defined",
  "role.retired",
  "role.model.set",
  "template.defined",
  "wiki.updated",
  "task.created",
  "task.tower.set",
  "task.workspace.set",
  "task.activated",
  "task.deactivated",
  "task.tower.configured",
  "task.stage.approvers.set",
  "task.stage.inserted",
  "task.stage.updated",
  "stage.proposed",
  "stage.approved",
  "stage.rejected",
  "directive.added",
  "runner.paused",
  "runner.resumed"
]);
function compareTaskIds(a, b) {
  const na = Number.parseInt(String(a), 10);
  const nb = Number.parseInt(String(b), 10);
  if (Number.isFinite(na) && Number.isFinite(nb) && String(na) === String(a) && String(nb) === String(b)) {
    return na - nb;
  }
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
function cloneJson(value) {
  return value === void 0 ? void 0 : JSON.parse(JSON.stringify(value));
}
function buildStageStateFromSpec(specStage) {
  return {
    stageId: specStage.id,
    label: specStage.label,
    deliverable: specStage.deliverable,
    proposer: specStage.proposer,
    approvers: [...specStage.approvers || []],
    allowSelfReview: Boolean(specStage.allowSelfReview),
    skipped: Boolean(specStage.skipped),
    waitForChildren: Boolean(specStage.waitForChildren),
    propose: cloneJson(specStage.propose),
    review: cloneJson(specStage.review),
    contractRevision: 1,
    approvalPolicyRevision: 1,
    currentProposalId: null,
    currentConsensusId: null,
    consensusPolicyRevision: null,
    proposals: [],
    reviews: []
  };
}
function buildTowerFromPayload(towerSpec, origin, assetReferences) {
  if (!towerSpec || !Array.isArray(towerSpec.stages)) return null;
  return {
    origin: cloneJson(origin || { kind: "custom" }),
    assetReferences: cloneJson(assetReferences || []),
    stages: towerSpec.stages.map((s) => buildStageStateFromSpec(s))
  };
}
function getEffectiveWaitStageIndex(task) {
  if (!task?.tower?.stages?.length) return -1;
  const stages = task.tower.stages;
  for (let i = 0; i < stages.length; i += 1) {
    if (!stages[i].skipped && stages[i].waitForChildren) {
      return i;
    }
  }
  for (let i = stages.length - 1; i >= 0; i -= 1) {
    if (!stages[i].skipped) {
      return i;
    }
  }
  return -1;
}
function getNearestActiveUpstreamConsensusId(task, stageIndex) {
  if (!task?.tower?.stages) return null;
  for (let i = stageIndex - 1; i >= 0; i -= 1) {
    const prev = task.tower.stages[i];
    if (!prev.skipped) {
      return prev.currentConsensusId ?? null;
    }
  }
  return null;
}
function isStageConsensusValid(task, stageIndex) {
  const stage = task?.tower?.stages?.[stageIndex];
  if (!stage || stage.skipped) return false;
  if (stage.currentProposalId === null || stage.currentConsensusId === null) {
    return false;
  }
  const proposal = stage.proposals.find(
    (p) => p.proposalId === stage.currentProposalId
  );
  if (!proposal) return false;
  if (proposal.contractRevision !== stage.contractRevision) return false;
  const expectedUpstream = getNearestActiveUpstreamConsensusId(
    task,
    stageIndex
  );
  if (proposal.upstreamConsensusId !== expectedUpstream) return false;
  if (stage.consensusPolicyRevision !== stage.approvalPolicyRevision) {
    return false;
  }
  const proposalReviews = stage.reviews.filter(
    (r) => r.proposalId === proposal.proposalId
  );
  if (proposalReviews.some((r) => r.decision === "rejected")) {
    return false;
  }
  for (const approver of stage.approvers) {
    const approved = proposalReviews.some(
      (r) => r.approver === approver && r.decision === "approved"
    );
    if (!approved) return false;
  }
  return true;
}
function invalidateStagesFrom(task, startIndex) {
  if (!task?.tower?.stages) return;
  for (let i = startIndex; i < task.tower.stages.length; i += 1) {
    const s = task.tower.stages[i];
    s.currentProposalId = null;
    s.currentConsensusId = null;
    s.consensusPolicyRevision = null;
  }
}
function getBlockingChildren(rawState, taskId) {
  const children = [];
  for (const t of rawState.tasks.values()) {
    if (t.parentId === taskId && t.blocksParent) {
      children.push(t);
    }
  }
  children.sort((a, b) => compareTaskIds(a.id, b.id));
  return children;
}
function areAllBlockingChildrenCompleted(rawState, taskId) {
  for (const child of getBlockingChildren(rawState, taskId)) {
    if (child.status !== "completed") return false;
  }
  return true;
}
function recomputeTaskCompletion(rawState, task) {
  if (task.status === "backlog" || !task.tower) {
    return;
  }
  const stages = task.tower.stages;
  let hasActive = false;
  let allConsensus = true;
  for (let i = 0; i < stages.length; i += 1) {
    if (stages[i].skipped) continue;
    hasActive = true;
    if (!isStageConsensusValid(task, i)) {
      allConsensus = false;
      break;
    }
  }
  if (hasActive && allConsensus && areAllBlockingChildrenCompleted(rawState, task.id)) {
    task.status = "completed";
  } else if (task.status === "completed") {
    task.status = "active";
  }
}
function propagateBlockingChildChange(rawState, childTask, { invalidateGate }) {
  let cur = childTask;
  const visited = /* @__PURE__ */ new Set([cur.id]);
  while (cur && cur.parentId && cur.blocksParent) {
    const parent = rawState.tasks.get(cur.parentId);
    if (!parent || visited.has(parent.id)) break;
    visited.add(parent.id);
    parent.dispatchEpoch += 1;
    if (invalidateGate && parent.tower) {
      const gateIdx = getEffectiveWaitStageIndex(parent);
      if (gateIdx >= 0) {
        invalidateStagesFrom(parent, gateIdx);
      }
      if (parent.status === "completed") {
        parent.status = "active";
      }
    }
    cur = parent;
  }
}
function finalizeTaskStateTransition(rawState, task, wasCompleted) {
  recomputeTaskCompletion(rawState, task);
  const isCompletedNow = task.status === "completed";
  if (task.parentId && task.blocksParent) {
    if (wasCompleted && !isCompletedNow) {
      propagateBlockingChildChange(rawState, task, { invalidateGate: true });
    } else if (!wasCompleted && isCompletedNow) {
      propagateBlockingChildChange(rawState, task, { invalidateGate: false });
    }
  }
}
function handleGateMigration(rawState, task, prevGateStageId, earliestAffected) {
  const nextGateIdx = getEffectiveWaitStageIndex(task);
  const nextGateStageId = nextGateIdx >= 0 ? task.tower.stages[nextGateIdx].stageId : null;
  if (nextGateStageId !== prevGateStageId && nextGateIdx >= 0) {
    const newGateStage = task.tower.stages[nextGateIdx];
    const hasIncompleteChildren = !areAllBlockingChildrenCompleted(
      rawState,
      task.id
    );
    if (hasIncompleteChildren || newGateStage.currentProposalId !== null || newGateStage.currentConsensusId !== null) {
      return Math.min(earliestAffected, nextGateIdx);
    }
  }
  return earliestAffected;
}
function recordDirectiveAck(rawState, taskId, role, ackDirectiveSeq) {
  if (!taskId || !role || !Number.isInteger(ackDirectiveSeq) || ackDirectiveSeq <= 0) {
    return;
  }
  const key = `${taskId}:${role}`;
  const prev = rawState.directiveWatermarks.get(key) || 0;
  if (ackDirectiveSeq > prev) {
    rawState.directiveWatermarks.set(key, ackDirectiveSeq);
  }
}
function createEmptyRawState() {
  return {
    project: null,
    presets: /* @__PURE__ */ new Map(),
    roles: /* @__PURE__ */ new Map(),
    roleModels: {},
    templates: /* @__PURE__ */ new Map(),
    wiki: { cid: null, updatedAt: null, updatedBy: null, summary: null },
    tasks: /* @__PURE__ */ new Map(),
    directives: /* @__PURE__ */ new Map(),
    directiveWatermarks: /* @__PURE__ */ new Map(),
    runner: { paused: false, reason: null, updatedAt: null },
    nextTaskSeq: 1,
    latestSeq: 0,
    eventCount: 0
  };
}
function applyEventToRawState(rawState, ev) {
  if (!ev || typeof ev !== "object") {
    throw new Error("Invalid event object.");
  }
  if (!KNOWN_EVENT_TYPES.has(ev.type)) {
    throw new Error(`Unknown event type: "${ev.type}" (seq=${ev.seq}).`);
  }
  if (ev.eventSchemaVersion !== void 0 && ev.eventSchemaVersion !== EVENT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported eventSchemaVersion ${ev.eventSchemaVersion} on seq=${ev.seq} (expected ${EVENT_SCHEMA_VERSION}).`
    );
  }
  const p = ev.payload || {};
  rawState.latestSeq = ev.seq;
  rawState.eventCount += 1;
  switch (ev.type) {
    case "project.initialized": {
      rawState.project = {
        slug: p.slug,
        goal: p.goal,
        createdAt: ev.ts
      };
      if (p.wikiCid) {
        rawState.wiki = {
          cid: p.wikiCid,
          updatedAt: ev.ts,
          updatedBy: ev.actor,
          summary: "Initial project wiki"
        };
      }
      break;
    }
    case "preset.imported": {
      rawState.presets.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        sourceCid: p.sourceCid,
        importedAt: ev.ts,
        roleMappings: cloneJson(p.roleMappings || []),
        templateMappings: cloneJson(p.templateMappings || [])
      });
      for (const r of p.roles || []) {
        rawState.roles.set(r.id, {
          id: r.id,
          title: r.title || r.id,
          summary: r.summary || "",
          modelProfile: r.modelProfile || "balanced",
          cid: r.cid,
          status: "active",
          definedAt: ev.ts,
          retiredAt: null
        });
      }
      for (const t of p.templates || []) {
        rawState.templates.set(t.id, {
          id: t.id,
          title: t.title || t.id,
          description: t.description || "",
          cid: t.cid,
          workspace: cloneJson(t.workspace || { mode: "none" }),
          towerSpec: cloneJson(t.towerSpec),
          definedAt: ev.ts
        });
      }
      break;
    }
    case "role.defined": {
      const existing = rawState.roles.get(p.id);
      rawState.roles.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        summary: p.summary || "",
        modelProfile: p.modelProfile || "balanced",
        cid: p.cid,
        status: existing?.status === "retired" ? "active" : "active",
        definedAt: ev.ts,
        retiredAt: null
      });
      break;
    }
    case "role.retired": {
      const role = rawState.roles.get(p.id);
      if (!role) {
        throw new Error(
          `Cannot retire unknown role "${p.id}" at seq=${ev.seq}.`
        );
      }
      role.status = "retired";
      role.retiredAt = ev.ts;
      break;
    }
    case "role.model.set": {
      if (!rawState.roleModels[p.harness]) {
        rawState.roleModels[p.harness] = {};
      }
      rawState.roleModels[p.harness][p.role] = {
        model: p.model,
        reason: p.reason || null,
        updatedAt: ev.ts,
        actor: ev.actor
      };
      break;
    }
    case "template.defined": {
      rawState.templates.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        description: p.description || "",
        cid: p.cid,
        workspace: cloneJson(p.workspace || { mode: "none" }),
        towerSpec: cloneJson(p.towerSpec),
        definedAt: ev.ts
      });
      break;
    }
    case "wiki.updated": {
      rawState.wiki = {
        cid: p.cid,
        updatedAt: ev.ts,
        updatedBy: ev.actor,
        summary: p.summary || null
      };
      break;
    }
    case "task.created": {
      const id = String(p.id);
      const numericId = Number.parseInt(id, 10);
      if (Number.isFinite(numericId) && numericId >= rawState.nextTaskSeq) {
        rawState.nextTaskSeq = numericId + 1;
      }
      const tower = p.towerSpec ? buildTowerFromPayload(p.towerSpec, p.origin, p.assetReferences) : null;
      const task = {
        id,
        title: p.title,
        kind: p.kind || "task",
        description: p.description || "",
        parentId: p.parentId ? String(p.parentId) : null,
        blocksParent: p.parentId ? p.blocksParent !== false : false,
        dependsOn: Array.isArray(p.dependsOn) ? p.dependsOn.map((d) => String(d)) : [],
        relatedTo: Array.isArray(p.relatedTo) ? p.relatedTo.map((r) => String(r)) : [],
        status: p.status === "active" ? "active" : "backlog",
        tower,
        towerRevision: tower ? 1 : 0,
        dispatchEpoch: 1,
        workspace: cloneJson(p.workspace || { mode: "none" }),
        workspaceRevision: 1,
        createdAt: ev.ts,
        updatedAt: ev.ts
      };
      rawState.tasks.set(id, task);
      if (task.parentId && task.blocksParent) {
        propagateBlockingChildChange(rawState, task, { invalidateGate: true });
      }
      break;
    }
    case "task.tower.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.tower.set.`);
      }
      task.tower = buildTowerFromPayload(
        p.towerSpec,
        p.origin,
        p.assetReferences
      );
      task.towerRevision += 1;
      task.updatedAt = ev.ts;
      break;
    }
    case "task.workspace.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.workspace.set.`);
      }
      task.workspace = cloneJson(p.workspace);
      task.workspaceRevision += 1;
      task.updatedAt = ev.ts;
      break;
    }
    case "task.activated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.activated.`);
      }
      const wasCompleted = task.status === "completed";
      task.status = "active";
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.deactivated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.deactivated.`);
      }
      const wasCompleted = task.status === "completed";
      task.status = "backlog";
      task.dispatchEpoch += 1;
      task.updatedAt = ev.ts;
      if (wasCompleted && task.parentId && task.blocksParent) {
        propagateBlockingChildChange(rawState, task, { invalidateGate: true });
      }
      break;
    }
    case "task.tower.configured": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.tower.configured.`
        );
      }
      const wasCompleted = task.status === "completed";
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId = prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;
      const skipSet = new Set(p.skip || []);
      const enableSet = new Set(p.enable || []);
      let earliestAffected = Infinity;
      for (let i = 0; i < task.tower.stages.length; i += 1) {
        const s = task.tower.stages[i];
        if (skipSet.has(s.stageId) && !s.skipped) {
          s.skipped = true;
          earliestAffected = Math.min(earliestAffected, i);
        } else if (enableSet.has(s.stageId) && s.skipped) {
          s.skipped = false;
          earliestAffected = Math.min(earliestAffected, i);
        }
      }
      task.towerRevision += 1;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected
      );
      if (earliestAffected < Infinity) {
        invalidateStagesFrom(task, earliestAffected);
      }
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.stage.approvers.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.approvers.set.`
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in task.stage.approvers.set.`
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      stage.approvers = [...p.approvers || []];
      stage.approvalPolicyRevision += 1;
      task.towerRevision += 1;
      if (stage.currentProposalId !== null) {
        const proposalReviews = stage.reviews.filter(
          (r) => r.proposalId === stage.currentProposalId
        );
        const hasRejection = proposalReviews.some(
          (r) => r.decision === "rejected"
        );
        const allApproved = !hasRejection && stage.approvers.every(
          (app) => proposalReviews.some(
            (r) => r.approver === app && r.decision === "approved"
          )
        );
        if (allApproved) {
          stage.currentConsensusId = ev.seq;
          stage.consensusPolicyRevision = stage.approvalPolicyRevision;
        } else {
          stage.currentConsensusId = null;
          stage.consensusPolicyRevision = null;
        }
        invalidateStagesFrom(task, idx + 1);
      } else {
        stage.currentConsensusId = null;
        stage.consensusPolicyRevision = null;
      }
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.stage.inserted": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.inserted.`
        );
      }
      const wasCompleted = task.status === "completed";
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId = prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;
      const newStage = buildStageStateFromSpec(p.stage);
      const insertIdx = Math.max(
        0,
        Math.min(p.index ?? task.tower.stages.length, task.tower.stages.length)
      );
      task.tower.stages.splice(insertIdx, 0, newStage);
      if (Array.isArray(p.assetReferences) && p.assetReferences.length > 0) {
        const existing = new Set(
          task.tower.assetReferences.map((a) => `${a.sourceCid}:${a.path}`)
        );
        for (const ref of p.assetReferences) {
          const key = `${ref.sourceCid}:${ref.path}`;
          if (!existing.has(key)) {
            existing.add(key);
            task.tower.assetReferences.push(cloneJson(ref));
          }
        }
      }
      task.towerRevision += 1;
      let earliestAffected = !newStage.skipped ? insertIdx + 1 : Infinity;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected
      );
      if (earliestAffected < Infinity) {
        invalidateStagesFrom(task, earliestAffected);
      }
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.stage.updated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.updated.`
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in task.stage.updated.`
        );
      }
      const wasCompleted = task.status === "completed";
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId = prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;
      const stage = task.tower.stages[idx];
      const patch = p.stage || {};
      if (patch.label !== void 0) stage.label = patch.label;
      if (patch.deliverable !== void 0)
        stage.deliverable = patch.deliverable;
      if (patch.proposer !== void 0) stage.proposer = patch.proposer;
      if (patch.allowSelfReview !== void 0) {
        stage.allowSelfReview = Boolean(patch.allowSelfReview);
      }
      if (patch.waitForChildren !== void 0) {
        stage.waitForChildren = Boolean(patch.waitForChildren);
      }
      if (patch.propose !== void 0) stage.propose = cloneJson(patch.propose);
      if (patch.review !== void 0) stage.review = cloneJson(patch.review);
      stage.contractRevision += 1;
      task.towerRevision += 1;
      let earliestAffected = idx;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected
      );
      invalidateStagesFrom(task, earliestAffected);
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "stage.proposed": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.proposed.`
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.proposed.`
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      const proposal = {
        proposalId: ev.seq,
        artifactCid: p.artifactCid,
        summary: p.summary || null,
        contractRevision: p.contractRevision ?? stage.contractRevision,
        upstreamConsensusId: p.upstreamConsensusId ?? null,
        dispatchId: p.dispatchId || null,
        proposer: p.proposer || ev.actor,
        seq: ev.seq,
        ts: ev.ts
      };
      stage.proposals.push(proposal);
      stage.currentProposalId = ev.seq;
      if (stage.approvers.length === 0) {
        stage.currentConsensusId = ev.seq;
        stage.consensusPolicyRevision = stage.approvalPolicyRevision;
      } else {
        stage.currentConsensusId = null;
        stage.consensusPolicyRevision = null;
      }
      invalidateStagesFrom(task, idx + 1);
      recordDirectiveAck(
        rawState,
        task.id,
        proposal.proposer,
        p.ackDirectiveSeq
      );
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "stage.approved": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.approved.`
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.approved.`
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      const review = {
        proposalId: p.proposalId,
        approver: p.approver,
        decision: "approved",
        comment: p.comment || null,
        reason: null,
        actor: ev.actor,
        confirmation: p.confirmation || null,
        dispatchId: p.dispatchId || null,
        seq: ev.seq,
        ts: ev.ts
      };
      stage.reviews.push(review);
      if (stage.currentProposalId === p.proposalId) {
        const proposalReviews = stage.reviews.filter(
          (r) => r.proposalId === stage.currentProposalId
        );
        const hasRejection = proposalReviews.some(
          (r) => r.decision === "rejected"
        );
        const allApproved = !hasRejection && stage.approvers.every(
          (app) => proposalReviews.some(
            (r) => r.approver === app && r.decision === "approved"
          )
        );
        if (allApproved) {
          stage.currentConsensusId = ev.seq;
          stage.consensusPolicyRevision = stage.approvalPolicyRevision;
          invalidateStagesFrom(task, idx + 1);
        }
      }
      recordDirectiveAck(rawState, task.id, p.approver, p.ackDirectiveSeq);
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "stage.rejected": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.rejected.`
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.rejected.`
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      stage.reviews.push({
        proposalId: p.proposalId,
        approver: p.approver,
        decision: "rejected",
        comment: null,
        reason: p.reason || "",
        actor: ev.actor,
        confirmation: p.confirmation || null,
        dispatchId: p.dispatchId || null,
        seq: ev.seq,
        ts: ev.ts
      });
      if (stage.currentProposalId === p.proposalId) {
        stage.currentConsensusId = null;
        stage.consensusPolicyRevision = null;
        invalidateStagesFrom(task, idx + 1);
      }
      recordDirectiveAck(rawState, task.id, p.approver, p.ackDirectiveSeq);
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "directive.added": {
      const id = String(p.id || `dir-${ev.seq}`);
      rawState.directives.set(id, {
        id,
        seq: ev.seq,
        scope: p.scope === "project" ? "project" : "task",
        taskId: p.scope === "project" ? null : String(p.taskId),
        role: p.role ? String(p.role) : null,
        text: String(p.text || ""),
        actor: ev.actor,
        ts: ev.ts
      });
      break;
    }
    case "runner.paused": {
      rawState.runner = {
        paused: true,
        reason: p.reason || null,
        updatedAt: ev.ts
      };
      break;
    }
    case "runner.resumed": {
      rawState.runner = {
        paused: false,
        reason: null,
        updatedAt: ev.ts
      };
      break;
    }
    default:
      throw new Error(`Unhandled event type: "${ev.type}".`);
  }
}
function applyEventsToRawState(rawState, events) {
  for (const ev of events) {
    applyEventToRawState(rawState, ev);
  }
  return rawState;
}
function serializeRawState(rawState) {
  const presets = [...rawState.presets.entries()].sort(
    (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  const roles = [...rawState.roles.entries()].sort(
    (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  const templates = [...rawState.templates.entries()].sort(
    (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  const tasks = [...rawState.tasks.entries()].sort(
    (a, b) => compareTaskIds(a[0], b[0])
  );
  const directives = [...rawState.directives.values()].sort(
    (a, b) => a.seq - b.seq
  );
  const directiveWatermarks = [...rawState.directiveWatermarks.entries()].sort(
    (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  return {
    snapshotSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
    seq: rawState.latestSeq,
    eventCount: rawState.eventCount,
    nextTaskSeq: rawState.nextTaskSeq,
    project: cloneJson(rawState.project),
    presets: cloneJson(presets),
    roles: cloneJson(roles),
    roleModels: cloneJson(rawState.roleModels),
    templates: cloneJson(templates),
    wiki: cloneJson(rawState.wiki),
    tasks: cloneJson(tasks),
    directives: cloneJson(directives),
    directiveWatermarks: cloneJson(directiveWatermarks),
    runner: cloneJson(rawState.runner)
  };
}
function deserializeRawState(snapshot) {
  if (!snapshot || snapshot.snapshotSchemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    return null;
  }
  const raw = createEmptyRawState();
  raw.latestSeq = snapshot.seq || 0;
  raw.eventCount = snapshot.eventCount || 0;
  raw.nextTaskSeq = snapshot.nextTaskSeq || 1;
  raw.project = cloneJson(snapshot.project);
  raw.presets = new Map(cloneJson(snapshot.presets || []));
  raw.roles = new Map(cloneJson(snapshot.roles || []));
  raw.roleModels = cloneJson(snapshot.roleModels || {});
  raw.templates = new Map(cloneJson(snapshot.templates || []));
  raw.wiki = cloneJson(
    snapshot.wiki || {
      cid: null,
      updatedAt: null,
      updatedBy: null,
      summary: null
    }
  );
  raw.tasks = new Map(cloneJson(snapshot.tasks || []));
  raw.directives = /* @__PURE__ */ new Map();
  for (const d of cloneJson(snapshot.directives || [])) {
    raw.directives.set(d.id, d);
  }
  raw.directiveWatermarks = new Map(
    cloneJson(snapshot.directiveWatermarks || [])
  );
  raw.runner = cloneJson(
    snapshot.runner || { paused: false, reason: null, updatedAt: null }
  );
  return raw;
}
function getPendingDirectives(state, taskId, role) {
  const key = `${taskId}:${role}`;
  const watermark = state.directiveWatermarks.get(key) || 0;
  const out = [];
  for (const d of state.directives.values()) {
    if (d.seq <= watermark) continue;
    const scopeMatch = d.scope === "project" || d.scope === "task" && d.taskId === String(taskId);
    const roleMatch = !d.role || d.role === role;
    if (scopeMatch && roleMatch) {
      out.push(d);
    }
  }
  out.sort((a, b) => a.seq - b.seq);
  return out;
}
function deriveStageStatus(task, stageIndex) {
  const stage = task.tower.stages[stageIndex];
  if (stage.skipped) return "skipped";
  if (isStageConsensusValid(task, stageIndex)) return "approved";
  if (stage.currentProposalId === null) return "pending";
  const proposalReviews = stage.reviews.filter(
    (r) => r.proposalId === stage.currentProposalId
  );
  if (proposalReviews.some((r) => r.decision === "rejected")) {
    return "rejected";
  }
  return "proposed";
}
function reduceEvents(events, baseSnapshot = null) {
  const raw = (baseSnapshot ? deserializeRawState(baseSnapshot) : null) || createEmptyRawState();
  applyEventsToRawState(raw, events);
  return {
    project: raw.project,
    presets: raw.presets,
    roles: raw.roles,
    roleModels: raw.roleModels,
    templates: raw.templates,
    wiki: raw.wiki,
    tasks: raw.tasks,
    directives: raw.directives,
    directiveWatermarks: raw.directiveWatermarks,
    runner: raw.runner,
    nextTaskSeq: raw.nextTaskSeq,
    latestSeq: raw.latestSeq,
    eventCount: raw.eventCount,
    _raw: raw
  };
}

// src/events.mjs
var EVENTS_DIRNAME = "events";
var SNAPSHOTS_DIRNAME = "snapshots";
var CURRENT_SEGMENT_FILENAME = "current.jsonl";
var LEDGER_LOCK_FILENAME = ".ledger.lock";
var DEFAULT_SEGMENT_SIZE = 500;
var SEALED_SEGMENT_RE = /^(\d+)-(\d+)\.jsonl$/;
var SNAPSHOT_FILE_RE = /^(\d+)\.json$/;
function padSeq(seq) {
  return String(seq).padStart(6, "0");
}
function getEventsDir(ledgerDir) {
  return join7(ledgerDir, EVENTS_DIRNAME);
}
function getCurrentSegmentPath(ledgerDir) {
  return join7(getEventsDir(ledgerDir), CURRENT_SEGMENT_FILENAME);
}
function getSnapshotsDir(ledgerDir) {
  return join7(ledgerDir, SNAPSHOTS_DIRNAME);
}
function getSnapshotPath(ledgerDir, seq) {
  return join7(getSnapshotsDir(ledgerDir), `${padSeq(seq)}.json`);
}
function getLedgerLockPath(ledgerDir) {
  return join7(ledgerDir, LEDGER_LOCK_FILENAME);
}
function isLedgerInitialized(ledgerDir) {
  return existsSync5(getEventsDir(ledgerDir));
}
function assertLedgerInitialized(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync5(eventsDir)) {
    throw new Error(`Project ledger not initialized (missing ${eventsDir}).`);
  }
}
function resolveSegmentSize(explicitSize) {
  if (Number.isInteger(explicitSize) && explicitSize > 0) {
    return explicitSize;
  }
  const envRaw = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
  if (envRaw) {
    const parsed = Number.parseInt(envRaw, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_SEGMENT_SIZE;
}
function parseJsonlFile(filePath) {
  if (!existsSync5(filePath)) return [];
  const raw = readFileSync5(filePath, "utf8");
  const events = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line));
    } catch (err) {
      throw new Error(
        `Invalid JSON on line ${i + 1} of ${filePath}: ${err.message}`,
        { cause: err }
      );
    }
  }
  return events;
}
function listSealedSegments(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync5(eventsDir)) return [];
  const entries = readdirSync3(eventsDir);
  const segments = [];
  for (const file of entries) {
    const match = SEALED_SEGMENT_RE.exec(file);
    if (!match) continue;
    const startSeq = Number.parseInt(match[1], 10);
    const endSeq = Number.parseInt(match[2], 10);
    segments.push({
      file,
      path: join7(eventsDir, file),
      startSeq,
      endSeq
    });
  }
  segments.sort((a, b) => a.startSeq - b.startSeq || a.endSeq - b.endSeq);
  return segments;
}
function atomicWriteSync(targetPath, content) {
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fd = openSync2(tmpPath, "w");
  try {
    writeFileSync3(fd, content, "utf8");
    fsyncSync2(fd);
  } finally {
    closeSync2(fd);
  }
  try {
    renameSync3(tmpPath, targetPath);
  } catch (err) {
    rmSync2(tmpPath, { force: true });
    throw err;
  }
}
function cleanupResidualTempFiles(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync5(eventsDir)) return 0;
  let removed = 0;
  for (const name6 of readdirSync3(eventsDir)) {
    if (name6.includes(".tmp-")) {
      try {
        unlinkSync3(join7(eventsDir, name6));
        removed += 1;
      } catch {
      }
    }
  }
  return removed;
}
function readAllEventsVerified(ledgerDir) {
  assertLedgerInitialized(ledgerDir);
  const maxAttempts = 8;
  let lastError = null;
  let prevErrorMsg = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const sealedBefore = listSealedSegments(ledgerDir);
      const manifestBefore = sealedBefore.map((s) => s.file).join(",");
      const all2 = [];
      let expected = 1;
      for (const seg of sealedBefore) {
        const segEvents = parseJsonlFile(seg.path);
        if (segEvents.length === 0) {
          const err = new Error(`Sealed segment is empty: ${seg.file}`);
          err.code = "EVENT_SEQUENCE_ERROR";
          throw err;
        }
        if (segEvents[0].seq !== seg.startSeq || segEvents[segEvents.length - 1].seq !== seg.endSeq) {
          const err = new Error(
            `Sealed segment ${seg.file} boundary mismatch: actual [${segEvents[0].seq}..${segEvents[segEvents.length - 1].seq}].`
          );
          err.code = "EVENT_SEQUENCE_ERROR";
          throw err;
        }
        for (const ev of segEvents) {
          if (!Number.isInteger(ev.seq) || ev.seq !== expected) {
            const err = new Error(
              `Event sequence integrity violation in ${seg.file}: expected seq=${expected}, got seq=${ev.seq} (type=${ev.type}).`
            );
            err.code = "EVENT_SEQUENCE_ERROR";
            throw err;
          }
          all2.push(ev);
          expected += 1;
        }
      }
      const currentPath = getCurrentSegmentPath(ledgerDir);
      if (existsSync5(currentPath)) {
        const currentEvents = parseJsonlFile(currentPath);
        for (const ev of currentEvents) {
          if (!Number.isInteger(ev.seq) || ev.seq !== expected) {
            const err = new Error(
              `Event sequence integrity violation in current.jsonl: expected seq=${expected}, got seq=${ev.seq} (type=${ev.type}).`
            );
            err.code = "EVENT_SEQUENCE_ERROR";
            throw err;
          }
          all2.push(ev);
          expected += 1;
        }
      }
      const sealedAfter = listSealedSegments(ledgerDir);
      const manifestAfter = sealedAfter.map((s) => s.file).join(",");
      if (manifestBefore !== manifestAfter) {
        if (attempt < maxAttempts - 1) {
          sleepSync(15);
          continue;
        }
        const err = new Error(
          `Concurrent log rotation prevented consistent read after ${maxAttempts} attempts.`
        );
        err.code = "CONCURRENT_ROTATION";
        throw err;
      }
      return all2;
    } catch (err) {
      lastError = err;
      const isTransientRotation = err?.code === "ENOENT" || err?.code === "EVENT_SEQUENCE_ERROR" && attempt < maxAttempts - 1 && prevErrorMsg !== err.message;
      prevErrorMsg = err?.message || null;
      if (isTransientRotation && attempt < maxAttempts - 1) {
        sleepSync(15);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
function readEventsAfter(ledgerDir, afterSeq = 0) {
  const all2 = readAllEventsVerified(ledgerDir);
  if (afterSeq <= 0) return all2;
  return all2.filter((ev) => ev.seq > afterSeq);
}
function readEvents(ledgerDir) {
  return readAllEventsVerified(ledgerDir);
}
function getLatestSeq(ledgerDir) {
  assertLedgerInitialized(ledgerDir);
  const all2 = readAllEventsVerified(ledgerDir);
  return all2.length > 0 ? all2[all2.length - 1].seq : 0;
}
function listSnapshots(ledgerDir) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  if (!existsSync5(snapshotsDir)) return [];
  const entries = readdirSync3(snapshotsDir);
  const snapshots = [];
  for (const file of entries) {
    const match = SNAPSHOT_FILE_RE.exec(file);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    snapshots.push({ file, path: join7(snapshotsDir, file), seq });
  }
  snapshots.sort((a, b) => a.seq - b.seq);
  return snapshots;
}
function readLatestSnapshot(ledgerDir, maxSeq = Infinity) {
  const candidates = listSnapshots(ledgerDir).filter((s) => s.seq <= maxSeq).reverse();
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(readFileSync5(cand.path, "utf8"));
      if (parsed && parsed.snapshotSchemaVersion === SNAPSHOT_SCHEMA_VERSION && parsed.seq === cand.seq) {
        return parsed;
      }
    } catch {
    }
  }
  return null;
}
function writeSnapshot(ledgerDir, rawState) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  mkdirSync4(snapshotsDir, { recursive: true });
  const serialized = serializeRawState(rawState);
  const targetPath = getSnapshotPath(ledgerDir, serialized.seq);
  atomicWriteSync(targetPath, `${JSON.stringify(serialized, null, 2)}
`);
  return targetPath;
}
function loadLedgerState(ledgerDir, { upToSeq } = {}) {
  assertLedgerInitialized(ledgerDir);
  const cap = upToSeq === void 0 ? Infinity : upToSeq;
  const allEvents = readAllEventsVerified(ledgerDir);
  const snapshot = readLatestSnapshot(ledgerDir, cap);
  const minSeq = snapshot ? snapshot.seq : 0;
  const deltaEvents = allEvents.filter((e) => e.seq > minSeq && e.seq <= cap);
  return reduceEvents(deltaEvents, snapshot);
}
function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}
function readLockMeta(lockPath) {
  try {
    const raw = readFileSync5(lockPath, "utf8").trim();
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function sleepAsync(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function getOsLockKeyHash(lockPath) {
  const norm = normalize2(resolve5(lockPath));
  const canonical = process.platform === "win32" ? norm.toLowerCase() : norm;
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}
function tryListenNetLock(listenOptions) {
  return new Promise((resolveAttempt, rejectAttempt) => {
    const server = net.createServer((sock) => sock.destroy());
    const onError = (err) => {
      server.removeListener("listening", onListening);
      try {
        server.close();
      } catch {
      }
      if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
        resolveAttempt(null);
      } else {
        rejectAttempt(err);
      }
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolveAttempt({
        async release() {
          await new Promise((done) => {
            try {
              server.close(() => done());
            } catch {
              done();
            }
          });
        }
      });
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(listenOptions);
  });
}
function resolveFlockPath(lockPath) {
  return `${lockPath}.flock`;
}
function tryPosixFlock(lockPath) {
  const flockFile = resolveFlockPath(lockPath);
  return new Promise((resolveAttempt, rejectAttempt) => {
    const pyScript = `import fcntl, sys
f = open(sys.argv[1], "a+")
try:
    fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(11)
sys.stdout.write("LOCKED\\n")
sys.stdout.flush()
sys.stdin.read()
`;
    const child = spawn("python3", ["-c", pyScript, flockFile], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    let out = "";
    let settled = false;
    const finish = (val, err = null) => {
      if (settled) return;
      settled = true;
      if (err) rejectAttempt(err);
      else resolveAttempt(val);
    };
    child.stdout.on("data", (chunk) => {
      out += String(chunk);
      if (out.includes("LOCKED")) {
        finish({
          async release() {
            await new Promise((done) => {
              child.once("close", () => done());
              try {
                child.stdin.end();
              } catch {
                try {
                  child.kill();
                } catch {
                  done();
                }
              }
            });
          }
        });
      }
    });
    child.on("error", (err) => finish(null, err));
    child.on("close", (code6) => {
      if (code6 === 11) finish(null);
      else
        finish(null, new Error(`POSIX flock helper exited with code ${code6}`));
    });
  });
}
async function acquireOsMutex(lockPath, timeoutMs) {
  const keyHash = getOsLockKeyHash(lockPath);
  const deadline = Date.now() + timeoutMs;
  while (true) {
    let handle;
    if (process.platform === "win32") {
      handle = await tryListenNetLock({
        path: `\\\\.\\pipe\\silvermoon-lock-${keyHash}`,
        exclusive: true
      });
    } else if (process.platform === "linux") {
      handle = await tryListenNetLock({
        path: `\0silvermoon-lock-${keyHash}`,
        exclusive: true
      });
    } else {
      handle = await tryPosixFlock(lockPath);
    }
    if (handle) {
      return handle;
    }
    if (Date.now() > deadline) {
      const lockErr = new Error(
        `Timed out acquiring OS mutex lock: ${lockPath}`
      );
      lockErr.code = "LOCK_TIMEOUT";
      throw lockErr;
    }
    await sleepAsync(15);
  }
}
async function withExclusiveLock(lockPath, fn, { timeoutMs = 15e3, leaseMs = 6e4, renewIntervalMs = 0 } = {}) {
  mkdirSync4(resolve5(lockPath, ".."), { recursive: true });
  const osLock = await acquireOsMutex(lockPath, timeoutMs);
  const ownerToken = randomUUID2();
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  const writeMeta = (renewedAt) => {
    try {
      const payload = JSON.stringify({
        ownerToken,
        pid: process.pid,
        createdAt,
        renewedAt,
        leaseMs
      });
      atomicWriteSync(lockPath, `${payload}
`);
    } catch {
    }
  };
  writeMeta(createdAt);
  let renewTimer = null;
  if (renewIntervalMs > 0) {
    renewTimer = setInterval(() => {
      try {
        const current = readLockMeta(lockPath);
        if (current && current.ownerToken === ownerToken) {
          writeMeta((/* @__PURE__ */ new Date()).toISOString());
        }
      } catch {
      }
    }, renewIntervalMs);
    if (typeof renewTimer.unref === "function") {
      renewTimer.unref();
    }
  }
  try {
    return await fn({ ownerToken });
  } finally {
    if (renewTimer) {
      clearInterval(renewTimer);
    }
    try {
      const current = readLockMeta(lockPath);
      if (current && current.ownerToken === ownerToken) {
        unlinkSync3(lockPath);
      }
    } catch {
    }
    await osLock.release();
  }
}
function sealCurrentSegment(ledgerDir, currentEvents) {
  const startSeq = currentEvents[0].seq;
  const endSeq = currentEvents[currentEvents.length - 1].seq;
  const eventsDir = getEventsDir(ledgerDir);
  const currentPath = getCurrentSegmentPath(ledgerDir);
  const sealedName = `${padSeq(startSeq)}-${padSeq(endSeq)}.jsonl`;
  const sealedPath = join7(eventsDir, sealedName);
  const prevSnap = readLatestSnapshot(ledgerDir, startSeq - 1);
  const rawState = (prevSnap ? deserializeRawState(prevSnap) : null) || createEmptyRawState();
  if (rawState.latestSeq === startSeq - 1) {
    applyEventsToRawState(rawState, currentEvents);
  } else {
    const missing = readEventsAfter(ledgerDir, rawState.latestSeq).filter(
      (e) => e.seq <= endSeq
    );
    applyEventsToRawState(rawState, missing);
  }
  renameSync3(currentPath, sealedPath);
  atomicWriteSync(currentPath, "");
  writeSnapshot(ledgerDir, rawState);
}
async function transact(ledgerDir, fn, { segmentSize, afterCommit = null } = {}) {
  assertLedgerInitialized(ledgerDir);
  const lockPath = getLedgerLockPath(ledgerDir);
  const segSize = resolveSegmentSize(segmentSize);
  return withExclusiveLock(lockPath, async () => {
    cleanupResidualTempFiles(ledgerDir);
    const state = loadLedgerState(ledgerDir);
    const outcome = await fn(state);
    const pending = Array.isArray(outcome?.events) ? outcome.events : [];
    const result = outcome?.result;
    if (pending.length === 0) {
      return { events: [], state, result };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let seq = state.latestSeq;
    const committed = pending.map((ev) => {
      seq += 1;
      return {
        seq,
        eventSchemaVersion: EVENT_SCHEMA_VERSION,
        ts: ev.ts || now,
        type: ev.type,
        actor: ev.actor,
        payload: ev.payload || {}
      };
    });
    const nextRaw = deserializeRawState(serializeRawState(state._raw));
    applyEventsToRawState(nextRaw, committed);
    const currentPath = getCurrentSegmentPath(ledgerDir);
    const existingRaw = existsSync5(currentPath) ? readFileSync5(currentPath, "utf8") : "";
    const lines = committed.map((e) => `${JSON.stringify(e)}
`).join("");
    atomicWriteSync(currentPath, existingRaw + lines);
    const currentEvents = parseJsonlFile(currentPath);
    if (currentEvents.length >= segSize) {
      sealCurrentSegment(ledgerDir, currentEvents);
    }
    const nextState = reduceEvents([], serializeRawState(nextRaw));
    if (typeof afterCommit === "function") {
      await afterCommit({ events: committed, state: nextState, result });
    }
    return { events: committed, state: nextState, result };
  });
}

// src/preferences.mjs
var FILENAME = "preferences.md";
var MODE_PREFIX = "<!-- silvermoon-preferences-mode:";
var modeHeader = (mode) => `${MODE_PREFIX} ${mode} -->`;
function preferencesError(action, layer, code6, hint) {
  return Object.assign(new Error(`${action} ${layer} ${code6}: ${hint}`), {
    code: code6
  });
}
function normalize3(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}
function canonicalDirectory(dir) {
  try {
    return pathComparisonKey(realpathSync2(dir));
  } catch (error) {
    if (error?.code === "ENOENT") return pathComparisonKey(dir);
    throw error;
  }
}
function preferenceLayer(action, layer, dir) {
  const path = join8(dir, FILENAME);
  let stat, canonical;
  try {
    canonical = canonicalDirectory(dir);
    stat = lstatIfPresent(path);
  } catch {
    throw preferencesError(
      action,
      layer,
      "ACCESS_FAILED",
      "Check directory and file permissions."
    );
  }
  if (stat && !stat.isFile()) {
    throw preferencesError(
      action,
      layer,
      "NOT_REGULAR_FILE",
      "Remove the non-regular entry; use a regular file, not a link."
    );
  }
  return { dir, path, stat, canonical, layer };
}
function preferenceLayers(action, ledgerDir) {
  let home;
  try {
    home = getSilvermoonHome();
  } catch {
    throw preferencesError(
      action,
      "user",
      "INVALID_HOME",
      "Set SILVERMOON_HOME to a valid directory."
    );
  }
  if (ledgerDir !== null) {
    try {
      if (typeof ledgerDir !== "string" || !ledgerDir.trim()) throw new Error();
      ledgerDir = resolve6(ledgerDir);
      const [initialization] = readEvents(ledgerDir);
      if (initialization?.type !== "project.initialized" || typeof initialization.payload?.slug !== "string" || !initialization.payload.slug.trim()) {
        throw new Error();
      }
    } catch {
      throw preferencesError(
        action,
        "project",
        "INVALID_PROJECT",
        "Select an initialized project with --ledger or --project."
      );
    }
  }
  const user = preferenceLayer(action, "user", home);
  const project = ledgerDir === null ? null : preferenceLayer(action, "project", ledgerDir);
  if (project && (user.canonical === project.canonical || user.stat && project.stat && user.stat.dev === project.stat.dev && user.stat.ino === project.stat.ino)) {
    throw preferencesError(
      action,
      "project",
      "FILE_CONFLICT",
      "Use distinct directories and independent files for user and project preferences."
    );
  }
  return { user, project };
}
function readLayer(action, { path, stat, layer }) {
  if (!stat) return { body: "", mode: "extend" };
  let bytes;
  try {
    bytes = readFileSync6(path);
  } catch {
    throw preferencesError(
      action,
      layer,
      "READ_FAILED",
      "Check permissions or use --clear to remove the file."
    );
  }
  let text;
  try {
    text = normalize3(decodeStrictUtf8(bytes));
  } catch {
    throw preferencesError(
      action,
      layer,
      "INVALID_UTF8",
      "Save the file as UTF-8 or use --clear."
    );
  }
  const firstLine2 = text.split("\n", 1)[0];
  if (layer === "project" && firstLine2.startsWith(MODE_PREFIX)) {
    const mode = ["extend", "replace"].find(
      (value) => firstLine2 === modeHeader(value)
    );
    if (!mode) {
      throw preferencesError(
        action,
        layer,
        "INVALID_HEADER",
        "Fix the first-line mode header (extend or replace) or use --clear."
      );
    }
    return { body: text.slice(firstLine2.length).trim(), mode };
  }
  return { body: text.trim(), mode: "extend" };
}
function resolvePreferences({ ledgerDir = null } = {}) {
  const action = "show-preferences";
  const { user, project } = preferenceLayers(action, ledgerDir);
  const userContent = readLayer(action, user);
  const projectContent = project ? readLayer(action, project) : null;
  const mode = projectContent?.mode ?? "extend";
  const parts = [
    ...mode !== "replace" && userContent.body ? [["user", userContent.body]] : [],
    ...projectContent?.body ? [["project", projectContent.body]] : []
  ];
  return {
    user: { present: user.stat !== null },
    project: project ? { present: project.stat !== null } : null,
    mode,
    sources: parts.map(([layer]) => layer),
    active: parts.length > 0,
    effective: parts.map(([, body]) => body).join("\n\n")
  };
}
function preparePreferencesUpdate({
  scope,
  ledgerDir = null,
  mode,
  clear = false
}) {
  const action = "set-preferences";
  if (scope !== "user" && scope !== "project") {
    throw preferencesError(
      action,
      "arguments",
      "INVALID_OPTIONS",
      "Specify --scope user or project."
    );
  }
  if (scope === "project" !== (ledgerDir !== null) || mode !== void 0 && (scope !== "project" || clear)) {
    throw preferencesError(
      action,
      scope,
      "INVALID_OPTIONS",
      "Use a project selector and optional --mode only for project writes; --clear takes no mode."
    );
  }
  if (mode !== void 0 && mode !== "extend" && mode !== "replace") {
    throw preferencesError(
      action,
      scope,
      "INVALID_MODE",
      "Use --mode extend or replace."
    );
  }
  const { user, project } = preferenceLayers(action, ledgerDir);
  const target = project ?? user;
  const current = clear ? null : readLayer(action, target);
  return (text) => {
    if (clear ? text !== void 0 : typeof text !== "string") {
      throw preferencesError(
        action,
        scope,
        "INVALID_OPTIONS",
        "Specify --from <file|-> or --clear, not both."
      );
    }
    if (clear) {
      if (target.stat) {
        try {
          unlinkSync4(target.path);
        } catch (error) {
          if (error?.code !== "ENOENT") {
            throw preferencesError(
              action,
              scope,
              "CLEAR_FAILED",
              "Check directory permissions and retry --clear."
            );
          }
        }
      }
      return { scope, cleared: true, mode: null };
    }
    const body = normalize3(text).trim();
    const finalMode = project ? mode ?? current.mode : null;
    if (project && body.startsWith(MODE_PREFIX)) {
      throw preferencesError(
        action,
        scope,
        "INVALID_HEADER",
        "Supply the body only; use --mode to set the header."
      );
    }
    const content = finalMode ? `${modeHeader(finalMode)}
${body ? `${body}
` : ""}` : `${body}
`;
    try {
      if (!project) mkdirSync5(target.dir, { recursive: true });
      atomicWriteInteractionFile(target.path, content, { restrictOwner: true });
    } catch {
      throw preferencesError(
        action,
        scope,
        "WRITE_FAILED",
        "Check directory permissions and free space, then retry."
      );
    }
    return { scope, cleared: false, mode: finalMode };
  };
}
function setPreferences({ text, ...options } = {}) {
  return preparePreferencesUpdate(options)(text);
}

// src/doctor.mjs
import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync as existsSync6,
  readFileSync as readFileSync7,
  statSync as statSync4
} from "node:fs";
import { isAbsolute, join as join9, resolve as resolve7 } from "node:path";
var MIN_NODE_MAJOR = 20;
var utf8Decoder = new TextDecoder("utf-8", { fatal: true });
function isPathLike(bin) {
  return isAbsolute(bin) || bin.includes("/") || bin.includes("\\");
}
function defaultRunCommand(bin, args = [], { timeoutMs = 5e3 } = {}) {
  try {
    const baseOpts = {
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false
    };
    let res = spawnSync(bin, args, baseOpts);
    if (res.error && res.error.code === "ENOENT" && process.platform === "win32" && !isPathLike(bin)) {
      const comspec = process.env.ComSpec || "cmd.exe";
      const cmdLine = [bin, ...args].join(" ");
      res = spawnSync(comspec, ["/d", "/s", "/c", cmdLine], baseOpts);
    }
    const stdout = String(res.stdout || "").trim();
    const stderr = String(res.stderr || "").trim();
    if (res.error) {
      return {
        ok: false,
        status: null,
        stdout,
        stderr,
        error: res.error.message
      };
    }
    return {
      ok: res.status === 0,
      status: res.status,
      stdout,
      stderr,
      error: res.status === 0 ? null : stderr || stdout || `Exited with status ${res.status}`
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      stdout: "",
      stderr: "",
      error: err?.message || String(err)
    };
  }
}
function firstLine(text) {
  const line = String(text || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return line || "";
}
function probeCustomExecutable(executable, runCommand) {
  const bin = String(executable || "").trim();
  if (!bin) {
    return { ok: false, detail: "Empty executable path." };
  }
  if (isPathLike(bin)) {
    const abs = resolve7(bin);
    if (!existsSync6(abs)) {
      return { ok: false, detail: `Executable not found at ${abs}.` };
    }
    try {
      const st = statSync4(abs);
      if (!st.isFile()) {
        return {
          ok: false,
          detail: `Executable path is not a regular file: ${abs}.`
        };
      }
      if (process.platform !== "win32") {
        accessSync(abs, constants.X_OK);
      }
    } catch (err) {
      return {
        ok: false,
        detail: `Executable not accessible (${abs}): ${err.message}`
      };
    }
    return { ok: true, detail: `Executable present at ${abs}.` };
  }
  const res = runCommand(bin, ["--version"]);
  if (res.ok) {
    const ver = firstLine(res.stdout) || firstLine(res.stderr);
    return {
      ok: true,
      detail: ver ? `${bin} (${ver})` : `${bin} is executable.`
    };
  }
  return {
    ok: false,
    detail: `Executable "${bin}" failed probe: ${res.error || `status=${res.status}`}`
  };
}
function probeAdapter(id, entry, runCommand) {
  if (entry && typeof entry === "object" && entry.executable) {
    return probeCustomExecutable(entry.executable, runCommand);
  }
  if (BUILTIN_ADAPTER_NAMES.includes(id)) {
    const res = runCommand(id, ["--version"]);
    if (res.ok) {
      const ver = firstLine(res.stdout) || firstLine(res.stderr);
      return {
        ok: true,
        detail: ver ? `Built-in "${id}" CLI available (${ver}).` : `Built-in "${id}" CLI available.`
      };
    }
    return {
      ok: false,
      detail: `Built-in "${id}" CLI not runnable: ${res.error || `status=${res.status}`}`
    };
  }
  return {
    ok: false,
    detail: `Adapter "${id}" is neither a built-in (${BUILTIN_ADAPTER_NAMES.join(", ")}) nor registered with "executable" in config.json.`
  };
}
function runDoctor({
  adapter = null,
  ledgerDir = null,
  homeDir = null,
  runCommand = defaultRunCommand
} = {}) {
  const checks = [];
  const resolvedHome = homeDir ? resolve7(homeDir) : getSilvermoonHome();
  const configPath = join9(resolvedHome, "config.json");
  const soulPath = join9(resolvedHome, "soul.md");
  const nodeVersion = process.versions.node;
  const nodeMajor = Number.parseInt(nodeVersion.split(".")[0], 10);
  if (Number.isFinite(nodeMajor) && nodeMajor >= MIN_NODE_MAJOR) {
    checks.push({
      id: "node.version",
      label: "Node.js runtime",
      status: "pass",
      blocking: false,
      detail: `Node.js v${nodeVersion} satisfies >=${MIN_NODE_MAJOR}.0.0.`
    });
  } else {
    checks.push({
      id: "node.version",
      label: "Node.js runtime",
      status: "fail",
      blocking: true,
      detail: `Node.js v${nodeVersion} is below minimum required >=${MIN_NODE_MAJOR}.0.0.`,
      hint: `Upgrade Node.js to v${MIN_NODE_MAJOR}+ (LTS recommended).`
    });
  }
  let configAdapters = {};
  let configValid = true;
  if (!existsSync6(resolvedHome)) {
    checks.push({
      id: "home.config",
      label: "Silvermoon home & config",
      status: "pass",
      blocking: false,
      detail: `Home directory ${resolvedHome} does not exist yet (will be created on first use).`
    });
  } else {
    let isDir2 = false;
    let statErr = null;
    try {
      isDir2 = statSync4(resolvedHome).isDirectory();
    } catch (err) {
      statErr = err;
    }
    if (statErr || !isDir2) {
      configValid = false;
      checks.push({
        id: "home.config",
        label: "Silvermoon home & config",
        status: "fail",
        blocking: true,
        detail: statErr ? `Cannot access SILVERMOON_HOME (${resolvedHome}): ${statErr.message}` : `SILVERMOON_HOME (${resolvedHome}) exists but is not a directory.`,
        hint: "Ensure SILVERMOON_HOME points to an accessible directory."
      });
    } else {
      let configFail = null;
      if (existsSync6(configPath)) {
        try {
          const raw = readFileSync7(configPath, "utf8").replace(/^\uFEFF/, "");
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            configFail = `Invalid config.json (${configPath}): root value must be a JSON object.`;
          } else if (parsed.adapters !== void 0 && (typeof parsed.adapters !== "object" || parsed.adapters === null || Array.isArray(parsed.adapters))) {
            configFail = `Invalid config.json (${configPath}): "adapters" must be a JSON object.`;
          } else {
            configAdapters = parsed.adapters || {};
          }
        } catch (err) {
          configFail = `Invalid JSON in ${configPath}: ${err.message}`;
        }
      }
      if (configFail) {
        configValid = false;
        checks.push({
          id: "home.config",
          label: "Silvermoon home & config",
          status: "fail",
          blocking: true,
          detail: configFail,
          hint: `Fix or remove ${configPath} so it contains valid JSON with an "adapters" object.`
        });
      } else {
        let soulWarn = null;
        if (existsSync6(soulPath)) {
          try {
            const buf = readFileSync7(soulPath);
            utf8Decoder.decode(buf);
          } catch (err) {
            soulWarn = `User soul.md (${soulPath}) is not valid readable UTF-8: ${err.message}`;
          }
        }
        if (soulWarn) {
          checks.push({
            id: "home.config",
            label: "Silvermoon home & config",
            status: "warn",
            blocking: false,
            detail: `Config OK (${resolvedHome}), but ${soulWarn}`,
            hint: "Fix user soul.md encoding or clear it via `silvermoon set-soul --scope user --clear`."
          });
        } else {
          checks.push({
            id: "home.config",
            label: "Silvermoon home & config",
            status: "pass",
            blocking: false,
            detail: existsSync6(configPath) ? `Home directory ${resolvedHome} and config.json are valid.` : `Home directory ${resolvedHome} is accessible (no config.json yet).`
          });
        }
      }
    }
  }
  const requestedAdapter = adapter ? String(adapter).trim() : null;
  if (requestedAdapter) {
    const entry = configValid ? configAdapters[requestedAdapter] : null;
    const isRegistered = BUILTIN_ADAPTER_NAMES.includes(requestedAdapter) || Boolean(entry && typeof entry === "object" && entry.executable);
    if (!isRegistered) {
      checks.push({
        id: `adapter.${requestedAdapter}`,
        label: `Adapter (${requestedAdapter})`,
        status: "fail",
        blocking: true,
        detail: `Unknown adapter "${requestedAdapter}".`,
        hint: `Use a built-in adapter (${BUILTIN_ADAPTER_NAMES.join(", ")}) or register "${requestedAdapter}" with "executable" in ${configPath}.`
      });
    } else {
      const probe = probeAdapter(requestedAdapter, entry, runCommand);
      checks.push({
        id: `adapter.${requestedAdapter}`,
        label: `Adapter (${requestedAdapter})`,
        status: probe.ok ? "pass" : "fail",
        blocking: !probe.ok,
        detail: probe.detail,
        ...probe.ok ? {} : {
          hint: BUILTIN_ADAPTER_NAMES.includes(requestedAdapter) ? `Install the "${requestedAdapter}" CLI on PATH, or configure a custom executable under adapters.${requestedAdapter} in ${configPath}.` : `Verify the "executable" configured for adapters.${requestedAdapter} in ${configPath} exists and is executable.`
        }
      });
    }
  } else {
    const customIds = configValid ? Object.keys(configAdapters).filter(
      (k) => !BUILTIN_ADAPTER_NAMES.includes(k) && configAdapters[k] && typeof configAdapters[k] === "object" && configAdapters[k].executable
    ) : [];
    const candidateIds = [...BUILTIN_ADAPTER_NAMES, ...customIds];
    let availableCount = 0;
    for (const id of candidateIds) {
      const entry = configValid ? configAdapters[id] : null;
      const probe = probeAdapter(id, entry, runCommand);
      if (probe.ok) availableCount += 1;
      checks.push({
        id: `adapter.${id}`,
        label: `Adapter (${id})`,
        status: probe.ok ? "pass" : "warn",
        blocking: false,
        detail: probe.detail,
        ...probe.ok ? {} : {
          hint: `Install "${id}" CLI on PATH if you plan to run with --adapter ${id}.`
        }
      });
    }
    if (availableCount === 0) {
      checks.push({
        id: "adapter.availability",
        label: "Usable harness adapter",
        status: "fail",
        blocking: true,
        detail: `No usable harness adapter found among [${candidateIds.join(", ")}].`,
        hint: `Install at least one built-in CLI (${BUILTIN_ADAPTER_NAMES.join(", ")}) on PATH or register a custom adapter in ${configPath}.`
      });
    }
  }
  if (ledgerDir) {
    const absLedger = resolve7(ledgerDir);
    if (!isLedgerInitialized(absLedger)) {
      checks.push({
        id: "ledger.state",
        label: "Project ledger state",
        status: "fail",
        blocking: true,
        detail: `Project ledger is not initialized at ${absLedger}.`,
        hint: `Initialize it with \`silvermoon init-project --slug <slug> --ledger "${absLedger}"\`.`
      });
    } else {
      let state = null;
      try {
        state = loadLedgerState(absLedger);
      } catch (err) {
        checks.push({
          id: "ledger.state",
          label: "Project ledger state",
          status: "fail",
          blocking: true,
          detail: `Failed to load project ledger (${absLedger}): ${err.message}`,
          hint: "Inspect events/ for corrupted JSON or sequence gaps."
        });
      }
      if (state) {
        const activeTasks = [...state.tasks.values()].filter(
          (t) => t.status === "active"
        );
        const gitWorktreeTasks = activeTasks.filter(
          (t) => t.workspace?.mode === "git-worktree"
        );
        checks.push({
          id: "ledger.state",
          label: "Project ledger state",
          status: "pass",
          blocking: false,
          detail: `Ledger "${state.project?.slug || "unknown"}" loaded cleanly (latestSeq=${state.latestSeq}, activeTasks=${activeTasks.length}).`
        });
        if (gitWorktreeTasks.length > 0) {
          const gitProbe = runCommand("git", ["--version"]);
          checks.push({
            id: "workspace.git",
            label: "Git CLI for git-worktree workspaces",
            status: gitProbe.ok ? "pass" : "fail",
            blocking: !gitProbe.ok,
            detail: gitProbe.ok ? `${firstLine(gitProbe.stdout) || "git available"} (${gitWorktreeTasks.length} active git-worktree task(s)).` : `git CLI unavailable while ${gitWorktreeTasks.length} active task(s) require git-worktree: ${gitProbe.error || `status=${gitProbe.status}`}`,
            ...gitProbe.ok ? {} : {
              hint: "Install Git and ensure `git` is available on PATH."
            }
          });
        } else {
          checks.push({
            id: "workspace.git",
            label: "Git CLI for git-worktree workspaces",
            status: "pass",
            blocking: false,
            detail: "No active git-worktree tasks; git is not required."
          });
        }
      }
    }
  }
  const ok = !checks.some((c) => c.blocking && c.status === "fail");
  return {
    ok,
    exitCode: ok ? 0 : 3,
    checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
    checks
  };
}
function formatDoctorHuman(report) {
  const lines = [
    `Silvermoon Doctor \u2014 ${report.ok ? "PASS" : "FAIL"} (exitCode=${report.exitCode})`,
    ""
  ];
  for (const c of report.checks) {
    const tag = c.status.toUpperCase().padEnd(4, " ");
    lines.push(`[${tag}] ${c.id} \u2014 ${c.detail}`);
    if (c.hint) {
      lines.push(`       hint: ${c.hint}`);
    }
  }
  return lines.join("\n");
}

// src/validate.mjs
import { existsSync as existsSync7, statSync as statSync5 } from "node:fs";
import { join as join10, normalize as normalize4, resolve as resolve8 } from "node:path";
var ROLE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var STAGE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var SAFE_DELIVERABLE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
var RESERVED_ROLE_IDS = /* @__PURE__ */ new Set(["user", "silvermoon"]);
var RESERVED_DELIVERABLE_NAMES = /* @__PURE__ */ new Set(["context", ".", ".."]);
var WORKSPACE_MODES = /* @__PURE__ */ new Set(["none", "dir", "git-worktree"]);
function validateRoleId(id) {
  const val = String(id || "").trim();
  if (!val) {
    throw new Error("Role id cannot be empty.");
  }
  if (RESERVED_ROLE_IDS.has(val)) {
    throw new Error(
      `Role id "${val}" is reserved and cannot be used as a worker role.`
    );
  }
  if (!ROLE_ID_RE.test(val)) {
    throw new Error(
      `Invalid role id "${val}". Must match ${ROLE_ID_RE.toString()}.`
    );
  }
  return val;
}
function validateStageId(id) {
  const val = String(id || "").trim();
  if (!val || !STAGE_ID_RE.test(val)) {
    throw new Error(
      `Invalid stage id "${id}". Must match ${STAGE_ID_RE.toString()}.`
    );
  }
  return val;
}
function validateDeliverableName(name6) {
  const val = String(name6 || "").trim();
  if (!val || val.includes("/") || val.includes("\\") || val.includes("..") || RESERVED_DELIVERABLE_NAMES.has(val) || !SAFE_DELIVERABLE_RE.test(val)) {
    throw new Error(
      `Invalid stage deliverable "${name6}". Must be a safe single relative directory name and cannot be "context".`
    );
  }
  return val;
}
function normalizeAttachmentPath(rawPath) {
  const val = String(rawPath || "").trim().replace(/\\/g, "/");
  if (!val || val.startsWith("/") || val.includes("\0")) {
    throw new Error(`Invalid attachment path "${rawPath}".`);
  }
  const segments = val.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    throw new Error(
      `Invalid attachment path "${rawPath}": path traversal is forbidden.`
    );
  }
  return segments.join("/");
}
function normalizeAttachments(rawList, defaultSourceCid = null) {
  if (!rawList) return [];
  if (!Array.isArray(rawList)) {
    throw new Error("Stage attachments must be an array.");
  }
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of rawList) {
    let path;
    let sourceCid;
    if (typeof item === "string") {
      path = normalizeAttachmentPath(item);
      sourceCid = defaultSourceCid ? String(defaultSourceCid).trim() : null;
    } else if (item && typeof item === "object") {
      path = normalizeAttachmentPath(item.path);
      sourceCid = item.sourceCid ? String(item.sourceCid).trim() : defaultSourceCid ? String(defaultSourceCid).trim() : null;
    } else {
      throw new Error(`Invalid attachment entry: ${JSON.stringify(item)}`);
    }
    if (!sourceCid) {
      throw new Error(
        `Attachment "${path}" is missing sourceCid (cannot freeze reference without templateCid/sourceCid).`
      );
    }
    const key = `${sourceCid}:${path}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ path, sourceCid });
    }
  }
  return out;
}
function normalizeWorkspaceSpec(raw) {
  if (!raw) {
    return { mode: "none" };
  }
  if (typeof raw !== "object") {
    throw new Error("Workspace specification must be an object.");
  }
  const mode = String(raw.mode || "none").trim();
  if (!WORKSPACE_MODES.has(mode)) {
    throw new Error(
      `Invalid workspace mode "${mode}". Expected one of: none, dir, git-worktree.`
    );
  }
  if (mode === "none") {
    return { mode: "none" };
  }
  const wsPath = raw.path ? String(raw.path).trim() : "";
  if (!wsPath) {
    throw new Error(`Workspace mode "${mode}" requires a non-empty "path".`);
  }
  const spec = { mode, path: resolve8(wsPath) };
  if (mode === "git-worktree" && raw.baseRef) {
    spec.baseRef = String(raw.baseRef).trim();
  }
  return spec;
}
function assertStrictBoolean(value, fieldName, stageId, defaultValue = false) {
  if (value === void 0) return defaultValue;
  if (typeof value !== "boolean") {
    throw new Error(
      `Stage "${stageId}" field "${fieldName}" must be a boolean (got ${typeof value}: ${JSON.stringify(value)}).`
    );
  }
  return value;
}
function normalizeStageSpec(rawStage, { templateCid = null } = {}) {
  if (!rawStage || typeof rawStage !== "object") {
    throw new Error("Each stage in TowerSpec must be an object.");
  }
  const id = validateStageId(rawStage.id);
  const label = String(rawStage.label || id).trim();
  const deliverable = validateDeliverableName(rawStage.deliverable || id);
  const proposer = String(rawStage.proposer || "").trim();
  const rawApprovers = rawStage.approvers;
  if (rawApprovers !== void 0 && !Array.isArray(rawApprovers)) {
    throw new Error(
      `Stage "${id}" field "approvers" must be an array (got ${typeof rawApprovers}).`
    );
  }
  const approvers = [];
  const seenApprovers = /* @__PURE__ */ new Set();
  for (const a of rawApprovers || []) {
    if (typeof a !== "string" || !a.trim()) {
      throw new Error(
        `Stage "${id}" field "approvers" must contain only non-empty strings.`
      );
    }
    const clean = a.trim();
    if (seenApprovers.has(clean)) continue;
    seenApprovers.add(clean);
    approvers.push(clean);
  }
  const rawPropose = rawStage.propose && typeof rawStage.propose === "object" ? rawStage.propose : {};
  const rawReview = rawStage.review && typeof rawStage.review === "object" ? rawStage.review : {};
  return {
    id,
    label,
    deliverable,
    proposer,
    approvers,
    allowSelfReview: assertStrictBoolean(
      rawStage.allowSelfReview,
      "allowSelfReview",
      id,
      false
    ),
    skipped: assertStrictBoolean(rawStage.skipped, "skipped", id, false),
    waitForChildren: assertStrictBoolean(
      rawStage.waitForChildren,
      "waitForChildren",
      id,
      false
    ),
    propose: {
      inputs: Array.isArray(rawPropose.inputs) ? rawPropose.inputs.map((x) => String(x)) : [],
      instructions: String(rawPropose.instructions || "").trim(),
      output: String(
        rawPropose.output || "Write index.md in draftDir and publish via worker propose-stage."
      ).trim(),
      attachments: normalizeAttachments(rawPropose.attachments, templateCid)
    },
    review: {
      instructions: String(rawReview.instructions || "").trim(),
      attachments: normalizeAttachments(rawReview.attachments, templateCid)
    }
  };
}
function normalizeTowerSpec(rawSpec, { templateCid = null } = {}) {
  if (!rawSpec || typeof rawSpec !== "object") {
    throw new Error("TowerSpec must be an object with a stages array.");
  }
  if (!Array.isArray(rawSpec.stages)) {
    throw new Error("TowerSpec.stages must be an array.");
  }
  const stages = rawSpec.stages.map(
    (s) => normalizeStageSpec(s, { templateCid })
  );
  return { stages };
}
function extractAssetReferences(towerSpec) {
  const seen = /* @__PURE__ */ new Set();
  const refs = [];
  for (const stage of towerSpec.stages || []) {
    for (const att of [
      ...stage.propose?.attachments || [],
      ...stage.review?.attachments || []
    ]) {
      const key = `${att.sourceCid}:${att.path}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ path: att.path, sourceCid: att.sourceCid });
      }
    }
  }
  return refs;
}
async function validateTowerSpec(spec, { roles, ledgerDir } = {}) {
  if (!spec || typeof spec !== "object" || !Array.isArray(spec.stages)) {
    throw new Error("Invalid TowerSpec: missing stages array.");
  }
  if (spec.stages.length === 0) {
    throw new Error("Invalid TowerSpec: stages must not be empty.");
  }
  const stageIds = /* @__PURE__ */ new Set();
  const deliverables = /* @__PURE__ */ new Set();
  let activeCount = 0;
  let waitForChildrenCount = 0;
  for (const stage of spec.stages) {
    validateStageId(stage.id);
    validateDeliverableName(stage.deliverable);
    if (stageIds.has(stage.id)) {
      throw new Error(`Duplicate stage id in TowerSpec: "${stage.id}".`);
    }
    stageIds.add(stage.id);
    if (deliverables.has(stage.deliverable)) {
      throw new Error(
        `Duplicate stage deliverable in TowerSpec: "${stage.deliverable}".`
      );
    }
    deliverables.add(stage.deliverable);
    if (!stage.skipped) {
      activeCount += 1;
    }
    if (stage.waitForChildren) {
      if (stage.skipped) {
        throw new Error(
          `Stage "${stage.id}" cannot have waitForChildren=true while skipped=true.`
        );
      }
      waitForChildrenCount += 1;
      if (waitForChildrenCount > 1) {
        throw new Error(
          `TowerSpec allows at most 1 active waitForChildren stage (second found: "${stage.id}").`
        );
      }
    }
    if (!stage.proposer || RESERVED_ROLE_IDS.has(stage.proposer)) {
      throw new Error(
        `Stage "${stage.id}" has invalid proposer "${stage.proposer}". "user" and "silvermoon" cannot be proposers.`
      );
    }
    if (roles) {
      const proposerRole = roles.get(stage.proposer);
      if (!proposerRole) {
        throw new Error(
          `Stage "${stage.id}" references unknown proposer role "${stage.proposer}".`
        );
      }
      if (proposerRole.status !== "active") {
        throw new Error(
          `Stage "${stage.id}" references retired proposer role "${stage.proposer}".`
        );
      }
    }
    if (!Array.isArray(stage.approvers)) {
      throw new Error(`Stage "${stage.id}" approvers must be an array.`);
    }
    const seenApprovers = /* @__PURE__ */ new Set();
    for (const approver of stage.approvers) {
      if (seenApprovers.has(approver)) {
        throw new Error(
          `Stage "${stage.id}" has duplicate approver "${approver}".`
        );
      }
      seenApprovers.add(approver);
      if (approver === "silvermoon") {
        throw new Error(
          `Stage "${stage.id}" cannot use reserved role "silvermoon" as an approver.`
        );
      }
      if (approver !== "user" && roles) {
        const approverRole = roles.get(approver);
        if (!approverRole) {
          throw new Error(
            `Stage "${stage.id}" references unknown approver role "${approver}".`
          );
        }
        if (approverRole.status !== "active") {
          throw new Error(
            `Stage "${stage.id}" references retired approver role "${approver}".`
          );
        }
      }
      if (!stage.allowSelfReview && approver === stage.proposer) {
        throw new Error(
          `Stage "${stage.id}" forbids self-review: proposer "${stage.proposer}" cannot be in approvers unless allowSelfReview=true.`
        );
      }
    }
    if (ledgerDir) {
      const allAtts = [
        ...stage.propose?.attachments || [],
        ...stage.review?.attachments || []
      ];
      for (const att of allAtts) {
        const normPath = normalizeAttachmentPath(att.path);
        const objDir = await resolveObject(ledgerDir, att.sourceCid);
        const fullPath = resolve8(join10(objDir, normPath));
        const normalizedObj = normalize4(objDir);
        if (!fullPath.startsWith(normalizedObj) || !existsSync7(fullPath) || !statSync5(fullPath).isFile()) {
          throw new Error(
            `Stage "${stage.id}" attachment "${normPath}" not found in object ${att.sourceCid}.`
          );
        }
      }
    }
  }
  if (activeCount < 1) {
    throw new Error(
      "Invalid TowerSpec: at least 1 stage must be active (not skipped)."
    );
  }
  return true;
}
function detectJointDependencyCycle(tasksIterable) {
  const adj = /* @__PURE__ */ new Map();
  const nodes = /* @__PURE__ */ new Set();
  for (const t of tasksIterable) {
    const id = String(t.id);
    nodes.add(id);
    if (!adj.has(id)) adj.set(id, /* @__PURE__ */ new Set());
    for (const dep of t.dependsOn || []) {
      const depId = String(dep);
      nodes.add(depId);
      if (!adj.has(depId)) adj.set(depId, /* @__PURE__ */ new Set());
      adj.get(id).add(depId);
    }
    if (t.parentId && t.blocksParent !== false) {
      const pId = String(t.parentId);
      nodes.add(pId);
      if (!adj.has(pId)) adj.set(pId, /* @__PURE__ */ new Set());
      adj.get(pId).add(id);
    }
  }
  const color = /* @__PURE__ */ new Map();
  const stack = [];
  function dfs(u) {
    color.set(u, 1);
    stack.push(u);
    const neighbors = [...adj.get(u) || []].sort();
    for (const v of neighbors) {
      const c = color.get(v) || 0;
      if (c === 1) {
        const idx = stack.indexOf(v);
        return [...stack.slice(idx), v];
      }
      if (c === 0) {
        const found = dfs(v);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(u, 2);
    return null;
  }
  const sortedNodes = [...nodes].sort();
  for (const n of sortedNodes) {
    if ((color.get(n) || 0) === 0) {
      const cycle = dfs(n);
      if (cycle) {
        return { hasCycle: true, cycle };
      }
    }
  }
  return { hasCycle: false, cycle: null };
}

// src/context.mjs
import {
  existsSync as existsSync8,
  mkdirSync as mkdirSync6,
  readFileSync as readFileSync8,
  renameSync as renameSync4,
  rmSync as rmSync3,
  writeFileSync as writeFileSync4
} from "node:fs";
import { join as join11, resolve as resolve9 } from "node:path";
function getContextFilePath(ledgerDir, taskId, role) {
  return join11(ledgerDir, "tasks", String(taskId), "context", `${role}.md`);
}
function defaultContextTemplate(taskId, role) {
  return `# Context \u2014 Task ${taskId} (${role})

## 1. Current Baseline
- Stage / Latest CID / Key inputs:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. Core Invariants & Constraints
-

## 4. Open Risks & Watchlist
-
`;
}
function splitLines(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}
function computeUnifiedDiff(baseText, nextText, fromLabel, toLabel) {
  const a = splitLines(baseText);
  const b = splitLines(nextText);
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i2 = m - 1; i2 >= 0; i2 -= 1) {
    for (let j2 = n - 1; j2 >= 0; j2 -= 1) {
      if (a[i2] === b[j2]) {
        dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
      } else {
        dp[i2][j2] = dp[i2 + 1][j2] >= dp[i2][j2 + 1] ? dp[i2 + 1][j2] : dp[i2][j2 + 1];
      }
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ type: " ", line: a[i], aLine: i + 1, bLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "-", line: a[i], aLine: i + 1, bLine: j + 1 });
      i += 1;
    } else {
      ops.push({ type: "+", line: b[j], aLine: i + 1, bLine: j + 1 });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: "-", line: a[i], aLine: i + 1, bLine: n + 1 });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: "+", line: b[j], aLine: m + 1, bLine: j + 1 });
    j += 1;
  }
  if (!ops.some((op) => op.type !== " ")) {
    return "(no changes)";
  }
  const CONTEXT = 3;
  const hunks = [];
  let idx = 0;
  while (idx < ops.length) {
    if (ops[idx].type === " ") {
      idx += 1;
      continue;
    }
    const start = Math.max(0, idx - CONTEXT);
    let end = idx;
    while (end < ops.length) {
      if (ops[end].type !== " ") {
        end += 1;
        continue;
      }
      let nextChange = end;
      while (nextChange < ops.length && ops[nextChange].type === " ") {
        nextChange += 1;
      }
      if (nextChange < ops.length && nextChange - end <= CONTEXT * 2) {
        end = nextChange;
      } else {
        end = Math.min(ops.length, end + CONTEXT);
        break;
      }
    }
    hunks.push(ops.slice(start, end));
    idx = end;
  }
  const out = [`--- ${fromLabel}`, `+++ ${toLabel}`];
  for (const hunk of hunks) {
    const aStart = hunk[0].aLine;
    const bStart = hunk[0].bLine;
    const aCount = hunk.filter((op) => op.type !== "+").length;
    const bCount = hunk.filter((op) => op.type !== "-").length;
    out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const op of hunk) {
      out.push(`${op.type}${op.line}`);
    }
  }
  return out.join("\n");
}
function atomicWriteFile(destPath, content) {
  mkdirSync6(resolve9(destPath, ".."), { recursive: true });
  const tmpPath = `${destPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  writeFileSync4(tmpPath, content, "utf8");
  try {
    renameSync4(tmpPath, destPath);
  } catch (err) {
    rmSync3(tmpPath, { force: true });
    throw err;
  }
}
async function readContextNote({ ledgerDir, taskId, role }) {
  const filePath = getContextFilePath(ledgerDir, taskId, role);
  if (!existsSync8(filePath)) {
    return {
      taskId: String(taskId),
      role,
      path: filePath,
      exists: false,
      cid: null,
      content: ""
    };
  }
  const content = readFileSync8(filePath, "utf8");
  const cid = await computeFileCid(filePath);
  return {
    taskId: String(taskId),
    role,
    path: filePath,
    exists: true,
    cid,
    content
  };
}
async function initContextInDraft({
  ledgerDir,
  draftDir,
  taskId,
  role
}) {
  const ctxDir = join11(draftDir, "context");
  const metaPath = join11(ctxDir, "meta.json");
  const baseFile = join11(ctxDir, "base.md");
  const draftFile = join11(ctxDir, "draft.md");
  if (existsSync8(metaPath)) {
    const meta = JSON.parse(readFileSync8(metaPath, "utf8"));
    return {
      dir: ctxDir,
      metaPath,
      baseFile,
      draftFile,
      baseCid: meta.baseCid ?? null,
      existed: Boolean(meta.existed),
      reused: true
    };
  }
  mkdirSync6(ctxDir, { recursive: true });
  const publishedPath = getContextFilePath(ledgerDir, taskId, role);
  let baseCid = null;
  let baseContent = "";
  let draftContent;
  let existed = false;
  if (existsSync8(publishedPath)) {
    baseContent = readFileSync8(publishedPath, "utf8");
    draftContent = baseContent;
    baseCid = await computeFileCid(publishedPath);
    existed = true;
  } else {
    draftContent = defaultContextTemplate(taskId, role);
  }
  writeFileSync4(baseFile, baseContent, "utf8");
  writeFileSync4(draftFile, draftContent, "utf8");
  writeFileSync4(
    metaPath,
    `${JSON.stringify(
      {
        taskId: String(taskId),
        role,
        baseCid,
        existed,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      },
      null,
      2
    )}
`,
    "utf8"
  );
  return {
    dir: ctxDir,
    metaPath,
    baseFile,
    draftFile,
    baseCid,
    existed,
    reused: false
  };
}
async function prepareDraftDir({
  ledgerDir,
  task,
  role,
  stageId = null,
  draftDir = null
}) {
  const targetDir = draftDir ? resolve9(draftDir) : join11(
    ledgerDir,
    "tasks",
    String(task.id),
    ".drafts",
    `${role}-${stageId || "context"}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  mkdirSync6(targetDir, { recursive: true });
  const contextInfo = await initContextInDraft({
    ledgerDir,
    draftDir: targetDir,
    taskId: task.id,
    role
  });
  let deliverableDir = null;
  if (stageId) {
    if (!task.tower) {
      throw new Error(`Task ${task.id} has no bound tower.`);
    }
    const stage = task.tower.stages.find((s) => s.stageId === stageId);
    if (!stage) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    deliverableDir = join11(targetDir, "deliverable");
    const publishedStageDir = join11(
      ledgerDir,
      "tasks",
      String(task.id),
      stage.deliverable
    );
    if (existsSync8(publishedStageDir)) {
      copyDirSync(publishedStageDir, deliverableDir);
    } else {
      scaffoldStageBundle(deliverableDir, {
        taskId: task.id,
        stageId: stage.stageId,
        stageLabel: stage.label
      });
    }
  }
  return {
    taskId: String(task.id),
    role,
    stageId,
    draftDir: targetDir,
    deliverableDir,
    context: contextInfo
  };
}
async function commitContextFromDraft({
  ledgerDir,
  taskId,
  role,
  draftDir,
  expectedCid = void 0,
  cleanup = false
}) {
  const absDraft = resolve9(draftDir);
  const ctxDir = join11(absDraft, "context");
  const metaPath = join11(ctxDir, "meta.json");
  const baseFile = join11(ctxDir, "base.md");
  const draftFile = join11(ctxDir, "draft.md");
  if (!existsSync8(draftFile) || !existsSync8(metaPath)) {
    throw new Error(
      `Invalid draftDir (${absDraft}): missing context/draft.md or context/meta.json. Run prepare-draft first.`
    );
  }
  const meta = JSON.parse(readFileSync8(metaPath, "utf8"));
  const targetExpectedCid = expectedCid !== void 0 ? expectedCid : meta.baseCid ?? null;
  const oursContent = readFileSync8(draftFile, "utf8");
  const baseContent = existsSync8(baseFile) ? readFileSync8(baseFile, "utf8") : "";
  const publishedPath = getContextFilePath(ledgerDir, taskId, role);
  mkdirSync6(resolve9(publishedPath, ".."), { recursive: true });
  const lockPath = `${publishedPath}.lock`;
  const res = await withExclusiveLock(lockPath, async () => {
    const headExists = existsSync8(publishedPath);
    const headCid = headExists ? await computeFileCid(publishedPath) : null;
    const headContent = headExists ? readFileSync8(publishedPath, "utf8") : "";
    if ((targetExpectedCid || null) !== (headCid || null)) {
      const theirsFile = join11(ctxDir, "theirs.md");
      writeFileSync4(theirsFile, headContent, "utf8");
      const err = new Error(
        `Context CAS conflict for task ${taskId} (${role}): expectedCid=${targetExpectedCid || "null"}, headCid=${headCid || "null"}.`
      );
      err.code = "CONFLICT";
      err.details = {
        taskId: String(taskId),
        role,
        expectedCid: targetExpectedCid || null,
        headCid,
        basePath: baseFile,
        oursPath: draftFile,
        theirsPath: theirsFile,
        theirsVsBase: computeUnifiedDiff(
          baseContent,
          headContent,
          "base",
          "theirs"
        ),
        oursVsBase: computeUnifiedDiff(
          baseContent,
          oursContent,
          "base",
          "ours"
        )
      };
      throw err;
    }
    atomicWriteFile(publishedPath, oursContent);
    const newCid = await computeFileCid(publishedPath);
    return {
      taskId: String(taskId),
      role,
      path: publishedPath,
      previousCid: headCid,
      cid: newCid,
      cleanedUp: false
    };
  });
  if (cleanup) {
    rmSync3(absDraft, { recursive: true, force: true });
    res.cleanedUp = true;
  }
  return res;
}
function cleanupDraftDir(draftDir) {
  const abs = resolve9(draftDir);
  if (existsSync8(abs)) {
    rmSync3(abs, { recursive: true, force: true });
  }
  return { draftDir: abs, removed: true };
}

// src/workspace.mjs
import { spawnSync as spawnSync2 } from "node:child_process";
import {
  existsSync as existsSync9,
  mkdirSync as mkdirSync7,
  readFileSync as readFileSync9,
  rmSync as rmSync4,
  writeFileSync as writeFileSync5
} from "node:fs";
import { join as join12, normalize as normalize5, resolve as resolve10 } from "node:path";
function normalizeResourceLockKey(targetPath) {
  const normalized = normalize5(resolve10(targetPath));
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}
function getTaskWorktreePath(ledgerDir, taskId) {
  return join12(ledgerDir, "tasks", String(taskId), ".worktree");
}
function getTaskWorktreeMetaPath(ledgerDir, taskId) {
  return join12(ledgerDir, "tasks", String(taskId), ".worktree-meta.json");
}
function getTaskBranchName(taskId) {
  return `silvermoon/task-${taskId}`;
}
function runGit(repoDir, args) {
  const res = spawnSync2("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    error: res.error || null
  };
}
function resolveGitCommonDir(dir) {
  const res = runGit(dir, ["rev-parse", "--git-common-dir"]);
  if (!res.ok || !res.stdout) return null;
  return normalizeResourceLockKey(resolve10(dir, res.stdout));
}
function verifyExistingWorktree({
  taskId,
  repoPath,
  worktreePath,
  metaPath,
  expectedBranch,
  expectedWorkspaceRevision
}) {
  const repoCommon = resolveGitCommonDir(repoPath);
  const wtCommon = resolveGitCommonDir(worktreePath);
  if (!repoCommon || !wtCommon || repoCommon !== wtCommon) {
    const err = new Error(
      `Existing worktree for task ${taskId} (${worktreePath}) does not belong to target repo ${repoPath} (expected git-common-dir=${repoCommon}, actual=${wtCommon}). Clean up or migrate the worktree explicitly.`
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }
  const headBranch = runGit(worktreePath, [
    "rev-parse",
    "--abbrev-ref",
    "HEAD"
  ]);
  if (!headBranch.ok || headBranch.stdout !== expectedBranch) {
    const err = new Error(
      `Existing worktree for task ${taskId} is on branch "${headBranch.stdout || "unknown"}" (expected "${expectedBranch}"). Clean up or reset the worktree explicitly.`
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }
  if (!existsSync9(metaPath)) {
    const err = new Error(
      `Existing worktree for task ${taskId} (${worktreePath}) is missing required metadata file ${metaPath}. Clean up or migrate the worktree explicitly.`
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }
  let meta;
  try {
    meta = JSON.parse(readFileSync9(metaPath, "utf8"));
  } catch {
    meta = null;
  }
  if (!meta || typeof meta.repoPath !== "string" || typeof meta.branch !== "string" || !Number.isInteger(meta.workspaceRevision) || normalizeResourceLockKey(meta.repoPath) !== normalizeResourceLockKey(repoPath) || meta.branch !== expectedBranch || expectedWorkspaceRevision !== void 0 && meta.workspaceRevision !== expectedWorkspaceRevision) {
    const err = new Error(
      `Existing worktree metadata mismatch or corruption for task ${taskId} (recorded repo=${meta?.repoPath}, branch=${meta?.branch}, rev=${meta?.workspaceRevision}; expected repo=${repoPath}, branch=${expectedBranch}, rev=${expectedWorkspaceRevision}). Clean up or migrate the worktree explicitly.`
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }
}
function resolveWorkspaceRuntime(ledgerDir, task, { ensure = false } = {}) {
  const ws = task.workspace || { mode: "none" };
  if (ws.mode === "none") {
    const taskDir = join12(ledgerDir, "tasks", String(task.id));
    if (ensure) {
      mkdirSync7(taskDir, { recursive: true });
    }
    return {
      mode: "none",
      cwd: taskDir,
      resourceLockKey: null,
      repoPath: null,
      worktreePath: null,
      branch: null
    };
  }
  if (ws.mode === "dir") {
    const absDir = resolve10(ws.path);
    if (ensure && !existsSync9(absDir)) {
      throw new Error(
        `Workspace directory does not exist for task ${task.id}: ${absDir}`
      );
    }
    return {
      mode: "dir",
      cwd: absDir,
      resourceLockKey: normalizeResourceLockKey(absDir),
      repoPath: absDir,
      worktreePath: null,
      branch: null
    };
  }
  if (ws.mode === "git-worktree") {
    const repoPath = resolve10(ws.path);
    const worktreePath = getTaskWorktreePath(ledgerDir, task.id);
    const metaPath = getTaskWorktreeMetaPath(ledgerDir, task.id);
    const branch = getTaskBranchName(task.id);
    if (ensure) {
      if (!existsSync9(repoPath)) {
        throw new Error(
          `Git repository does not exist for task ${task.id}: ${repoPath}`
        );
      }
      if (existsSync9(worktreePath)) {
        verifyExistingWorktree({
          taskId: task.id,
          repoPath,
          worktreePath,
          metaPath,
          expectedBranch: branch,
          expectedWorkspaceRevision: task.workspaceRevision
        });
      } else {
        mkdirSync7(resolve10(worktreePath, ".."), { recursive: true });
        const branchCheck = runGit(repoPath, [
          "show-ref",
          "--verify",
          "--quiet",
          `refs/heads/${branch}`
        ]);
        let addRes;
        if (branchCheck.ok) {
          addRes = runGit(repoPath, ["worktree", "add", worktreePath, branch]);
        } else {
          const baseRef = ws.baseRef || "HEAD";
          addRes = runGit(repoPath, [
            "worktree",
            "add",
            "-b",
            branch,
            worktreePath,
            baseRef
          ]);
        }
        if (!addRes.ok) {
          throw new Error(
            `Failed to create git worktree for task ${task.id} at ${worktreePath}: ${addRes.stderr || addRes.stdout}`
          );
        }
        const gitCommonDir = resolveGitCommonDir(repoPath);
        writeFileSync5(
          metaPath,
          `${JSON.stringify(
            {
              taskId: String(task.id),
              repoPath,
              gitCommonDir,
              branch,
              workspaceRevision: task.workspaceRevision,
              createdAt: (/* @__PURE__ */ new Date()).toISOString()
            },
            null,
            2
          )}
`,
          "utf8"
        );
      }
    }
    return {
      mode: "git-worktree",
      cwd: worktreePath,
      resourceLockKey: null,
      // isolated per-task worktree
      repoPath,
      worktreePath,
      branch
    };
  }
  throw new Error(`Unsupported workspace mode: "${ws.mode}"`);
}
function cleanupTaskWorktree(ledgerDir, task) {
  const ws = task.workspace || { mode: "none" };
  if (ws.mode !== "git-worktree") {
    return { cleaned: false, reason: "not-git-worktree" };
  }
  const repoPath = resolve10(ws.path);
  const worktreePath = getTaskWorktreePath(ledgerDir, task.id);
  const metaPath = getTaskWorktreeMetaPath(ledgerDir, task.id);
  if (!existsSync9(worktreePath)) {
    rmSync4(metaPath, { force: true });
    return { cleaned: false, reason: "absent" };
  }
  if (existsSync9(repoPath)) {
    const res = runGit(repoPath, [
      "worktree",
      "remove",
      "--force",
      worktreePath
    ]);
    if (res.ok) {
      rmSync4(metaPath, { force: true });
      return { cleaned: true, worktreePath };
    }
  }
  rmSync4(worktreePath, { recursive: true, force: true });
  rmSync4(metaPath, { force: true });
  if (existsSync9(repoPath)) {
    runGit(repoPath, ["worktree", "prune"]);
  }
  return { cleaned: true, worktreePath };
}

// src/prompt.mjs
function composeDispatchPrompt(pkt) {
  const lines = [];
  lines.push(
    `You are acting as role "${pkt.role}" for Silvermoon Task #${pkt.taskId} (${pkt.taskTitle || ""}).`
  );
  if (pkt.taskDescription) {
    lines.push("## Task Description");
    if (pkt.taskDescription.length <= 1500) {
      lines.push(pkt.taskDescription);
    } else {
      lines.push(
        `${pkt.taskDescription.slice(0, 1500)}...
(Truncated \u2014 read full description at: ${pkt.taskReadmePath || "task README.md"})`
      );
    }
  }
  lines.push("## 1. Action & Stage Contract");
  lines.push(
    `- **Action**: \`${pkt.action}\` stage \`${pkt.stageId}\` (${pkt.stageLabel || pkt.stageId})`
  );
  if (pkt.action === "review" && pkt.expectedProposalId) {
    lines.push(
      `- **Proposal to Review**: proposalId=${pkt.expectedProposalId}, artifactCid=${pkt.currentArtifactCid || "unknown"}`
    );
    if (pkt.currentDeliverablePath) {
      lines.push(`- **Deliverable Path**: ${pkt.currentDeliverablePath}`);
    }
  }
  const contract = pkt.stageContract || {};
  if (pkt.action === "propose") {
    if (Array.isArray(contract.inputs) && contract.inputs.length > 0) {
      lines.push(`- **Inputs**: ${contract.inputs.join(", ")}`);
    }
    if (contract.instructions) {
      lines.push(`- **Instructions**: ${contract.instructions}`);
    }
    if (contract.output) {
      lines.push(`- **Expected Output**: ${contract.output}`);
    }
  } else {
    if (contract.instructions) {
      lines.push(`- **Review Instructions**: ${contract.instructions}`);
    }
  }
  lines.push("## 2. CLI & Dispatch Preconditions (auto-injected via env)");
  lines.push(
    `- **Worker CLI (ONLY use \`worker\` subcommand; NEVER invoke master commands)**: \`node "${pkt.cliPath}" worker --as ${pkt.role} --ledger "${pkt.ledgerDir}" <command>\` (or \`silvermoon worker --as ${pkt.role} ...\` when \`silvermoon\` is on PATH)`
  );
  lines.push(
    `- **Dispatch ID**: \`${pkt.dispatchId}\` (dispatchEpoch=${pkt.dispatchEpoch}, towerRevision=${pkt.towerRevision}, contractRevision=${pkt.contractRevision}, approvalPolicyRevision=${pkt.approvalPolicyRevision}, workspaceRevision=${pkt.workspaceRevision})`
  );
  if (pkt.workspace?.cwd) {
    lines.push(
      `- **Workspace**: mode=${pkt.workspace.mode}, cwd=${pkt.workspace.cwd}${pkt.workspace.branch ? `, branch=${pkt.workspace.branch}` : ""}`
    );
  }
  if (pkt.action === "propose") {
    lines.push(
      `- **Submit Proposal**: run \`prepare-draft --task ${pkt.taskId} --stage ${pkt.stageId}\`, author in \`<draftDir>/deliverable/\`, then \`propose-stage --task ${pkt.taskId} --stage ${pkt.stageId} --from <draftDir>/deliverable --summary "<summary>"\`.`
    );
  } else {
    lines.push(
      `- **Submit Review**: run \`approve-stage --task ${pkt.taskId} --stage ${pkt.stageId} --proposal ${pkt.expectedProposalId} [--comment <file|->]\` OR \`reject-stage --task ${pkt.taskId} --stage ${pkt.stageId} --proposal ${pkt.expectedProposalId} --reason <file|->\`.`
    );
  }
  lines.push(
    `- **Long-Text CLI Inputs (\`<file|->\`)**: \`create-task --description\`, \`approve-stage --comment\`, and \`reject-stage --reason\` accept a strict UTF-8 file path or \`-\` (stdin, at most one \`-\` per command) \u2014 never inline text. On Windows PowerShell, do not pass Markdown containing backticks (\`\` \` \`\`) inside double quotes (\`"..."\`), because PowerShell treats backticks as escape characters (turning \`\` \`e \`\`/\`\` \`r \`\`/\`\` \`t \`\`/\`\` \`a \`\` into control bytes). Prefer a UTF-8 file, or set UTF-8 pipe output and pipe a multiline single-quoted here-string (closing \`'@\` must start at column 1):`
  );
  lines.push(
    [
      "```powershell",
      "$OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
      "@'",
      "Preserve `backticks`, $var, and multiline **Markdown**.",
      `'@ | node "${pkt.cliPath}" worker --as ${pkt.role} --ledger "${pkt.ledgerDir}" reject-stage --task ${pkt.taskId} --stage ${pkt.stageId} --reason -`,
      "```"
    ].join("\n")
  );
  if (Array.isArray(pkt.pendingDirectives) && pkt.pendingDirectives.length > 0) {
    lines.push("## 3. Unacknowledged Directives (MUST follow)");
    for (const d of pkt.pendingDirectives) {
      lines.push(`- [seq=${d.seq} ${d.id} scope=${d.scope}] ${d.text}`);
    }
    const maxSeq = pkt.pendingDirectives[pkt.pendingDirectives.length - 1].seq;
    lines.push(
      `Pass \`--ack-directives ${maxSeq}\` (or rely on injected env) when submitting your proposal/review.`
    );
  }
  if (Array.isArray(pkt.towerRoadmap) && pkt.towerRoadmap.length > 0) {
    lines.push("## 4. Tower Roadmap");
    for (const s of pkt.towerRoadmap) {
      lines.push(
        `- ${s.stageId}: ${s.skipped ? "SKIPPED" : s.status} (proposer=${s.proposer}, approvers=[${(s.approvers || []).join(",") || "none"}])`
      );
    }
  }
  if (pkt.upstreamArtifact) {
    lines.push("## 5. Immediate Upstream Consensus");
    lines.push(
      `- Stage \`${pkt.upstreamArtifact.stageId}\` (consensusId=${pkt.upstreamArtifact.consensusId}, cid=${pkt.upstreamArtifact.artifactCid})`
    );
    lines.push(`- Path: ${pkt.upstreamArtifact.objectPath}`);
    if (pkt.upstreamArtifact.summary) {
      lines.push(`- Summary: ${pkt.upstreamArtifact.summary}`);
    }
  }
  if (pkt.rejectionReason) {
    lines.push("## 6. Previous Rejection Reason to Address");
    lines.push(pkt.rejectionReason);
  }
  lines.push("## 7. On-Demand Reference Paths (read as needed)");
  if (pkt.workerProtocolPath) {
    lines.push(`- **Worker Protocol**: ${pkt.workerProtocolPath}`);
  }
  if (pkt.roleObjectPath) {
    lines.push(`- **Role Bundle (frozen)**: ${pkt.roleObjectPath}`);
  }
  if (pkt.contextPath) {
    lines.push(`- **Role Context Note (<=60 lines)**: ${pkt.contextPath}`);
  }
  if (pkt.wikiPath) {
    lines.push(
      `- **Project Wiki**: ${pkt.wikiPath} (wikiCid=${pkt.wikiCid || "none"})`
    );
  }
  if (Array.isArray(pkt.attachmentPaths) && pkt.attachmentPaths.length > 0) {
    lines.push("- **Frozen Stage Attachments**:");
    for (const att of pkt.attachmentPaths) {
      lines.push(`  - ${att.path} -> ${att.fullPath}`);
    }
  }
  return lines.join("\n\n");
}

// src/operations.mjs
import {
  existsSync as existsSync10,
  mkdirSync as mkdirSync8,
  readFileSync as readFileSync10,
  readdirSync as readdirSync4,
  statSync as statSync6,
  writeFileSync as writeFileSync6
} from "node:fs";
import { basename as basename3, join as join13, resolve as resolve11 } from "node:path";
function makeError(code6, message2, details = null) {
  const err = new Error(message2);
  err.code = code6;
  if (details) err.details = details;
  return err;
}
function getMaxRelevantDirectiveSeq(state, taskId, role) {
  let maxSeq = 0;
  for (const d of state.directives.values()) {
    const scopeMatch = d.scope === "project" || d.scope === "task" && d.taskId === String(taskId);
    const roleMatch = !d.role || d.role === role;
    if (scopeMatch && roleMatch && d.seq > maxSeq) {
      maxSeq = d.seq;
    }
  }
  return maxSeq;
}
function assertWaitForChildrenGate(state, task, stageIdx) {
  const blockingChildren = getBlockingChildren(state._raw, task.id);
  if (blockingChildren.length === 0) return;
  const gateIdx = getEffectiveWaitStageIndex(task);
  if (stageIdx !== gateIdx) return;
  const incomplete = blockingChildren.filter((c) => c.status !== "completed");
  if (incomplete.length > 0) {
    throw makeError(
      "CHILDREN_INCOMPLETE",
      `Stage "${task.tower.stages[stageIdx].stageId}" on task ${task.id} is gated by waitForChildren; incomplete blocking children: ${incomplete.map((c) => `${c.id}(${c.status})`).join(", ")}.`,
      {
        taskId: task.id,
        stageId: task.tower.stages[stageIdx].stageId,
        incompleteChildren: incomplete.map((c) => ({
          id: c.id,
          status: c.status
        }))
      }
    );
  }
}
function resolveValidatedAckDirectiveSeq(state, taskId, role, ackDirectiveSeq, dispatchPreconditions) {
  if (dispatchPreconditions) {
    const requiredWatermark = dispatchPreconditions.directiveWatermarkSeq;
    if (typeof requiredWatermark !== "number" || !Number.isSafeInteger(requiredWatermark) || requiredWatermark < 0) {
      throw makeError(
        "INVALID_DISPATCH_PRECONDITIONS",
        `Dispatch directiveWatermarkSeq must be a non-negative safe integer (got ${JSON.stringify(requiredWatermark)}).`
      );
    }
    const maxRelevant2 = getMaxRelevantDirectiveSeq(state, taskId, role);
    if (requiredWatermark !== maxRelevant2) {
      throw makeError(
        requiredWatermark > maxRelevant2 ? "INVALID_DIRECTIVE_ACK" : "STALE_DISPATCH",
        `Dispatch directiveWatermarkSeq=${requiredWatermark} does not match current latest visible directive seq=${maxRelevant2} for (${taskId}, ${role}).`,
        { requiredWatermark, maxRelevant: maxRelevant2 }
      );
    }
    if (ackDirectiveSeq !== null && ackDirectiveSeq !== void 0 && Number(ackDirectiveSeq) !== requiredWatermark) {
      throw makeError(
        "FORBIDDEN",
        `Cannot override Runner directiveWatermarkSeq=${requiredWatermark} with --ack-directives ${ackDirectiveSeq}.`,
        {
          requiredWatermark,
          provided: ackDirectiveSeq
        }
      );
    }
    return requiredWatermark;
  }
  if (ackDirectiveSeq === null || ackDirectiveSeq === void 0) {
    return 0;
  }
  const num = Number(ackDirectiveSeq);
  if (!Number.isSafeInteger(num) || num < 0) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `--ack-directives must be a non-negative safe integer (got ${ackDirectiveSeq}).`
    );
  }
  const maxRelevant = getMaxRelevantDirectiveSeq(state, taskId, role);
  if (num > maxRelevant) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `--ack-directives ${num} exceeds latest visible directive seq=${maxRelevant} for (${taskId}, ${role}).`,
      { provided: num, maxRelevant }
    );
  }
  return num;
}
function assertDependenciesCompleted(state, task, isDispatch = false) {
  const incomplete = [];
  for (const depId of task.dependsOn || []) {
    const dep = state.tasks.get(String(depId));
    if (!dep || dep.status !== "completed") {
      incomplete.push(`${depId}(${dep ? dep.status : "missing"})`);
    }
  }
  if (incomplete.length > 0) {
    throw makeError(
      isDispatch ? "STALE_DISPATCH" : "DEPENDENCIES_INCOMPLETE",
      `Task ${task.id} cannot submit stage transitions while dependsOn tasks are incomplete: ${incomplete.join(", ")}.`,
      { taskId: task.id, incompleteDeps: incomplete }
    );
  }
}
var REQUIRED_DISPATCH_KEYS = [
  "dispatchId",
  "taskId",
  "stageId",
  "action",
  "role",
  "roleCid",
  "dispatchEpoch",
  "towerRevision",
  "contractRevision",
  "approvalPolicyRevision",
  "expectedUpstreamConsensusId",
  "expectedProposalId",
  "workspaceRevision",
  "directiveWatermarkSeq"
];
function assertDispatchPreconditions(state, task, stage, stageIdx, action, role, pre) {
  if (!pre) return;
  const missingKeys = REQUIRED_DISPATCH_KEYS.filter(
    (k) => !(k in pre) || pre[k] === void 0
  );
  if (missingKeys.length > 0) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      `Dispatch preconditions missing required fields: ${missingKeys.join(", ")}.`,
      { missingKeys }
    );
  }
  const mismatches = [];
  if (String(pre.taskId) !== String(task.id)) {
    mismatches.push(`taskId: expected=${pre.taskId}, actual=${task.id}`);
  }
  if (String(pre.stageId) !== stage.stageId) {
    mismatches.push(
      `stageId: expected=${pre.stageId}, actual=${stage.stageId}`
    );
  }
  if (String(pre.action) !== action) {
    mismatches.push(`action: expected=${pre.action}, actual=${action}`);
  }
  if (String(pre.role) !== role) {
    mismatches.push(`role: expected=${pre.role}, actual=${role}`);
  }
  if (state.roles.get(role)?.cid !== pre.roleCid) {
    mismatches.push(
      `roleCid: expected=${pre.roleCid}, actual=${state.roles.get(role)?.cid || null}`
    );
  }
  if (Number(pre.dispatchEpoch) !== task.dispatchEpoch) {
    mismatches.push(
      `dispatchEpoch: expected=${pre.dispatchEpoch}, actual=${task.dispatchEpoch}`
    );
  }
  if (Number(pre.towerRevision) !== task.towerRevision) {
    mismatches.push(
      `towerRevision: expected=${pre.towerRevision}, actual=${task.towerRevision}`
    );
  }
  if (Number(pre.contractRevision) !== stage.contractRevision) {
    mismatches.push(
      `contractRevision: expected=${pre.contractRevision}, actual=${stage.contractRevision}`
    );
  }
  if (Number(pre.approvalPolicyRevision) !== stage.approvalPolicyRevision) {
    mismatches.push(
      `approvalPolicyRevision: expected=${pre.approvalPolicyRevision}, actual=${stage.approvalPolicyRevision}`
    );
  }
  if (Number(pre.workspaceRevision) !== task.workspaceRevision) {
    mismatches.push(
      `workspaceRevision: expected=${pre.workspaceRevision}, actual=${task.workspaceRevision}`
    );
  }
  const actualUpstream = getNearestActiveUpstreamConsensusId(task, stageIdx);
  const expectedUpstream = pre.expectedUpstreamConsensusId === null || pre.expectedUpstreamConsensusId === "null" || pre.expectedUpstreamConsensusId === "" ? null : Number(pre.expectedUpstreamConsensusId);
  if (expectedUpstream !== actualUpstream) {
    mismatches.push(
      `expectedUpstreamConsensusId: expected=${expectedUpstream}, actual=${actualUpstream}`
    );
  }
  const expectedProp = pre.expectedProposalId === null || pre.expectedProposalId === "null" || pre.expectedProposalId === "" ? null : Number(pre.expectedProposalId);
  if (expectedProp !== stage.currentProposalId) {
    mismatches.push(
      `expectedProposalId: expected=${expectedProp}, actual=${stage.currentProposalId}`
    );
  }
  const dispatchedWatermark = pre.directiveWatermarkSeq;
  if (typeof dispatchedWatermark !== "number" || !Number.isSafeInteger(dispatchedWatermark) || dispatchedWatermark < 0) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      `Dispatch directiveWatermarkSeq must be a non-negative safe integer (got ${JSON.stringify(dispatchedWatermark)}).`
    );
  }
  const actualMaxDir = getMaxRelevantDirectiveSeq(state, task.id, role);
  if (dispatchedWatermark > actualMaxDir) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `Dispatch directiveWatermarkSeq=${dispatchedWatermark} exceeds current latest visible directive seq=${actualMaxDir} for (${task.id}, ${role}).`,
      { dispatchedWatermark, actualMaxDir }
    );
  }
  if (dispatchedWatermark < actualMaxDir) {
    mismatches.push(
      `directiveWatermarkSeq: dispatchedAt=${dispatchedWatermark}, latestRelevant=${actualMaxDir}`
    );
  }
  if (mismatches.length > 0) {
    throw makeError(
      "STALE_DISPATCH",
      `In-flight dispatch is stale and rejected (draft preserved): ${mismatches.join("; ")}`,
      {
        dispatchId: pre.dispatchId || null,
        taskId: task.id,
        stageId: stage.stageId,
        mismatches
      }
    );
  }
}
function readRoleFromDir(roleDir, overrides = {}) {
  const indexPath = join13(roleDir, "index.md");
  if (!existsSync10(indexPath)) {
    throw new Error(`Role directory missing index.md: ${roleDir}`);
  }
  const raw = readFileSync10(indexPath, "utf8");
  const { meta } = parseFrontmatter(raw);
  const id = validateRoleId(overrides.id || meta.id || basename3(roleDir));
  const title = String(overrides.title || meta.title || id).trim();
  const summary = String(overrides.summary || meta.summary || "").trim();
  const modelProfile = String(
    overrides.modelProfile || meta.modelProfile || "balanced"
  ).trim();
  return {
    id,
    title,
    summary,
    modelProfile
  };
}
function readTemplateFromDir(templateDir, overrides = {}) {
  const tplJsonPath = join13(templateDir, "template.json");
  if (!existsSync10(tplJsonPath)) {
    throw new Error(`Template directory missing template.json: ${templateDir}`);
  }
  const raw = JSON.parse(readFileSync10(tplJsonPath, "utf8"));
  if (raw.schemaVersion !== void 0 && raw.schemaVersion !== 1) {
    throw new Error(
      `Unsupported template schemaVersion ${raw.schemaVersion} in ${tplJsonPath}.`
    );
  }
  const id = String(overrides.id || raw.id || basename3(templateDir)).trim();
  if (!id) {
    throw new Error(`Template id cannot be empty (${tplJsonPath}).`);
  }
  return {
    id,
    title: String(overrides.title || raw.title || id).trim(),
    description: String(overrides.description || raw.description || "").trim(),
    workspace: raw.workspace || { mode: "none" },
    rawSpec: raw
  };
}
async function resolveTowerInput(state, ledgerDir, { templateId, towerJson }) {
  if (templateId && towerJson) {
    throw new Error("Specify either --template or --tower, not both.");
  }
  if (templateId) {
    const tpl = state.templates.get(templateId);
    if (!tpl) {
      throw new Error(`Unknown template "${templateId}".`);
    }
    const towerSpec = normalizeTowerSpec(tpl.towerSpec, {
      templateCid: tpl.cid
    });
    await validateTowerSpec(towerSpec, { roles: state.roles, ledgerDir });
    const assetReferences = extractAssetReferences(towerSpec);
    return {
      towerSpec,
      origin: { kind: "template", templateId: tpl.id, templateCid: tpl.cid },
      assetReferences,
      templateWorkspace: tpl.workspace || { mode: "none" }
    };
  }
  if (towerJson) {
    const parsed = typeof towerJson === "string" ? JSON.parse(towerJson) : towerJson;
    const towerSpec = normalizeTowerSpec(parsed);
    await validateTowerSpec(towerSpec, { roles: state.roles, ledgerDir });
    const assetReferences = extractAssetReferences(towerSpec);
    return {
      towerSpec,
      origin: { kind: "custom" },
      assetReferences,
      templateWorkspace: parsed.workspace || { mode: "none" }
    };
  }
  return null;
}
function parseRenameMap(renames = []) {
  const map = /* @__PURE__ */ new Map();
  for (const entry of renames) {
    const idx = String(entry).indexOf("=");
    if (idx <= 0 || idx === entry.length - 1) {
      throw new Error(
        `Invalid --rename "${entry}". Expected format: oldId=newId.`
      );
    }
    const oldId = entry.slice(0, idx).trim();
    const newId = entry.slice(idx + 1).trim();
    map.set(oldId, newId);
  }
  return map;
}
function remapTowerRoles(rawSpec, roleRenameMap) {
  if (!roleRenameMap || roleRenameMap.size === 0) return rawSpec;
  const copy = JSON.parse(JSON.stringify(rawSpec));
  for (const s of copy.stages || []) {
    if (roleRenameMap.has(s.proposer)) {
      s.proposer = roleRenameMap.get(s.proposer);
    }
    if (Array.isArray(s.approvers)) {
      s.approvers = s.approvers.map(
        (a) => roleRenameMap.has(a) ? roleRenameMap.get(a) : a
      );
    }
  }
  return copy;
}
function resolveWorkspaceForTask(explicitWs, templateWs) {
  if (explicitWs) {
    return normalizeWorkspaceSpec(explicitWs);
  }
  if (templateWs && templateWs.mode && templateWs.mode !== "none") {
    if (templateWs.path) {
      return normalizeWorkspaceSpec(templateWs);
    }
    return { mode: templateWs.mode, path: null };
  }
  return { mode: "none" };
}
function assertWorkspaceReadyForActivation(ws) {
  if (!ws || ws.mode === "none") return;
  if ((ws.mode === "dir" || ws.mode === "git-worktree") && !ws.path) {
    throw new Error(
      `Task workspace mode "${ws.mode}" requires a valid --workspace-path before activation.`
    );
  }
  normalizeWorkspaceSpec(ws);
}
async function initProject({ ledgerDir, slug, goal }) {
  const absLedger = resolve11(ledgerDir);
  if (isLedgerInitialized(absLedger)) {
    throw new Error(`Project ledger already initialized: ${absLedger}`);
  }
  scaffoldProjectBundle(absLedger, { slug, goal });
  const wikiObj = await storeObject(absLedger, join13(absLedger, "wiki"));
  const { events, state } = await transact(absLedger, () => ({
    events: [
      {
        type: "project.initialized",
        actor: "silvermoon",
        payload: { slug, goal, wikiCid: wikiObj.cid }
      }
    ]
  }));
  return {
    ledgerDir: absLedger,
    slug,
    goal,
    wikiCid: wikiObj.cid,
    seq: events[0].seq,
    state
  };
}
async function importPreset({
  ledgerDir,
  presetRef,
  skillRoot,
  onConflict = "fail",
  renames = []
}) {
  const absLedger = resolve11(ledgerDir);
  let presetDir = resolve11(presetRef);
  if (!existsSync10(presetDir) && skillRoot) {
    const builtinCandidate = join13(skillRoot, "presets", presetRef);
    if (existsSync10(builtinCandidate)) {
      presetDir = builtinCandidate;
    }
  }
  if (!existsSync10(presetDir) || !statSync6(presetDir).isDirectory()) {
    throw new Error(`Preset directory not found: ${presetRef}`);
  }
  const packPath = join13(presetDir, "pack.json");
  if (!existsSync10(packPath)) {
    throw new Error(`Invalid preset bundle (missing pack.json): ${presetDir}`);
  }
  const pack = JSON.parse(readFileSync10(packPath, "utf8"));
  if (pack.schemaVersion !== 1 || !pack.id) {
    throw new Error(`Invalid pack.json in ${presetDir}`);
  }
  const renameMap = parseRenameMap(renames);
  const presetObj = await storeObject(absLedger, presetDir);
  const stagedRoles = [];
  for (const rId of pack.roles || []) {
    const rDir = join13(presetDir, "roles", rId);
    ensureValidBundle(rDir, {
      fallbackTitle: `Role: ${rId}`,
      fallbackEntry: "index.md"
    });
    const obj = await storeObject(absLedger, rDir);
    const targetId = validateRoleId(renameMap.get(rId) || rId);
    const meta = readRoleFromDir(rDir, { id: targetId });
    stagedRoles.push({
      sourceId: rId,
      targetId,
      cid: obj.cid,
      objectDir: obj.objectDir,
      meta
    });
  }
  const stagedTemplates = [];
  for (const tId of pack.templates || []) {
    const tDir = join13(presetDir, "templates", tId);
    ensureValidBundle(tDir, {
      fallbackTitle: `Template: ${tId}`,
      fallbackEntry: "template.json",
      contentType: "application/json"
    });
    const obj = await storeObject(absLedger, tDir);
    const targetId = renameMap.get(tId) || tId;
    const meta = readTemplateFromDir(tDir, { id: targetId });
    stagedTemplates.push({
      sourceId: tId,
      targetId,
      cid: obj.cid,
      objectDir: obj.objectDir,
      meta
    });
  }
  const { events, result } = await transact(absLedger, async (state) => {
    const roleMappings = [];
    const rolesToCommit = [];
    const mergedRoles = new Map(state.roles);
    for (const sr of stagedRoles) {
      const existing = state.roles.get(sr.targetId);
      if (existing) {
        if (existing.cid === sr.cid && existing.status === "active") {
          roleMappings.push({
            sourceId: sr.sourceId,
            targetId: sr.targetId,
            cid: sr.cid,
            action: "reused"
          });
          continue;
        }
        if (onConflict === "reuse") {
          roleMappings.push({
            sourceId: sr.sourceId,
            targetId: sr.targetId,
            cid: existing.cid,
            action: "reused"
          });
          continue;
        }
        if (onConflict !== "overwrite") {
          throw makeError(
            "PRESET_CONFLICT",
            `Role conflict on "${sr.targetId}" (existing cid=${existing.cid}, incoming cid=${sr.cid}). Pass --on-conflict reuse|overwrite or --rename ${sr.sourceId}=<newId>.`,
            {
              entity: "role",
              id: sr.targetId,
              existingCid: existing.cid,
              incomingCid: sr.cid
            }
          );
        }
      }
      const roleRec = {
        id: sr.targetId,
        title: sr.meta.title,
        summary: sr.meta.summary,
        modelProfile: sr.meta.modelProfile,
        cid: sr.cid,
        status: "active"
      };
      rolesToCommit.push(roleRec);
      mergedRoles.set(sr.targetId, roleRec);
      roleMappings.push({
        sourceId: sr.sourceId,
        targetId: sr.targetId,
        cid: sr.cid,
        action: existing ? "overwritten" : "imported"
      });
    }
    const templateMappings = [];
    const templatesToCommit = [];
    for (const st of stagedTemplates) {
      const existing = state.templates.get(st.targetId);
      if (existing) {
        if (existing.cid === st.cid) {
          templateMappings.push({
            sourceId: st.sourceId,
            targetId: st.targetId,
            cid: st.cid,
            action: "reused"
          });
          continue;
        }
        if (onConflict === "reuse") {
          templateMappings.push({
            sourceId: st.sourceId,
            targetId: st.targetId,
            cid: existing.cid,
            action: "reused"
          });
          continue;
        }
        if (onConflict !== "overwrite") {
          throw makeError(
            "PRESET_CONFLICT",
            `Template conflict on "${st.targetId}" (existing cid=${existing.cid}, incoming cid=${st.cid}). Pass --on-conflict reuse|overwrite or --rename ${st.sourceId}=<newId>.`,
            {
              entity: "template",
              id: st.targetId,
              existingCid: existing.cid,
              incomingCid: st.cid
            }
          );
        }
      }
      const remapped = remapTowerRoles(st.meta.rawSpec, renameMap);
      const towerSpec = normalizeTowerSpec(remapped, { templateCid: st.cid });
      await validateTowerSpec(towerSpec, {
        roles: mergedRoles,
        ledgerDir: absLedger
      });
      templatesToCommit.push({
        id: st.targetId,
        title: st.meta.title,
        description: st.meta.description,
        cid: st.cid,
        workspace: st.meta.workspace,
        towerSpec
      });
      templateMappings.push({
        sourceId: st.sourceId,
        targetId: st.targetId,
        cid: st.cid,
        action: existing ? "overwritten" : "imported"
      });
    }
    return {
      events: [
        {
          type: "preset.imported",
          actor: "silvermoon",
          payload: {
            id: pack.id,
            title: pack.title || pack.id,
            sourceCid: presetObj.cid,
            roleMappings,
            templateMappings,
            roles: rolesToCommit,
            templates: templatesToCommit
          }
        }
      ],
      result: {
        presetId: pack.id,
        sourceCid: presetObj.cid,
        roleMappings,
        templateMappings
      }
    };
  });
  for (const rm of result.roleMappings) {
    if (rm.action === "imported" || rm.action === "overwritten") {
      syncWorkingView(
        await resolveObject(absLedger, rm.cid),
        join13(absLedger, "roles", rm.targetId)
      );
    }
  }
  for (const tm of result.templateMappings) {
    if (tm.action === "imported" || tm.action === "overwritten") {
      syncWorkingView(
        await resolveObject(absLedger, tm.cid),
        join13(absLedger, "templates", tm.targetId)
      );
    }
  }
  return { ...result, seq: events[0].seq };
}
async function exportPreset({
  ledgerDir,
  outputDir,
  id,
  title,
  description = "",
  defaultTemplate = null,
  defaultTaskKind = "task"
}) {
  const absLedger = resolve11(ledgerDir);
  const absOut = resolve11(outputDir);
  const state = loadLedgerState(absLedger);
  const activeRoles = [...state.roles.values()].filter(
    (r) => r.status === "active"
  );
  const templates = [...state.templates.values()];
  mkdirSync8(join13(absOut, "roles"), { recursive: true });
  mkdirSync8(join13(absOut, "templates"), { recursive: true });
  for (const r of activeRoles) {
    const objDir = await resolveObject(absLedger, r.cid);
    copyDirSync(objDir, join13(absOut, "roles", r.id));
  }
  for (const t of templates) {
    const objDir = await resolveObject(absLedger, t.cid);
    copyDirSync(objDir, join13(absOut, "templates", t.id));
  }
  const presetId = id || state.project?.slug || "exported-preset";
  const pack = {
    schemaVersion: 1,
    id: presetId,
    title: title || presetId,
    description: description || `Exported preset from ${state.project?.slug || "project"}.`,
    defaultTemplate: defaultTemplate || templates[0]?.id || null,
    defaultTaskKind,
    guide: "guide.md",
    roles: activeRoles.map((r) => r.id),
    templates: templates.map((t) => t.id)
  };
  writeFileSync6(
    join13(absOut, "pack.json"),
    `${JSON.stringify(pack, null, 2)}
`,
    "utf8"
  );
  writeFileSync6(
    join13(absOut, "guide.md"),
    `# ${pack.title}

${pack.description}
`,
    "utf8"
  );
  writeBundleManifest(absOut, {
    title: pack.title,
    description: pack.description,
    entry: "guide.md"
  });
  const stored = await storeObject(absLedger, absOut);
  return {
    outputDir: absOut,
    id: presetId,
    cid: stored.cid,
    roles: pack.roles,
    templates: pack.templates
  };
}
async function defineRole({
  ledgerDir,
  fromDir,
  id,
  title,
  summary,
  modelProfile
}) {
  const absLedger = resolve11(ledgerDir);
  const absFrom = resolve11(fromDir);
  const meta = readRoleFromDir(absFrom, {
    id,
    title,
    summary,
    modelProfile
  });
  ensureValidBundle(absFrom, {
    fallbackTitle: `Role: ${meta.title}`,
    fallbackDescription: meta.summary,
    fallbackEntry: "index.md"
  });
  const obj = await storeObject(absLedger, absFrom);
  const { events } = await transact(absLedger, () => ({
    events: [
      {
        type: "role.defined",
        actor: "silvermoon",
        payload: {
          id: meta.id,
          title: meta.title,
          summary: meta.summary,
          modelProfile: meta.modelProfile,
          cid: obj.cid
        }
      }
    ]
  }));
  syncWorkingView(obj.objectDir, join13(absLedger, "roles", meta.id));
  return { ...meta, cid: obj.cid, seq: events[0].seq };
}
async function retireRole({ ledgerDir, id }) {
  const absLedger = resolve11(ledgerDir);
  const { events } = await transact(absLedger, (state) => {
    const role = state.roles.get(id);
    if (!role) {
      throw new Error(`Unknown role "${id}".`);
    }
    if (role.status === "retired") {
      throw new Error(`Role "${id}" is already retired.`);
    }
    const referencing = [];
    for (const task of state.tasks.values()) {
      if (task.status === "completed" || !task.tower) continue;
      for (const s of task.tower.stages) {
        if (s.proposer === id || (s.approvers || []).includes(id)) {
          referencing.push(`${task.id}:${s.stageId}`);
        }
      }
    }
    if (referencing.length > 0) {
      throw makeError(
        "ROLE_IN_USE",
        `Cannot retire role "${id}": still referenced by incomplete task stages: ${referencing.join(", ")}.`,
        { role: id, references: referencing }
      );
    }
    return {
      events: [{ type: "role.retired", actor: "silvermoon", payload: { id } }]
    };
  });
  return { id, status: "retired", seq: events[0].seq };
}
async function setRoleModel({
  ledgerDir,
  harness,
  role,
  model,
  reason = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (!harness || !role || !model) {
    throw new Error("set-role-model requires --harness, --role, and --model.");
  }
  const { events } = await transact(absLedger, (state) => {
    if (!state.roles.has(role)) {
      throw new Error(`Unknown role "${role}". Define or import it first.`);
    }
    return {
      events: [
        {
          type: "role.model.set",
          actor: "silvermoon",
          payload: { harness, role, model, reason }
        }
      ]
    };
  });
  return { harness, role, model, reason, seq: events[0].seq };
}
async function syncRoleModels({
  ledgerDir,
  harness,
  localConfig = readUserConfig()
}) {
  const absLedger = resolve11(ledgerDir);
  if (!harness) {
    throw new Error("sync-role-models requires --harness <id>.");
  }
  const { events, result } = await transact(absLedger, (state) => {
    const pending = [];
    const bound = [];
    const skipped = [];
    for (const role of state.roles.values()) {
      if (role.status !== "active") continue;
      const rec = recommendModel(harness, role, localConfig);
      if (rec.model) {
        pending.push({
          type: "role.model.set",
          actor: "silvermoon",
          payload: {
            harness,
            role: role.id,
            model: rec.model,
            reason: `Synced from local config (${rec.profile})`
          }
        });
        bound.push({ role: role.id, model: rec.model, profile: rec.profile });
      } else {
        skipped.push({ role: role.id, profile: rec.profile });
      }
    }
    return { events: pending, result: { harness, bound, skipped } };
  });
  return { ...result, eventCount: events.length };
}
async function defineTemplate({ ledgerDir, fromDir, id }) {
  const absLedger = resolve11(ledgerDir);
  const absFrom = resolve11(fromDir);
  const meta = readTemplateFromDir(absFrom, { id });
  ensureValidBundle(absFrom, {
    fallbackTitle: `Template: ${meta.title}`,
    fallbackDescription: meta.description,
    fallbackEntry: "template.json",
    contentType: "application/json"
  });
  const obj = await storeObject(absLedger, absFrom);
  const { events, result } = await transact(absLedger, async (state) => {
    const towerSpec = normalizeTowerSpec(meta.rawSpec, {
      templateCid: obj.cid
    });
    await validateTowerSpec(towerSpec, {
      roles: state.roles,
      ledgerDir: absLedger
    });
    return {
      events: [
        {
          type: "template.defined",
          actor: "silvermoon",
          payload: {
            id: meta.id,
            title: meta.title,
            description: meta.description,
            cid: obj.cid,
            workspace: meta.workspace,
            towerSpec
          }
        }
      ],
      result: {
        id: meta.id,
        cid: obj.cid,
        stageCount: towerSpec.stages.length
      }
    };
  });
  syncWorkingView(obj.objectDir, join13(absLedger, "templates", meta.id));
  return { ...result, seq: events[0].seq };
}
async function createTask({
  ledgerDir,
  actor = "silvermoon",
  isWorker = false,
  title,
  kind = "task",
  description = "",
  parentId = null,
  blocksParent = true,
  dependsOn = [],
  relatedTo = [],
  templateId = null,
  towerJson = null,
  workspace = null,
  activate = false,
  reopenParent = false
}) {
  const absLedger = resolve11(ledgerDir);
  if (!title || !String(title).trim()) {
    throw new Error("create-task requires --title.");
  }
  const effectiveActivate = isWorker ? false : Boolean(activate);
  const { events, result } = await transact(absLedger, async (state) => {
    const id = String(state.nextTaskSeq);
    if (parentId !== null) {
      const parent = state.tasks.get(String(parentId));
      if (!parent) {
        throw new Error(`Unknown parent task "${parentId}".`);
      }
      if (blocksParent !== false) {
        const gateIdx = getEffectiveWaitStageIndex(parent);
        const gateHasConsensus = gateIdx >= 0 && parent.tower && parent.tower.stages[gateIdx].currentConsensusId !== null;
        if ((parent.status === "completed" || gateHasConsensus) && !reopenParent) {
          throw makeError(
            "REOPEN_PARENT_REQUIRED",
            `Parent task ${parent.id} is already completed or its waitForChildren gate has consensus. Pass --reopen-parent to add a blocking child.`,
            { parentId: parent.id }
          );
        }
      }
    }
    for (const dep of dependsOn) {
      if (!state.tasks.has(String(dep))) {
        throw new Error(`Unknown dependency task "${dep}".`);
      }
    }
    for (const rel of relatedTo) {
      if (!state.tasks.has(String(rel))) {
        throw new Error(`Unknown related task "${rel}".`);
      }
    }
    const resolvedTower = await resolveTowerInput(state, absLedger, {
      templateId,
      towerJson
    });
    const resolvedWs = resolveWorkspaceForTask(
      workspace,
      resolvedTower?.templateWorkspace
    );
    if (effectiveActivate) {
      if (!resolvedTower) {
        throw new Error(
          "Cannot --activate a task without a bound tower (provide --template or --tower)."
        );
      }
      assertWorkspaceReadyForActivation(resolvedWs);
    }
    const candidateTask = {
      id,
      parentId: parentId ? String(parentId) : null,
      blocksParent: parentId ? blocksParent !== false : false,
      dependsOn: dependsOn.map(String)
    };
    const cycleCheck = detectJointDependencyCycle([
      ...state.tasks.values(),
      candidateTask
    ]);
    if (cycleCheck.hasCycle) {
      throw makeError(
        "DEPENDENCY_CYCLE",
        `Joint dependency cycle detected (dependsOn + blocksParent): ${cycleCheck.cycle.join(" -> ")}`,
        { cycle: cycleCheck.cycle }
      );
    }
    return {
      events: [
        {
          type: "task.created",
          actor,
          payload: {
            id,
            title: String(title).trim(),
            kind,
            description,
            parentId: candidateTask.parentId,
            blocksParent: candidateTask.blocksParent,
            dependsOn: candidateTask.dependsOn,
            relatedTo: relatedTo.map(String),
            status: effectiveActivate ? "active" : "backlog",
            workspace: resolvedWs,
            towerSpec: resolvedTower?.towerSpec || null,
            origin: resolvedTower?.origin || null,
            assetReferences: resolvedTower?.assetReferences || []
          }
        }
      ],
      result: {
        id,
        title: String(title).trim(),
        status: effectiveActivate ? "active" : "backlog",
        hasTower: Boolean(resolvedTower)
      }
    };
  });
  scaffoldTaskBundle(absLedger, {
    id: result.id,
    title: result.title,
    kind,
    parentId,
    description
  });
  return { ...result, seq: events[0].seq };
}
async function setTower({ ledgerDir, taskId, templateId, towerJson }) {
  const absLedger = resolve11(ledgerDir);
  const { events, result } = await transact(absLedger, async (state) => {
    const task = state.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    if (task.status !== "backlog" || task.tower !== null) {
      throw makeError(
        "INVALID_STATE",
        `set-tower is only allowed when status === "backlog" && tower === null (task ${task.id} has status=${task.status}, hasTower=${Boolean(task.tower)}).`
      );
    }
    const resolved = await resolveTowerInput(state, absLedger, {
      templateId,
      towerJson
    });
    if (!resolved) {
      throw new Error("set-tower requires --template or --tower.");
    }
    const batch2 = [
      {
        type: "task.tower.set",
        actor: "silvermoon",
        payload: {
          taskId: task.id,
          towerSpec: resolved.towerSpec,
          origin: resolved.origin,
          assetReferences: resolved.assetReferences
        }
      }
    ];
    const currentWs = task.workspace || { mode: "none" };
    if (currentWs.mode === "none" && resolved.templateWorkspace && resolved.templateWorkspace.mode && resolved.templateWorkspace.mode !== "none") {
      const mergedWs = resolveWorkspaceForTask(
        null,
        resolved.templateWorkspace
      );
      batch2.push({
        type: "task.workspace.set",
        actor: "silvermoon",
        payload: { taskId: task.id, workspace: mergedWs }
      });
    }
    return {
      events: batch2,
      result: {
        taskId: task.id,
        origin: resolved.origin,
        stageCount: resolved.towerSpec.stages.length
      }
    };
  });
  return { ...result, seq: events[0].seq };
}
async function setWorkspace({ ledgerDir, taskId, workspace }) {
  const absLedger = resolve11(ledgerDir);
  const normalized = normalizeWorkspaceSpec(workspace);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    return {
      events: [
        {
          type: "task.workspace.set",
          actor: "silvermoon",
          payload: { taskId: task.id, workspace: normalized }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: String(taskId),
    workspace: updated.workspace,
    workspaceRevision: updated.workspaceRevision,
    seq: events[0].seq
  };
}
async function activateTask({
  ledgerDir,
  taskId,
  templateId = null,
  towerJson = null,
  workspace = null
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    if (task.status !== "backlog") {
      throw makeError(
        "INVALID_STATE",
        `Task ${task.id} is already "${task.status}" (expected "backlog").`
      );
    }
    const batch2 = [];
    let effectiveWs = task.workspace || { mode: "none" };
    let workspaceChanged = false;
    if (templateId || towerJson) {
      if (task.tower !== null) {
        throw makeError(
          "INVALID_STATE",
          `Task ${task.id} already has a bound tower; cannot pass --template/--tower on activate-task.`
        );
      }
      const resolved = await resolveTowerInput(st, absLedger, {
        templateId,
        towerJson
      });
      batch2.push({
        type: "task.tower.set",
        actor: "silvermoon",
        payload: {
          taskId: task.id,
          towerSpec: resolved.towerSpec,
          origin: resolved.origin,
          assetReferences: resolved.assetReferences
        }
      });
      if (!workspace && (!effectiveWs || effectiveWs.mode === "none")) {
        const fromTpl = resolveWorkspaceForTask(
          null,
          resolved.templateWorkspace
        );
        if (JSON.stringify(fromTpl) !== JSON.stringify(effectiveWs)) {
          effectiveWs = fromTpl;
          workspaceChanged = true;
        }
      }
    } else {
      if (!task.tower) {
        throw makeError(
          "INVALID_STATE",
          `Task ${task.id} has no tower. Provide --template/--tower or call set-tower first.`
        );
      }
      await validateTowerSpec(
        {
          stages: task.tower.stages.map((s) => ({
            id: s.stageId,
            label: s.label,
            deliverable: s.deliverable,
            proposer: s.proposer,
            approvers: s.approvers,
            allowSelfReview: s.allowSelfReview,
            skipped: s.skipped,
            waitForChildren: s.waitForChildren,
            propose: s.propose,
            review: s.review
          }))
        },
        { roles: st.roles, ledgerDir: absLedger }
      );
    }
    if (workspace) {
      effectiveWs = normalizeWorkspaceSpec(workspace);
      workspaceChanged = true;
    }
    assertWorkspaceReadyForActivation(effectiveWs);
    if (workspaceChanged) {
      batch2.push({
        type: "task.workspace.set",
        actor: "silvermoon",
        payload: { taskId: task.id, workspace: effectiveWs }
      });
    }
    const cycleCheck = detectJointDependencyCycle(st.tasks.values());
    if (cycleCheck.hasCycle) {
      throw makeError(
        "DEPENDENCY_CYCLE",
        `Joint dependency cycle detected: ${cycleCheck.cycle.join(" -> ")}`,
        { cycle: cycleCheck.cycle }
      );
    }
    batch2.push({
      type: "task.activated",
      actor: "silvermoon",
      payload: { taskId: task.id }
    });
    return { events: batch2 };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    workspace: updated.workspace,
    towerRevision: updated.towerRevision,
    events: events.map((e) => ({ seq: e.seq, type: e.type }))
  };
}
async function deactivateTask({ ledgerDir, taskId, reason = null }) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    if (task.status !== "active") {
      throw makeError(
        "INVALID_STATE",
        `deactivate-task is only allowed for active tasks (task ${task.id} is "${task.status}"; completed tasks require explicit --reopen).`
      );
    }
    return {
      events: [
        {
          type: "task.deactivated",
          actor: "silvermoon",
          payload: { taskId: task.id, reason }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    dispatchEpoch: updated.dispatchEpoch,
    dependsOn: updated.dependsOn,
    seq: events[0].seq
  };
}
async function addDirective({
  ledgerDir,
  scope = "task",
  taskId = null,
  role = null,
  text
}) {
  const absLedger = resolve11(ledgerDir);
  if (!text || !String(text).trim()) {
    throw new Error("add-directive requires --text <file|->.");
  }
  if (scope !== "task" && scope !== "project") {
    throw new Error(
      `Invalid directive scope "${scope}". Use "task" or "project".`
    );
  }
  if (scope === "task" && !taskId) {
    throw new Error(
      "Task-scoped directive requires --task <id> (or use --scope project)."
    );
  }
  const { events } = await transact(absLedger, (st) => {
    if (scope === "task" && !st.tasks.has(String(taskId))) {
      throw new Error(`Unknown task "${taskId}".`);
    }
    if (role && !st.roles.has(role)) {
      throw new Error(`Unknown role "${role}".`);
    }
    const id = `dir-${st.latestSeq + 1}`;
    return {
      events: [
        {
          type: "directive.added",
          actor: "silvermoon",
          payload: {
            id,
            scope,
            taskId: scope === "project" ? null : String(taskId),
            role: role || null,
            text: String(text)
          }
        }
      ]
    };
  });
  return {
    id: events[0].payload.id,
    seq: events[0].seq,
    scope,
    taskId: scope === "project" ? null : String(taskId),
    role: role || null
  };
}
async function pauseRunner({ ledgerDir, reason = null }) {
  const absLedger = resolve11(ledgerDir);
  const { events } = await transact(absLedger, () => ({
    events: [
      { type: "runner.paused", actor: "silvermoon", payload: { reason } }
    ]
  }));
  return { paused: true, reason, seq: events[0].seq };
}
async function resumeRunner({ ledgerDir }) {
  const absLedger = resolve11(ledgerDir);
  const { events } = await transact(absLedger, () => ({
    events: [{ type: "runner.resumed", actor: "silvermoon", payload: {} }]
  }));
  return { paused: false, seq: events[0].seq };
}
function taskStagesToSpec(task) {
  return task.tower.stages.map((s) => ({
    id: s.stageId,
    label: s.label,
    deliverable: s.deliverable,
    proposer: s.proposer,
    approvers: [...s.approvers],
    allowSelfReview: s.allowSelfReview,
    skipped: s.skipped,
    waitForChildren: s.waitForChildren,
    propose: s.propose,
    review: s.review
  }));
}
async function configureTower({
  ledgerDir,
  actor = "silvermoon",
  taskId,
  skip = [],
  enable = [],
  reopen = false,
  monotonicOnly = false
}) {
  const absLedger = resolve11(ledgerDir);
  if (monotonicOnly && skip.length > 0) {
    throw makeError(
      "FORBIDDEN",
      "Worker enable-stage only allows re-enabling skipped stages (monotonic tightening)."
    );
  }
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to modify its tower.`
      );
    }
    const stageIds = new Set(task.tower.stages.map((s) => s.stageId));
    for (const sId of [...skip, ...enable]) {
      if (!stageIds.has(sId)) {
        throw new Error(`Unknown stage "${sId}" on task ${task.id}.`);
      }
    }
    const skipSet = new Set(skip);
    const enableSet = new Set(enable);
    const simulated = taskStagesToSpec(task).map((s) => ({
      ...s,
      skipped: skipSet.has(s.id) ? true : enableSet.has(s.id) ? false : s.skipped
    }));
    await validateTowerSpec(
      { stages: simulated },
      { roles: st.roles, ledgerDir: absLedger }
    );
    return {
      events: [
        {
          type: "task.tower.configured",
          actor,
          payload: { taskId: task.id, skip, enable, reopen: Boolean(reopen) }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    towerRevision: updated.towerRevision,
    seq: events[0].seq
  };
}
async function setStageApprovers({
  ledgerDir,
  actor = "silvermoon",
  taskId,
  stageId,
  approvers = [],
  addOnly = false,
  reopen = false
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to change stage approvers.`
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    const stage = task.tower.stages[idx];
    const nextApprovers = addOnly ? [.../* @__PURE__ */ new Set([...stage.approvers, ...approvers])] : [...new Set(approvers)];
    const simulated = taskStagesToSpec(task);
    simulated[idx].approvers = nextApprovers;
    await validateTowerSpec(
      { stages: simulated },
      { roles: st.roles, ledgerDir: absLedger }
    );
    if (stage.currentProposalId !== null) {
      const propReviews = stage.reviews.filter(
        (r) => r.proposalId === stage.currentProposalId
      );
      const hasRejection = propReviews.some((r) => r.decision === "rejected");
      const wouldAutoConsensus = !hasRejection && nextApprovers.every(
        (a) => propReviews.some(
          (r) => r.approver === a && r.decision === "approved"
        )
      );
      if (wouldAutoConsensus) {
        assertWaitForChildrenGate(st, task, idx);
      }
    }
    return {
      events: [
        {
          type: "task.stage.approvers.set",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            approvers: nextApprovers,
            reopen: Boolean(reopen)
          }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    approvers: updatedStage.approvers,
    approvalPolicyRevision: updatedStage.approvalPolicyRevision,
    currentConsensusId: updatedStage.currentConsensusId,
    towerRevision: updated.towerRevision,
    seq: events[0].seq
  };
}
async function insertStage({
  ledgerDir,
  taskId,
  stageSpec,
  beforeStageId = null,
  afterStageId = null,
  index = null,
  reopen = false
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to insert a stage.`
      );
    }
    const normalizedStage = normalizeStageSpec(stageSpec);
    const simulated = taskStagesToSpec(task);
    let insertIdx = simulated.length;
    if (beforeStageId) {
      const i = simulated.findIndex((s) => s.id === beforeStageId);
      if (i < 0) throw new Error(`Unknown --before stage "${beforeStageId}".`);
      insertIdx = i;
    } else if (afterStageId) {
      const i = simulated.findIndex((s) => s.id === afterStageId);
      if (i < 0) throw new Error(`Unknown --after stage "${afterStageId}".`);
      insertIdx = i + 1;
    } else if (Number.isInteger(index)) {
      insertIdx = Math.max(0, Math.min(index, simulated.length));
    }
    simulated.splice(insertIdx, 0, normalizedStage);
    await validateTowerSpec(
      { stages: simulated },
      { roles: st.roles, ledgerDir: absLedger }
    );
    const assetReferences = extractAssetReferences({
      stages: [normalizedStage]
    });
    return {
      events: [
        {
          type: "task.stage.inserted",
          actor: "silvermoon",
          payload: {
            taskId: task.id,
            index: insertIdx,
            stage: normalizedStage,
            assetReferences,
            reopen: Boolean(reopen)
          }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    stageId: events[0].payload.stage.id,
    index: events[0].payload.index,
    towerRevision: updated.towerRevision,
    seq: events[0].seq
  };
}
async function updateStage({
  ledgerDir,
  taskId,
  stageId,
  patch,
  reopen = false
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    const stage = task.tower.stages[idx];
    if ((task.status === "completed" || stage.currentConsensusId !== null) && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Stage "${stageId}" already has consensus or task ${task.id} is completed. Pass --reopen to update its contract.`
      );
    }
    const simulated = taskStagesToSpec(task);
    const mergedRaw = {
      ...simulated[idx],
      ...patch,
      id: simulated[idx].id,
      propose: patch.propose ? { ...simulated[idx].propose, ...patch.propose } : simulated[idx].propose,
      review: patch.review ? { ...simulated[idx].review, ...patch.review } : simulated[idx].review
    };
    const normalized = normalizeStageSpec(mergedRaw);
    simulated[idx] = normalized;
    await validateTowerSpec(
      { stages: simulated },
      { roles: st.roles, ledgerDir: absLedger }
    );
    return {
      events: [
        {
          type: "task.stage.updated",
          actor: "silvermoon",
          payload: {
            taskId: task.id,
            stageId,
            stage: normalized,
            reopen: Boolean(reopen)
          }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    contractRevision: updatedStage.contractRevision,
    towerRevision: updated.towerRevision,
    seq: events[0].seq
  };
}
async function proposeStage({
  ledgerDir,
  role,
  taskId,
  stageId,
  fromDir,
  summary = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null
}) {
  const absLedger = resolve11(ledgerDir);
  const absFrom = resolve11(fromDir);
  const preState = loadLedgerState(absLedger);
  const preTask = preState.tasks.get(String(taskId));
  const preStage = preTask?.tower?.stages.find((s) => s.stageId === stageId);
  ensureValidStageBundle(absFrom, {
    taskId: String(taskId),
    stageId,
    stageLabel: preStage?.label || stageId
  });
  const storedObj = await storeObject(absLedger, absFrom);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status !== "active") {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Task ${task.id} is "${task.status}" (must be "active" to propose).`
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0 || task.tower.stages[idx].skipped) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`
      );
    }
    const stage = task.tower.stages[idx];
    if (stage.proposer !== role) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
        `Role "${role}" is not the proposer for stage "${stageId}" (expected "${stage.proposer}").`
      );
    }
    assertDispatchPreconditions(
      st,
      task,
      stage,
      idx,
      "propose",
      role,
      dispatchPreconditions
    );
    assertDependenciesCompleted(st, task, Boolean(dispatchPreconditions));
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (!task.tower.stages[i].skipped) {
        if (!isStageConsensusValid(task, i)) {
          throw makeError(
            "UPSTREAM_INCOMPLETE",
            `Cannot propose stage "${stageId}" before upstream stage "${task.tower.stages[i].stageId}" reaches valid consensus.`
          );
        }
        break;
      }
    }
    assertWaitForChildrenGate(st, task, idx);
    const upstreamConsensusId = getNearestActiveUpstreamConsensusId(task, idx);
    const effectiveAck = resolveValidatedAckDirectiveSeq(
      st,
      task.id,
      role,
      ackDirectiveSeq,
      dispatchPreconditions
    );
    return {
      events: [
        {
          type: "stage.proposed",
          actor: role,
          payload: {
            taskId: task.id,
            stageId,
            proposer: role,
            artifactCid: storedObj.cid,
            summary,
            contractRevision: stage.contractRevision,
            upstreamConsensusId,
            dispatchId: dispatchPreconditions?.dispatchId || null,
            ackDirectiveSeq: effectiveAck
          }
        }
      ]
    };
  });
  const updatedTask = state.tasks.get(String(taskId));
  const updatedStage = updatedTask.tower.stages.find(
    (s) => s.stageId === stageId
  );
  syncWorkingView(
    storedObj.objectDir,
    join13(absLedger, "tasks", updatedTask.id, updatedStage.deliverable)
  );
  return {
    taskId: updatedTask.id,
    stageId,
    proposalId: events[0].seq,
    artifactCid: storedObj.cid,
    currentConsensusId: updatedStage.currentConsensusId,
    taskStatus: updatedTask.status,
    seq: events[0].seq
  };
}
async function approveStage({
  ledgerDir,
  actor,
  approver,
  taskId,
  stageId,
  proposalId = null,
  comment = null,
  confirmation = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (approver === "user" && actor !== "silvermoon") {
    throw makeError(
      "FORBIDDEN",
      'Only the master CLI ("silvermoon") may record approvals on behalf of "user".'
    );
  }
  if (approver === "user" && (!confirmation || !String(confirmation).trim())) {
    throw new Error(
      'User approval requires --confirmation <file|-> ("human confirmation basis") to record audit evidence.'
    );
  }
  if (approver === "user" && (proposalId === null || proposalId === void 0)) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User approval requires explicit --proposal <proposalId> (never auto-approves latest proposal)."
    );
  }
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status !== "active") {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Task ${task.id} is "${task.status}" (must be "active" to approve).`
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0 || task.tower.stages[idx].skipped) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`
      );
    }
    const stage = task.tower.stages[idx];
    if (!stage.approvers.includes(approver)) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
        `Role "${approver}" is not an approver for stage "${stageId}" (approvers: [${stage.approvers.join(", ")}]).`
      );
    }
    assertDispatchPreconditions(
      st,
      task,
      stage,
      idx,
      "review",
      approver,
      dispatchPreconditions
    );
    assertDependenciesCompleted(st, task, Boolean(dispatchPreconditions));
    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to approve.`
      );
    }
    const targetProposalId = proposalId !== null && proposalId !== void 0 ? Number(proposalId) : stage.currentProposalId;
    if (targetProposalId !== stage.currentProposalId) {
      throw makeError(
        "STALE_DISPATCH",
        `Proposal mismatch on stage "${stageId}": expected proposalId=${targetProposalId}, current=${stage.currentProposalId}.`
      );
    }
    const propReviews = stage.reviews.filter(
      (r) => r.proposalId === targetProposalId
    );
    if (propReviews.some((r) => r.decision === "rejected")) {
      throw makeError(
        "INVALID_STATE",
        `Proposal ${targetProposalId} on stage "${stageId}" was already rejected; wait for a new proposal.`
      );
    }
    assertWaitForChildrenGate(st, task, idx);
    const effectiveAck = resolveValidatedAckDirectiveSeq(
      st,
      task.id,
      approver,
      ackDirectiveSeq,
      dispatchPreconditions
    );
    return {
      events: [
        {
          type: "stage.approved",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            proposalId: targetProposalId,
            approver,
            comment,
            confirmation: approver === "user" ? String(confirmation) : null,
            dispatchId: dispatchPreconditions?.dispatchId || null,
            ackDirectiveSeq: effectiveAck
          }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    proposalId: events[0].payload.proposalId,
    approver,
    currentConsensusId: updatedStage.currentConsensusId,
    taskStatus: updated.status,
    seq: events[0].seq
  };
}
async function rejectStage({
  ledgerDir,
  actor,
  approver,
  taskId,
  stageId,
  proposalId = null,
  reason,
  confirmation = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (!reason || !String(reason).trim()) {
    throw new Error("reject-stage requires a non-empty --reason <file|->.");
  }
  if (approver === "user" && actor !== "silvermoon") {
    throw makeError(
      "FORBIDDEN",
      'Only the master CLI ("silvermoon") may record rejections on behalf of "user".'
    );
  }
  if (approver === "user" && (proposalId === null || proposalId === void 0)) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User rejection requires explicit --proposal <proposalId> (never auto-rejects latest proposal)."
    );
  }
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status !== "active") {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Task ${task.id} is "${task.status}" (must be "active" to reject).`
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0 || task.tower.stages[idx].skipped) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`
      );
    }
    const stage = task.tower.stages[idx];
    if (!stage.approvers.includes(approver)) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
        `Role "${approver}" is not an approver for stage "${stageId}".`
      );
    }
    assertDispatchPreconditions(
      st,
      task,
      stage,
      idx,
      "review",
      approver,
      dispatchPreconditions
    );
    assertDependenciesCompleted(st, task, Boolean(dispatchPreconditions));
    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to reject.`
      );
    }
    const targetProposalId = proposalId !== null && proposalId !== void 0 ? Number(proposalId) : stage.currentProposalId;
    if (targetProposalId !== stage.currentProposalId) {
      throw makeError(
        "STALE_DISPATCH",
        `Proposal mismatch on stage "${stageId}": expected proposalId=${targetProposalId}, current=${stage.currentProposalId}.`
      );
    }
    const effectiveAck = resolveValidatedAckDirectiveSeq(
      st,
      task.id,
      approver,
      ackDirectiveSeq,
      dispatchPreconditions
    );
    return {
      events: [
        {
          type: "stage.rejected",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            proposalId: targetProposalId,
            approver,
            reason: String(reason),
            confirmation: confirmation ? String(confirmation) : null,
            dispatchId: dispatchPreconditions?.dispatchId || null,
            ackDirectiveSeq: effectiveAck
          }
        }
      ]
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    stageId,
    proposalId: events[0].payload.proposalId,
    approver,
    reason: events[0].payload.reason,
    seq: events[0].seq
  };
}
async function prepareWikiDraft({ ledgerDir, draftDir = null }) {
  const absLedger = resolve11(ledgerDir);
  const state = loadLedgerState(absLedger);
  const baseCid = state.wiki?.cid || null;
  const targetDir = draftDir ? resolve11(draftDir) : join13(
    absLedger,
    ".wiki-drafts",
    `wiki-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  mkdirSync8(targetDir, { recursive: true });
  if (baseCid) {
    const objDir = await resolveObject(absLedger, baseCid);
    copyDirSync(objDir, targetDir);
  } else {
    copyDirSync(join13(absLedger, "wiki"), targetDir);
  }
  return {
    draftDir: targetDir,
    baseCid
  };
}
async function updateWiki({
  ledgerDir,
  actor = "silvermoon",
  fromDir,
  expectedCid,
  summary = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (!expectedCid || !String(expectedCid).trim()) {
    throw new Error(
      "update-wiki requires --expected-cid <cid> for CAS safety."
    );
  }
  if (!fromDir || !String(fromDir).trim()) {
    throw new Error(
      "update-wiki requires --from <draftDir> (prepare an isolated draft via prepare-wiki-draft; never edit shared wiki/ in place)."
    );
  }
  const absFrom = resolve11(fromDir);
  const sharedWikiDir = resolve11(join13(absLedger, "wiki"));
  if (absFrom.toLowerCase() === sharedWikiDir.toLowerCase()) {
    throw makeError(
      "FORBIDDEN",
      "update-wiki --from cannot point to the shared wiki/ working view. Use an isolated draft directory from prepare-wiki-draft."
    );
  }
  ensureValidBundle(absFrom, {
    fallbackTitle: "Project Wiki",
    fallbackEntry: "index.md"
  });
  const stored = await storeObject(absLedger, absFrom);
  const { events } = await transact(
    absLedger,
    (st) => {
      if (st.wiki.cid !== expectedCid) {
        throw makeError(
          "WIKI_CAS_CONFLICT",
          `Wiki CAS conflict: expectedCid=${expectedCid}, currentHeadCid=${st.wiki.cid}. Re-read wiki and merge before retrying (shared wiki/ untouched).`,
          { expectedCid, headCid: st.wiki.cid }
        );
      }
      return {
        events: [
          {
            type: "wiki.updated",
            actor,
            payload: {
              cid: stored.cid,
              expectedCid,
              summary
            }
          }
        ]
      };
    },
    {
      // Update shared wiki/ working view strictly inside the ledger write lock after commit!
      afterCommit: () => {
        syncWorkingView(stored.objectDir, sharedWikiDir);
      }
    }
  );
  return {
    previousCid: expectedCid,
    cid: stored.cid,
    summary,
    seq: events[0].seq
  };
}
function listAvailablePresets({ ledgerDir, skillRoot }) {
  const state = ledgerDir && isLedgerInitialized(ledgerDir) ? loadLedgerState(ledgerDir) : null;
  const imported = state ? [...state.presets.values()] : [];
  const builtin = [];
  if (skillRoot) {
    const presetsRoot = join13(skillRoot, "presets");
    if (existsSync10(presetsRoot)) {
      for (const entry of readdirSync4(presetsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const packPath = join13(presetsRoot, entry.name, "pack.json");
        if (!existsSync10(packPath)) continue;
        try {
          const pack = JSON.parse(readFileSync10(packPath, "utf8"));
          builtin.push({
            id: pack.id,
            title: pack.title || pack.id,
            description: pack.description || "",
            path: join13(presetsRoot, entry.name),
            roles: pack.roles || [],
            templates: pack.templates || []
          });
        } catch {
        }
      }
    }
  }
  return { builtin, imported };
}

// src/dual-loop.mjs
import { randomUUID as randomUUID3 } from "node:crypto";
import { watch } from "node:fs";
import { dirname as dirname3, join as join14, resolve as resolve12 } from "node:path";
import { fileURLToPath } from "node:url";
var __dirname = dirname3(fileURLToPath(import.meta.url));
function resolveSkillRoot() {
  return resolve12(__dirname, "..");
}
function getMaxRelevantDirectiveSeq2(state, taskId, role) {
  let maxSeq = 0;
  for (const d of state.directives.values()) {
    const scopeMatch = d.scope === "project" || d.scope === "task" && d.taskId === String(taskId);
    const roleMatch = !d.role || d.role === role;
    if (scopeMatch && roleMatch && d.seq > maxSeq) {
      maxSeq = d.seq;
    }
  }
  return maxSeq;
}
function buildNeedUserDedupKey({
  reason,
  harness,
  role,
  taskId,
  stageId,
  proposalId
}) {
  return [
    reason || "",
    harness || "",
    role || "",
    taskId || "",
    stageId || "",
    proposalId ?? ""
  ].join("|");
}
async function computeNextAction(state, {
  ledgerDir,
  adapter = null,
  skillRoot = resolveSkillRoot(),
  maxRejections = 3
} = {}) {
  const latestSeq = state.latestSeq ?? state.eventCount ?? 0;
  if (state.runner?.paused) {
    return {
      kind: "paused",
      reason: state.runner.reason || "Paused by silvermoon",
      latestSeq,
      parallelizable: [],
      needUserItems: []
    };
  }
  let adapterInfo = null;
  if (adapter) {
    try {
      adapterInfo = resolveAdapter(adapter, { skillRoot });
    } catch (err) {
      const item = {
        reason: "adapter-not-found",
        harness: adapter,
        role: null,
        taskId: null,
        stageId: null,
        proposalId: null,
        message: err.message
      };
      item.dedupKey = buildNeedUserDedupKey(item);
      return {
        kind: "need-user",
        reason: "adapter-not-found",
        message: err.message,
        latestSeq,
        parallelizable: [],
        needUserItems: [item]
      };
    }
  }
  const allTasks = [...state.tasks.values()].sort(
    (a, b) => compareTaskIds(a.id, b.id)
  );
  const incomplete = allTasks.filter((t) => t.status !== "completed");
  if (allTasks.length === 0) {
    return {
      kind: "need-user",
      reason: "no-tasks",
      message: "No tasks created yet. Use silvermoon create-task.",
      latestSeq,
      parallelizable: [],
      needUserItems: []
    };
  }
  if (incomplete.length === 0) {
    return {
      kind: "done",
      completedCount: allTasks.length,
      latestSeq,
      parallelizable: [],
      needUserItems: []
    };
  }
  const activeIncomplete = incomplete.filter((t) => t.status === "active");
  if (activeIncomplete.length === 0) {
    const item = {
      reason: "no-active-tasks",
      harness: adapter || null,
      role: null,
      taskId: null,
      stageId: null,
      proposalId: null,
      backlogIds: incomplete.map((t) => t.id),
      message: "All remaining tasks are in backlog. Call activate-task to schedule them."
    };
    item.dedupKey = buildNeedUserDedupKey(item);
    return {
      kind: "need-user",
      reason: "no-active-tasks",
      message: item.message,
      backlogIds: item.backlogIds,
      latestSeq,
      parallelizable: [],
      needUserItems: [item]
    };
  }
  const readyByDeps = activeIncomplete.filter(
    (t) => (t.dependsOn || []).every(
      (depId) => state.tasks.get(String(depId))?.status === "completed"
    )
  );
  const leaves = [];
  const parents = [];
  for (const t of readyByDeps) {
    const blocking = getBlockingChildren(state._raw, t.id).filter(
      (c) => c.status !== "completed"
    );
    if (blocking.length === 0) leaves.push(t);
    else parents.push(t);
  }
  const ordered = [...leaves, ...parents];
  const parallelizable = [];
  const needUserItems = [];
  const seenNeedUserKeys = /* @__PURE__ */ new Set();
  const pushNeedUser = (item) => {
    const key = buildNeedUserDedupKey(item);
    if (!seenNeedUserKeys.has(key)) {
      seenNeedUserKeys.add(key);
      needUserItems.push({ ...item, dedupKey: key });
    }
  };
  for (const task of ordered) {
    if (!task.tower || !task.tower.stages?.length) continue;
    let stageIdx = -1;
    for (let i = 0; i < task.tower.stages.length; i += 1) {
      if (task.tower.stages[i].skipped) continue;
      if (!isStageConsensusValid(task, i)) {
        stageIdx = i;
        break;
      }
    }
    if (stageIdx < 0) continue;
    const stage = task.tower.stages[stageIdx];
    const blockingChildren = getBlockingChildren(state._raw, task.id);
    const incompleteBlocking = blockingChildren.filter(
      (c) => c.status !== "completed"
    );
    const effectiveGateIdx = getEffectiveWaitStageIndex(task);
    if (incompleteBlocking.length > 0 && stageIdx === effectiveGateIdx) {
      const backlogChildren = incompleteBlocking.filter(
        (c) => c.status === "backlog"
      );
      if (backlogChildren.length > 0) {
        pushNeedUser({
          reason: "child-awaiting-activation",
          harness: adapter || null,
          role: null,
          taskId: task.id,
          stageId: stage.stageId,
          proposalId: stage.currentProposalId,
          backlogChildIds: backlogChildren.map((c) => c.id),
          message: `Task ${task.id} stage "${stage.stageId}" is waiting on backlog blocking children: ${backlogChildren.map((c) => c.id).join(", ")}.`
        });
      }
      continue;
    }
    const stageStatus = deriveStageStatus(task, stageIdx);
    const rejectionsCount = stage.reviews.filter(
      (r) => r.decision === "rejected"
    ).length;
    if (stageStatus === "rejected" && rejectionsCount >= maxRejections) {
      pushNeedUser({
        reason: "max-rejections",
        harness: adapter || null,
        role: stage.proposer,
        taskId: task.id,
        stageId: stage.stageId,
        proposalId: stage.currentProposalId,
        rejectionCount: rejectionsCount,
        message: `Task ${task.id} stage "${stage.stageId}" reached ${rejectionsCount} rejections; human intervention required.`
      });
      continue;
    }
    const towerRoadmap = task.tower.stages.map((s, idx) => ({
      stageId: s.stageId,
      label: s.label,
      deliverable: s.deliverable,
      skipped: s.skipped,
      status: deriveStageStatus(task, idx),
      proposer: s.proposer,
      approvers: s.approvers
    }));
    let upstreamArtifact = null;
    for (let i = stageIdx - 1; i >= 0; i -= 1) {
      const prev = task.tower.stages[i];
      if (!prev.skipped && prev.currentProposalId !== null) {
        const prevProp = prev.proposals.find(
          (p) => p.proposalId === prev.currentProposalId
        );
        if (prevProp) {
          const objectPath = await resolveObject(
            ledgerDir,
            prevProp.artifactCid
          );
          upstreamArtifact = {
            stageId: prev.stageId,
            consensusId: prev.currentConsensusId,
            artifactCid: prevProp.artifactCid,
            summary: prevProp.summary || null,
            objectPath
          };
        }
        break;
      }
    }
    const wsRuntime = resolveWorkspaceRuntime(ledgerDir, task, {
      ensure: false
    });
    const upstreamConsensusId = getNearestActiveUpstreamConsensusId(
      task,
      stageIdx
    );
    const makeDispatchPacket = async (action, role) => {
      const roleRec = state.roles.get(role);
      let model = null;
      if (adapter) {
        const bound = resolveBoundModel(state, adapter, role);
        if (!bound.bound) {
          pushNeedUser({
            reason: "missing-role-model",
            harness: adapter,
            role,
            taskId: task.id,
            stageId: stage.stageId,
            proposalId: stage.currentProposalId,
            message: `No model bound in project ledger for harness="${adapter}", role="${role}". Run set-role-model or sync-role-models.`
          });
          return null;
        }
        model = bound.model;
      }
      const pendingDirectives = getPendingDirectives(state, task.id, role);
      const directiveWatermarkSeq = getMaxRelevantDirectiveSeq2(
        state,
        task.id,
        role
      );
      let roleObjectPath = null;
      if (roleRec?.cid) {
        roleObjectPath = join14(
          await resolveObject(ledgerDir, roleRec.cid),
          "index.md"
        );
      }
      const rawAtts = action === "propose" ? stage.propose?.attachments || [] : stage.review?.attachments || [];
      const attachmentPaths = [];
      for (const att of rawAtts) {
        const attObjDir = await resolveObject(ledgerDir, att.sourceCid);
        attachmentPaths.push({
          path: att.path,
          sourceCid: att.sourceCid,
          fullPath: join14(attObjDir, att.path)
        });
      }
      const currentProp = stage.currentProposalId !== null ? stage.proposals.find(
        (p) => p.proposalId === stage.currentProposalId
      ) : null;
      const currentDeliverablePath = currentProp ? await resolveObject(ledgerDir, currentProp.artifactCid) : null;
      const wikiPath = state.wiki?.cid ? await resolveObject(ledgerDir, state.wiki.cid) : join14(ledgerDir, "wiki");
      const latestRejection = stageStatus === "rejected" ? [...stage.reviews].reverse().find((r) => r.decision === "rejected")?.reason || null : null;
      return {
        protocolVersion: 1,
        dispatchId: `dsp_${randomUUID3()}`,
        harness: adapter || null,
        adapter: adapterInfo ? { id: adapterInfo.id, source: adapterInfo.source } : null,
        model,
        taskId: task.id,
        taskTitle: task.title,
        taskDescription: task.description || "",
        taskReadmePath: join14(ledgerDir, "tasks", task.id, "README.md"),
        stageId: stage.stageId,
        stageLabel: stage.label,
        action,
        role,
        roleCid: roleRec?.cid || null,
        dispatchEpoch: task.dispatchEpoch,
        towerRevision: task.towerRevision,
        contractRevision: stage.contractRevision,
        approvalPolicyRevision: stage.approvalPolicyRevision,
        expectedUpstreamConsensusId: upstreamConsensusId,
        expectedProposalId: stage.currentProposalId,
        workspaceRevision: task.workspaceRevision,
        directiveWatermarkSeq,
        wikiCid: state.wiki?.cid || null,
        wikiPath,
        ledgerDir,
        cliPath: join14(skillRoot, "bin", "silvermoon.mjs"),
        workerProtocolPath: join14(
          skillRoot,
          "skills",
          "silvermoon",
          "WORKER_PROTOCOL.md"
        ),
        roleObjectPath,
        contextPath: getContextFilePath(ledgerDir, task.id, role),
        workspace: wsRuntime,
        stageContract: action === "propose" ? stage.propose : stage.review,
        attachmentPaths,
        towerRoadmap,
        upstreamArtifact,
        currentArtifactCid: currentProp?.artifactCid || null,
        currentDeliverablePath,
        rejectionReason: latestRejection,
        pendingDirectives
      };
    };
    if (stageStatus === "pending" || stageStatus === "rejected") {
      const pkt = await makeDispatchPacket("propose", stage.proposer);
      if (pkt) parallelizable.push(pkt);
    } else if (stageStatus === "proposed") {
      const propReviews = stage.reviews.filter(
        (r) => r.proposalId === stage.currentProposalId
      );
      const pendingApprovers = stage.approvers.filter(
        (app) => !propReviews.some(
          (r) => r.approver === app && r.decision === "approved"
        )
      );
      for (const app of pendingApprovers) {
        if (app === "user") {
          const currentProp = stage.proposals.find(
            (p) => p.proposalId === stage.currentProposalId
          );
          pushNeedUser({
            reason: "user-approval",
            harness: adapter || null,
            role: "user",
            taskId: task.id,
            stageId: stage.stageId,
            proposalId: stage.currentProposalId,
            artifactCid: currentProp?.artifactCid || null,
            deliverablePath: currentProp ? await resolveObject(ledgerDir, currentProp.artifactCid) : null,
            message: `Task ${task.id} stage "${stage.stageId}" (proposalId=${stage.currentProposalId}) awaits user approval.`
          });
        } else {
          const pkt = await makeDispatchPacket("review", app);
          if (pkt) parallelizable.push(pkt);
        }
      }
    }
  }
  if (parallelizable.length > 0) {
    return {
      kind: "dispatch",
      latestSeq,
      parallelizable,
      needUserItems
    };
  }
  return {
    kind: "need-user",
    reason: needUserItems[0]?.reason || "waiting",
    message: needUserItems[0]?.message || "No dispatchable actions available; waiting on dependencies or user action.",
    latestSeq,
    parallelizable: [],
    needUserItems
  };
}
function waitForLedgerEvent(ledgerDir, afterSeq, { timeoutMs = 0 } = {}) {
  const eventsDir = getEventsDir(ledgerDir);
  return new Promise((resolveWait) => {
    const current = getLatestSeq(ledgerDir);
    if (current > afterSeq) {
      resolveWait({ changed: true, latestSeq: current });
      return;
    }
    let settled = false;
    let watcher = null;
    let poller = null;
    let timer = null;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      if (watcher) {
        try {
          watcher.close();
        } catch {
        }
      }
      if (poller) clearInterval(poller);
      if (timer) clearTimeout(timer);
      resolveWait(res);
    };
    const check = () => {
      try {
        const seq = getLatestSeq(ledgerDir);
        if (seq > afterSeq) {
          finish({ changed: true, latestSeq: seq });
        }
      } catch {
      }
    };
    try {
      watcher = watch(eventsDir, () => check());
    } catch {
    }
    poller = setInterval(check, 250);
    if (timeoutMs > 0) {
      timer = setTimeout(
        () => finish({ changed: false, latestSeq: getLatestSeq(ledgerDir) }),
        timeoutMs
      );
    }
  });
}
export {
  BUILTIN_ADAPTER_NAMES,
  CURRENT_SEGMENT_FILENAME,
  DEFAULT_SEGMENT_SIZE,
  EVENTS_DIRNAME,
  EVENT_SCHEMA_VERSION,
  KNOWN_EVENT_TYPES,
  LEDGER_LOCK_FILENAME,
  OBJECTS_DIRNAME,
  RESERVED_DELIVERABLE_NAMES,
  RESERVED_ROLE_IDS,
  ROLE_ID_RE,
  SAFE_DELIVERABLE_RE,
  SNAPSHOTS_DIRNAME,
  SNAPSHOT_SCHEMA_VERSION,
  SOUL_FILENAME,
  SOUL_MODES,
  SOUL_MODE_PREFIX,
  STAGE_ID_RE,
  TEXT_INPUT_SPECS,
  WORKSPACE_MODES,
  activateTask,
  addDirective,
  applyEventToRawState,
  applyEventsToRawState,
  approveStage,
  assertLedgerInitialized,
  assertSafeCid,
  assertValidSoulMode,
  atomicWriteFile,
  cleanupDraftDir,
  cleanupResidualTempFiles,
  cleanupTaskWorktree,
  commitContextFromDraft,
  compareTaskIds,
  composeDispatchPrompt,
  computeBytesCid,
  computeDirectoryCid,
  computeFileCid,
  computeNextAction,
  computeUnifiedDiff,
  configureTower,
  copyDirSync,
  createEmptyRawState,
  createTask,
  deactivateTask,
  decodeStrictUtf8,
  defineRole,
  defineTemplate,
  deriveStageStatus,
  deserializeRawState,
  detectJointDependencyCycle,
  ensureValidBundle,
  ensureValidStageBundle,
  exportPreset,
  extractAssetReferences,
  formatDoctorHuman,
  getBlockingChildren,
  getContextFilePath,
  getCurrentSegmentPath,
  getDefaultProjectsDir,
  getEffectiveWaitStageIndex,
  getEventsDir,
  getFlagArray,
  getFlagBool,
  getFlagInt,
  getFlagString,
  getLatestSeq,
  getLedgerLockPath,
  getNearestActiveUpstreamConsensusId,
  getObjectsDir,
  getPendingDirectives,
  getProjectSoulPath,
  getSilvermoonHome,
  getSnapshotPath,
  getSnapshotsDir,
  getTaskBranchName,
  getTaskWorktreeMetaPath,
  getTaskWorktreePath,
  getUserConfigPath,
  getUserSoulPath,
  handleCliError,
  importPreset,
  initContextInDraft,
  initProject,
  insertStage,
  isLedgerInitialized,
  isStageConsensusValid,
  listAvailablePresets,
  listSealedSegments,
  listSnapshots,
  loadLedgerState,
  normalizeAttachmentPath,
  normalizeResourceLockKey,
  normalizeStageSpec,
  normalizeTowerSpec,
  normalizeWorkspaceSpec,
  padSeq,
  parseArgs,
  parseFrontmatter,
  parseJsonlFile,
  pauseRunner,
  planTextInputs,
  preferencesError,
  prepareDraftDir,
  preparePreferencesUpdate,
  prepareWikiDraft,
  printOutput,
  proposeStage,
  readContextNote,
  readEvents,
  readEventsAfter,
  readLatestSnapshot,
  readStrictUtf8File,
  readTextInputs,
  readUserConfig,
  recommendModel,
  reduceEvents,
  rejectStage,
  resolveAdapter,
  resolveBoundModel,
  resolveFlockPath,
  resolveLedgerDir,
  resolveObject,
  resolvePreferences,
  resolveSegmentSize,
  resolveSkillRoot,
  resolveSoul,
  resolveWorkspaceRuntime,
  resumeRunner,
  retireRole,
  runDoctor,
  scaffoldProjectBundle,
  scaffoldStageBundle,
  scaffoldTaskBundle,
  serializeRawState,
  setPreferences,
  setRoleModel,
  setSoul,
  setStageApprovers,
  setTower,
  setWorkspace,
  slugifyProjectName,
  splitFrontmatter,
  storeObject,
  syncRoleModels,
  syncWorkingView,
  transact,
  updateStage,
  updateWiki,
  validateDeliverableName,
  validateRoleId,
  validateStageId,
  validateTowerSpec,
  waitForLedgerEvent,
  withExclusiveLock,
  writeBundleManifest,
  writeSnapshot
};
