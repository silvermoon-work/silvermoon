// Built by src/build.mjs — self-contained zero-runtime-dependency Silvermoon core (includes ipfs-unixfs-importer and yaml).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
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

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar2(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap2;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar2;
    exports.isSeq = isSeq;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit2(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity7.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit2.BREAK = BREAK;
    visit2.SKIP = SKIP;
    visit2.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity7.isNode(ctrl) || identity7.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity7.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity7.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity7.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity7.isNode(ctrl) || identity7.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity7.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity7.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity7.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity7.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity7.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity7.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity7.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity7.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity7.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity7.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity7.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit2;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var visit2 = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name6 = parts.shift();
        switch (name6) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name6}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity7.isNode(doc.contents)) {
          const tags = {};
          visit2.visit(doc.contents, (_key, node) => {
            if (identity7.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var visit2 = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit2.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name6 = `${prefix}${i}`;
        if (!exclude.has(name6))
          return name6;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity7.isScalar(ref.node) || identity7.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity7.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity7 = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity7.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity7.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit2 = require_visit();
    var identity7 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity7.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit2.visit(doc, {
            Node: (_key, node) => {
              if (identity7.isAlias(node) || identity7.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src5 = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src5} `;
        }
        return src5;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity7.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity7.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity7.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity7.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode2(value, tagName, ctx) {
      if (identity7.isDocument(value))
        value = value.contents;
      if (identity7.isNode(value))
        return value;
      if (identity7.isPair(value)) {
        const map = ctx.schema[identity7.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity7.MAP] : Symbol.iterator in Object(value) ? schema[identity7.SEQ] : schema[identity7.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode2;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode2 = require_createNode();
    var identity7 = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode2.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity7.isNode(it) || identity7.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity7.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity7.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity7.isScalar(node) ? node.value : node;
        else
          return identity7.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity7.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity7.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity7.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity7.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit2 = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit2)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit2)
            return true;
          start = i + 1;
          if (strLen - start <= limit2)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json2 = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json2;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json2[i]; ch; ch = json2[++i]) {
        if (ch === " " && json2[i + 1] === "\\" && json2[i + 2] === "n") {
          str += json2.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json2[i + 1]) {
            case "u":
              {
                str += json2.slice(start, i);
                const code6 = json2.substr(i + 2, 4);
                switch (code6) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code6.substr(0, 2) === "00")
                      str += "\\x" + code6.substr(2);
                    else
                      str += json2.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json2[i + 2] === '"' || json2.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json2.slice(start, i) + "\n\n";
                while (json2[i + 2] === "\\" && json2[i + 3] === "n" && json2[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json2[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json2.slice(start) : json2;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header2 = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header2 += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header2}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header2}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity7 = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity7.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name6 = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name6} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity7.isScalar(node) || identity7.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity7.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity7.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity7.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity7.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity7.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity7.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity7.isCollection(key) || !identity7.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity7.isCollection(key) || (identity7.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity7.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity7.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity7.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity7.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity7.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity7.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity7.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity7.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity7 = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity7.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity7.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode2 = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity7 = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode2.createNode(key, void 0, ctx);
      const v = createNode2.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity7.NODE_TYPE, { value: identity7.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity7.isNode(key))
          key = key.clone(schema);
        if (identity7.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity7.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity7.isPair(item)) {
          const ik = identity7.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity7.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity7.isPair(item)) {
          const ik = identity7.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity7.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity7 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity7.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity7.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity7.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity7.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity7.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity7.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity7.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity7.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity7.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode2 = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity7.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity7.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity7.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode2.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity7.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity7.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string4 = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string4;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format: format5, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format5 && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string4 = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string4.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src5, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src5, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src5.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src5;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity7.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity7.isPair(item))
            continue;
          else if (identity7.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity7.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity7.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity7.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity7.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity7.isPair(pair) ? identity7.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity7.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string4 = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string4.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string4 = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string4.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string4 = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity7.MAP, { value: map.map });
        Object.defineProperty(this, identity7.SCALAR, { value: string4.string });
        Object.defineProperty(this, identity7.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity7.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity7 = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode2 = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity7.NODE_TYPE, { value: identity7.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity7.NODE_TYPE]: { value: identity7.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity7.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name6) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name6 || prev.has(name6) ? anchors.findNewAnchor(name6 || "a", prev) : name6;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode2.createNode(value, tag, ctx);
        if (flow && identity7.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity7.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity7.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity7.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity7.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity7.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json: json2, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json2,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity7.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name6, pos, code6, message2) {
        super();
        this.name = name6;
        this.code = code6;
        this.message = message2;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code6, message2) {
        super("YAMLParseError", pos, code6, message2);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code6, message2) {
        super("YAMLWarning", pos, code6, message2);
      }
    };
    var prettifyError = (src5, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src5.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src5.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity7.isScalar(a) && identity7.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep: sep2, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep2?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep2) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep2 ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep2, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep2 = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep2 + cb;
              sep2 = "";
              break;
            }
            case "newline":
              if (comment)
                sep2 += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap2 = fc.start.source === "{";
      const fcName = isMap2 ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap2 ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep: sep2, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep2?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep2 && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap2 && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity7.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap2 && !sep2 && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep2, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep2 ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap2 && !props.found && ctx.options.strict) {
              if (sep2)
                for (const st of sep2) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep2, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap2) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap2 ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name6 = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name6} must end with a ${expectedEnd}` : `${name6} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message2 = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message2);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity7.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header2 = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header2)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header2.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines2(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header2.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header2.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header2.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header2.indent;
      let offset = scalar.offset + header2.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header2.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message2 = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message2);
          }
          if (header2.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message2 = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message2);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep2 = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src5 = header2.indent ? "explicit indentation indicator" : "first line";
          const message2 = `Block scalar lines must not be less indented than their ${src5}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message2);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep2 + indent.slice(trimIndent) + content;
          sep2 = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep2 === " ")
            sep2 = "\n";
          else if (!prevMoreIndented && sep2 === "\n")
            sep2 = "\n\n";
          value += sep2 + indent.slice(trimIndent) + content;
          sep2 = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep2 === "\n")
            value += "\n";
          else
            sep2 = "\n";
        } else {
          value += sep2 + content;
          sep2 = " ";
          prevMoreIndented = false;
        }
      }
      switch (header2.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header2.length + scalar.source.length;
      return { value, type, comment: header2.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length6 = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length6 += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message2 = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message2);
            }
            length6 += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length6 += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message2 = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message2);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length6 += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length: length6 };
    }
    function splitLines2(source) {
      const split = source.split(/\n( *)/);
      const first2 = split[0];
      const m = first2.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first2.slice(m[1].length)] : ["", first2];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code6, msg) => onError(offset + rel, code6, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep2 = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep2 === "\n")
            res += sep2;
          else
            sep2 = "\n";
        } else {
          res += sep2 + lm;
          sep2 = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep2 + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length6 = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length6, onError);
            i += length6;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length6, onError) {
      const cc = source.substr(offset, length6);
      const ok = cc.length === length6 && /^[0-9a-fA-F]+$/.test(cc);
      const code6 = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code6);
      } catch {
        const raw = source.substr(offset - 2, length6 + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity7 = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity7.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity7.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity7.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity7.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity7.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity7.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity7.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity7 = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message2 = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message2);
          }
          break;
        default: {
          const message2 = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message2);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity7.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity7 = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src5) {
      if (typeof src5 === "number")
        return [src5, src5 + 1];
      if (Array.isArray(src5))
        return src5.length === 2 ? src5 : [src5[0], src5[1]];
      const { offset, source } = src5;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code6, message2, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code6, message2));
          else
            this.errors.push(new errors.YAMLParseError(pos, code6, message2));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity7.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity7.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message2, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message2, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code6, message2) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code6, message2);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code6, message2);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header2 = token.props[0];
            if (header2.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header2.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header2 = token.props[0];
        if (header2.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header2.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep: sep2, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep2)
        for (const st of sep2)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit2(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit2.BREAK = BREAK;
    visit2.SKIP = SKIP;
    visit2.REMOVE = REMOVE;
    visit2.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field, index] of path) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit2.parentCollection = (cst, path) => {
      const parent = visit2.itemAtPath(cst, path.slice(0, -1));
      const field = path[path.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit2;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar2 = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar2;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message2 = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message: message2, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message2 = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message: message2 };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep2;
          if (scalar.end) {
            sep2 = scalar.end;
            sep2.push(this.sourceToken);
            delete scalar.end;
          } else
            sep2 = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep: sep2 }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep2 = it.sep;
                  sep2.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep: sep2 }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs2 = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs2, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs2);
              } else {
                Object.assign(it, { key: fs2, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs2 = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs2, sep: [] });
              else if (it.sep)
                this.stack.push(fs2);
              else
                Object.assign(it, { key: fs2, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep2 = fc.end.splice(1, fc.end.length);
            sep2.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep: sep2 }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity7 = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument2(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse2(src5, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument2(src5, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity7.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument2;
    exports.stringify = stringify;
  }
});

// node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/.pnpm/yaml@2.9.1/node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity7 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit2 = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity7.isAlias;
    exports.isCollection = identity7.isCollection;
    exports.isDocument = identity7.isDocument;
    exports.isMap = identity7.isMap;
    exports.isNode = identity7.isNode;
    exports.isPair = identity7.isPair;
    exports.isScalar = identity7.isScalar;
    exports.isSeq = identity7.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit2.visit;
    exports.visitAsync = visit2.visitAsync;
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
  function decode23(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode23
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
function from({ name: name6, prefix, encode: encode17, decode: decode23 }) {
  return new Codec(name6, prefix, encode17, decode23);
}
function baseX({ name: name6, prefix, alphabet: alphabet4 }) {
  const { encode: encode17, decode: decode23 } = base_x_default(alphabet4, name6);
  return from({
    prefix,
    name: name6,
    encode: encode17,
    decode: (text) => coerce(decode23(text))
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
function createCodec(name6, prefix, encode17, decode23) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode23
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
function createCodec2(name6, type, encode17, decode23) {
  return {
    name: name6,
    type,
    encode: encode17,
    decode: decode23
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
  const decode23 = function enumDecode(reader) {
    const val = reader.int32();
    return findValue(val);
  };
  return createCodec2("enum", CODEC_TYPES.VARINT, encode17, decode23);
}

// node_modules/.pnpm/protons-runtime@5.6.0/node_modules/protons-runtime/dist/src/codecs/message.js
function message(encode17, decode23) {
  return createCodec2("message", CODEC_TYPES.LENGTH_DELIMITED, encode17, decode23);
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
  function decode23(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode23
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
var from3 = ({ name: name6, prefix, encode: encode17, decode: decode23 }) => new Codec2(name6, prefix, encode17, decode23);
var baseX2 = ({ prefix, name: name6, alphabet: alphabet4 }) => {
  const { encode: encode17, decode: decode23 } = base_x_default2(alphabet4, name6);
  return from3({
    prefix,
    name: name6,
    encode: encode17,
    /**
     * @param {string} text
     */
    decode: (text) => coerce2(decode23(text))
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
  function decode23(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode23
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
function from4({ name: name6, prefix, encode: encode17, decode: decode23 }) {
  return new Codec3(name6, prefix, encode17, decode23);
}
function baseX3({ name: name6, prefix, alphabet: alphabet4, caseInsensitive = false }) {
  const { encode: encode17, decode: decode23 } = base_x_default3(alphabet4, name6, caseInsensitive);
  return from4({
    prefix,
    name: name6,
    encode: encode17,
    decode: (text) => coerce3(decode23(text))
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
  const block2 = encode9(prepare({ Data: unixfs.marshal() }));
  const cid = await persist(block2, blockstore, options);
  const path = dir.path;
  return {
    cid,
    path,
    unixfs,
    size: BigInt(block2.length),
    originalPath: dir.originalPath,
    block: block2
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
    const block2 = encode9(prepare(node));
    const cid = await persist(block2, blockstore, options);
    options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:layout", {
      cid,
      path: file.originalPath
    }));
    return {
      cid,
      path: file.path,
      unixfs: f,
      size: BigInt(block2.length + node.Links.reduce((acc, curr) => acc + (curr.Tsize ?? 0), 0)),
      originalPath: file.originalPath,
      block: block2
    };
  };
  return reducer;
};
var fileBuilder = async (file, block2, options) => {
  return await options.layout(buildFileBatch(file, block2, options), reduce(file, block2, options));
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
  async *flush(block2) {
    const links = [];
    for (const [name6, child] of this._children.entries()) {
      let result = child;
      if (child instanceof Dir) {
        for await (const entry of child.flush(block2)) {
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
    const cid = await persist(buffer, block2, this.options);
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
function createCodec3(name6, prefix, encode17, decode23) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode23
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
  return async function* treeBuilder(source, block2) {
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
      yield* flushAndYield(tree, block2);
    } else {
      for await (const unwrapped of tree.eachChildSeries()) {
        if (unwrapped == null) {
          continue;
        }
        yield* flushAndYield(unwrapped.child, block2);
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
  function decode23(string4) {
    var buffer = decodeUnsafe(string4);
    if (buffer) {
      return buffer;
    }
    throw new Error(`Non-${name6} character`);
  }
  return {
    encode: encode17,
    decodeUnsafe,
    decode: decode23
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
var from7 = ({ name: name6, prefix, encode: encode17, decode: decode23 }) => new Codec4(name6, prefix, encode17, decode23);
var baseX4 = ({ prefix, name: name6, alphabet: alphabet4 }) => {
  const { encode: encode17, decode: decode23 } = base_x_default4(alphabet4, name6);
  return from7({
    prefix,
    name: name6,
    encode: encode17,
    /**
     * @param {string} text
     */
    decode: (text) => coerce4(decode23(text))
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
function createCodec4(name6, prefix, encode17, decode23) {
  return {
    name: name6,
    prefix,
    encoder: {
      name: name6,
      prefix,
      encode: encode17
    },
    decoder: {
      decode: decode23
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
    for await (let block2 of file.content) {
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
            data: block2
          });
          block2 = encode9({
            Data: unixfs.marshal(),
            Links: []
          });
        }
        const cid = await persist(block2, blockstore, opts);
        bytesWritten += BigInt(block2.byteLength);
        options.onProgress?.(new CustomProgressEvent("unixfs:importer:progress:file:write", {
          bytesWritten,
          cid,
          path: file.path
        }));
        return {
          cid,
          unixfs,
          size: BigInt(block2.length),
          block: block2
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
  mkdtempSync,
  readdirSync,
  rmSync as rmSync2,
  statSync
} from "node:fs";
import { join as join2, resolve } from "node:path";

// src/atomic-write.mjs
import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
var retryableCodes = /* @__PURE__ */ new Set(["EPERM", "EACCES", "EBUSY"]);
var retryDelaysMs = [5, 10, 20, 40, 80, 120, 120];
var sleeper = new Int32Array(new SharedArrayBuffer(4));
function renameWithRetrySync(source, target) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(source, target);
      return;
    } catch (error) {
      const delay = retryDelaysMs[attempt];
      if (process.platform !== "win32" || !retryableCodes.has(error?.code) || delay === void 0) {
        throw error;
      }
      Atomics.wait(sleeper, 0, 0, delay);
    }
  }
}
function cleanupStagingAfterError(path, error, { recursive = false } = {}) {
  try {
    rmSync(path, { force: true, recursive });
  } catch (cleanupError) {
    error.message += `; could not remove staging path ${path}: ${cleanupError.message}`;
    error.cleanupError = cleanupError;
    error.stagingPath = path;
  }
}
function atomicWriteSync(target, content, { mode = 438 } = {}) {
  const tmp = `${target}.tmp-${randomUUID()}`;
  let fd = openSync(tmp, "wx", mode);
  try {
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
    const writtenFd = fd;
    fd = void 0;
    closeSync(writtenFd);
    renameWithRetrySync(tmp, target);
  } catch (error) {
    if (fd !== void 0) {
      try {
        closeSync(fd);
      } catch (closeError) {
        error.message += `; could not close staging file ${tmp}: ${closeError.message}`;
      }
    }
    cleanupStagingAfterError(tmp, error);
    throw error;
  }
}

// src/objects.mjs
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
    rmSync2(destDir, { recursive: true, force: true });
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
  const tmpDir = mkdtempSync(join2(objectsDir, ".tmp-"));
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
      rmSync2(tmpDir, { recursive: true, force: true });
      return { cid, objectDir: targetDir, existed: true };
    }
    try {
      renameWithRetrySync(tmpDir, targetDir);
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
        rmSync2(tmpDir, { recursive: true, force: true });
        return { cid, objectDir: targetDir, existed: true };
      }
      throw err;
    }
  } catch (err) {
    cleanupStagingAfterError(tmpDir, err, { recursive: true });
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
  writeFileSync as writeFileSync2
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
  writeFileSync2(join3(dir, ".bundle.yaml"), bundleYaml, "utf8");
  writeFileSync2(join3(dir, ".bundle-type.yaml"), bundleTypeYaml, "utf8");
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
      writeFileSync2(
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
    writeFileSync2(currentSegment, "", "utf8");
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
  writeFileSync2(join3(ledgerDir, "README.md"), projectReadme, "utf8");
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
  writeFileSync2(join3(wikiDir, "index.md"), wikiIndex, "utf8");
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
    writeFileSync2(readmePath, lines.join("\n"), "utf8");
  }
  return taskDir;
}
function scaffoldStageBundle(dir, { taskId: taskId2, stageId, stageLabel }) {
  mkdirSync2(dir, { recursive: true });
  writeBundleManifest(dir, {
    title: `Task ${taskId2} \u2014 ${stageLabel} (${stageId})`,
    description: `Stage deliverable bundle for task ${taskId2} (${stageId}).`,
    entry: "index.md"
  });
  const indexPath = join3(dir, "index.md");
  if (!existsSync2(indexPath)) {
    writeFileSync2(
      indexPath,
      `# Task ${taskId2}: ${stageLabel} (${stageId})

`,
      "utf8"
    );
  }
}
function ensureValidStageBundle(dir, { taskId: taskId2, stageId, stageLabel }) {
  ensureValidBundle(dir, {
    fallbackTitle: `Task ${taskId2} \u2014 ${stageLabel} (${stageId})`,
    fallbackDescription: `Stage deliverable bundle for task ${taskId2} (${stageId}).`,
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
  const { hasFrontmatter, header: header2, body } = splitFrontmatter(markdown);
  if (!hasFrontmatter) {
    return { meta: {}, body };
  }
  const meta = {};
  const lines = header2.split("\n");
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
import {
  accessSync,
  constants,
  lstatSync,
  readFileSync as readFileSync2,
  realpathSync
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join as join4, parse, relative, resolve as resolve2, sep } from "node:path";
var BUILTIN_ADAPTER_NAMES = ["copilot", "codex", "claude"];
var directoryFields = ["dataDir", "worktreeDir", "archiveDir"];
var utf8 = new TextDecoder("utf-8", { fatal: true });
function storageError(code6, field, path, operation, cause) {
  const causeCode = cause.code ?? null;
  const hint = `Check ${field}, directory permissions, and path length; configure a shorter absolute path if needed.`;
  const err = new Error(
    `${operation} ${field} (${JSON.stringify(path)}): ${causeCode ? `${causeCode}: ` : ""}${cause.message}. ${hint}`,
    { cause }
  );
  return Object.assign(err, {
    code: code6,
    details: { field, path, operation, causeCode, hint }
  });
}
function normalizeStoragePath(value, base6, field) {
  let valid = typeof value === "string" && value.trim() && !value.includes("\0");
  if (valid && process.platform === "win32") {
    const root = parse(value).root;
    const isFullRoot = /^(?:[a-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/i.test(
      root
    );
    const components = value.replace(/^[a-z]:/i, "").split(/[/\\]+/);
    valid = (!root || isFullRoot) && !/^[\\/]{2}[?.][\\/]/.test(value) && components.every(
      (part) => part === "." || part === ".." || !/[<>:"|?*]/u.test(part) && !Array.from(part).some((char) => char.charCodeAt(0) < 32) && !/[. ]$/.test(part) && !/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(
        part
      )
    );
  }
  if (!valid) {
    throw storageError(
      "INVALID_PATH",
      field,
      typeof value === "string" ? value : null,
      "Resolve",
      new Error("expected a non-blank, unambiguous platform path")
    );
  }
  return resolve2(base6, value);
}
function resolveHome(cwd, env, homeDir) {
  const override = homeDir ?? env.SILVERMOON_HOME;
  return override === void 0 ? { path: resolve2(homedir(), ".silvermoon"), source: "default" } : {
    path: normalizeStoragePath(override, cwd, "SILVERMOON_HOME"),
    source: "env"
  };
}
function getSilvermoonHome() {
  return resolveHome(process.cwd(), process.env).path;
}
function getUserConfigPath() {
  return join4(getSilvermoonHome(), "config.json");
}
function getDefaultProjectsDir() {
  const storage = resolveStorage({
    env: { ...process.env, SILVERMOON_LEDGER: void 0 }
  });
  assertStorage(storage, ["dataDir"]);
  return join4(storage.paths.dataDir.path, "projects");
}
function slugifyProjectName(input) {
  const cleaned = String(input || "").trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "");
  if (!cleaned) {
    throw new Error("Project slug cannot be empty.");
  }
  return cleaned;
}
function resolveLedgerDir(ledgerOption, projectSlug) {
  return requireLedger(resolveStorage({ ledgerOption, projectSlug }));
}
function readUserConfig() {
  return readConfig(getSilvermoonHome());
}
function readConfig(home) {
  const configPath = join4(home, "config.json");
  try {
    try {
      lstatSync(configPath);
    } catch (err) {
      if (err.code === "ENOENT") {
        inspectStoragePath("configHome", home);
        return { adapters: {}, configPath, exists: false };
      }
      throw err;
    }
    const text = utf8.decode(readFileSync2(configPath));
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (cause) {
      throw new Error("invalid JSON syntax", { cause });
    }
    if (!isObject(parsed) || "adapters" in parsed && !isObject(parsed.adapters)) {
      throw new Error(
        'expected a JSON object with an optional "adapters" object'
      );
    }
    return {
      ...parsed,
      adapters: parsed.adapters ?? {},
      configPath,
      exists: true
    };
  } catch (cause) {
    throw storageError(
      "INVALID_CONFIG",
      "config.json",
      configPath,
      "Read",
      cause
    );
  }
}
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function resolveStorage({
  cwd = process.cwd(),
  env = process.env,
  homeDir,
  ledgerOption,
  projectSlug
} = {}) {
  const paths = {
    configHome: null,
    dataDir: null,
    worktreeDir: null,
    archiveDir: null,
    ledger: null
  };
  const issues = [];
  let config = null;
  function capture(field, operation) {
    try {
      return operation();
    } catch (err) {
      issues.push({ field, error: err });
      return null;
    }
  }
  paths.configHome = capture(
    "configHome",
    () => resolveHome(cwd, env, homeDir)
  );
  if (paths.configHome) {
    const home = paths.configHome.path;
    config = capture("home.config", () => readConfig(home));
    if (config) {
      for (const field of directoryFields) {
        paths[field] = capture(field, () => {
          if (Object.hasOwn(config, field)) {
            if (typeof config[field] !== "string" || !config[field].trim()) {
              throw storageError(
                "INVALID_CONFIG",
                field,
                config.configPath,
                "Read",
                new Error("expected a non-blank directory string")
              );
            }
            return {
              path: normalizeStoragePath(config[field], home, field),
              source: "config"
            };
          }
          if (field === "dataDir") {
            return { path: home, source: "default", derivedFrom: "configHome" };
          }
          if (!paths.dataDir) return null;
          return {
            path: join4(
              paths.dataDir.path,
              field === "worktreeDir" ? "worktrees" : "archives"
            ),
            source: "default",
            derivedFrom: "dataDir"
          };
        });
      }
    }
  }
  paths.ledger = capture("ledger", () => {
    if (ledgerOption !== void 0 && ledgerOption !== null) {
      return {
        path: normalizeStoragePath(ledgerOption, cwd, "--ledger"),
        source: "cli"
      };
    }
    if (env.SILVERMOON_LEDGER !== void 0) {
      return {
        path: normalizeStoragePath(
          env.SILVERMOON_LEDGER,
          cwd,
          "SILVERMOON_LEDGER"
        ),
        source: "env"
      };
    }
    if (projectSlug !== void 0 && projectSlug !== null) {
      if (typeof projectSlug !== "string" || !projectSlug.trim()) {
        throw storageError(
          "INVALID_PATH",
          "--project",
          null,
          "Resolve",
          new Error("expected a project slug")
        );
      }
      const slug = slugifyProjectName(projectSlug);
      if (!paths.dataDir) return null;
      return {
        path: normalizeStoragePath(
          join4("projects", slug),
          paths.dataDir.path,
          "ledger"
        ),
        source: paths.dataDir.source,
        derivedFrom: "dataDir"
      };
    }
    return null;
  });
  return { paths, config, issues };
}
function inspectStoragePath(field, path, { write: write2 = false, noLinksBelow = null } = {}) {
  const { root } = parse(path);
  const segments = relative(root, path).split(sep).filter(Boolean);
  let current = root;
  let physical;
  let exists2 = true;
  try {
    physical = realpathSync(root);
    for (const segment of segments) {
      const parent = current;
      current = join4(current, segment);
      if (!exists2) {
        physical = join4(physical, segment);
        continue;
      }
      let stat;
      try {
        stat = lstatSync(current);
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
        accessSync(parent, constants.X_OK | (write2 ? constants.W_OK : 0));
        exists2 = false;
        physical = join4(physical, segment);
        continue;
      }
      if (stat.isSymbolicLink() && noLinksBelow && containsPath(noLinksBelow, parent)) {
        throw storageError(
          "INVALID_PATH",
          field,
          path,
          "Inspect directory",
          new Error(`unexpected redirected directory: ${current}`)
        );
      }
      if (stat.isSymbolicLink()) {
        try {
          physical = realpathSync(current);
          stat = lstatSync(physical);
        } catch (cause) {
          throw storageError(
            "INVALID_PATH",
            field,
            path,
            `Resolve redirected directory ${current}`,
            cause
          );
        }
      } else {
        physical = realpathSync(current);
      }
      if (!stat.isDirectory()) {
        throw Object.assign(new Error(`not a directory: ${current}`), {
          code: "ENOTDIR"
        });
      }
    }
    if (exists2) {
      accessSync(path, constants.X_OK | (write2 ? constants.W_OK : 0));
      physical = realpathSync(path);
    }
    return { physical, exists: exists2 };
  } catch (cause) {
    if (cause.code === "INVALID_PATH") throw cause;
    throw storageError(
      "PATH_ACCESS",
      field,
      path,
      write2 ? "Check writable directory" : "Inspect directory",
      cause
    );
  }
}
function containsPath(parent, child) {
  const rel = relative(parent, child);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}
function assertDisjoint(field, path, otherField, otherPath) {
  if (containsPath(path, otherPath) || containsPath(otherPath, path)) {
    throw storageError(
      "PATH_OVERLAP",
      field,
      path,
      "Isolate",
      new Error(`overlaps ${otherField} (${otherPath})`)
    );
  }
}
function storagePathIssues(paths, { fields = Object.keys(paths), write: write2 = [] } = {}) {
  const issues = [];
  const physical = {};
  const entries = {
    ...paths,
    projects: paths.dataDir && { path: join4(paths.dataDir.path, "projects") }
  };
  for (const [field, info] of Object.entries(entries)) {
    if (!info) continue;
    try {
      physical[field] = inspectStoragePath(field, info.path).physical;
      if (write2.includes(field))
        inspectStoragePath(field, info.path, { write: true });
    } catch (error) {
      if (fields.includes(field) || error.code === "INVALID_PATH")
        issues.push({ field, error });
    }
  }
  for (const [field, other] of [
    ["worktreeDir", "archiveDir"],
    ["worktreeDir", "projects"],
    ["worktreeDir", "ledger"],
    ["archiveDir", "projects"],
    ["archiveDir", "ledger"]
  ]) {
    if (!entries[field] || !entries[other]) continue;
    try {
      assertDisjoint(field, entries[field].path, other, entries[other].path);
      if (physical[field] && physical[other]) {
        assertDisjoint(field, physical[field], other, physical[other]);
      }
    } catch (error) {
      issues.push({ field, error });
    }
  }
  return issues;
}
function assertStorage(storage, fields, write2 = []) {
  const issue = storage.issues[0] ?? storagePathIssues(storage.paths, { fields, write: write2 })[0];
  if (issue) throw issue.error;
}
function requireLedger(storage) {
  assertStorage(storage, ["configHome", "ledger"]);
  if (storage.paths.ledger) return storage.paths.ledger.path;
  throw new Error(
    "Missing project ledger path. Provide --ledger <path>, --project <slug>, or SILVERMOON_LEDGER."
  );
}
function resolveAdapter(rawAdapterId, { skillRoot, userConfig = readUserConfig() }) {
  const id = String(rawAdapterId || "").trim();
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
import { lstatSync as lstatSync2, mkdirSync as mkdirSync3, readFileSync as readFileSync4, unlinkSync } from "node:fs";
import { dirname, join as join5 } from "node:path";

// src/cli-shared.mjs
import { readFileSync as readFileSync3, statSync as statSync2 } from "node:fs";
import { resolve as resolve3 } from "node:path";

// src/task-tags.mjs
var TASK_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
function normalizeTaskTag(value) {
  const tag = typeof value === "string" ? value.trim() : "";
  if (!TASK_TAG_RE.test(tag)) {
    throw new Error(`Invalid task tag. Tags must match ${TASK_TAG_RE}.`);
  }
  return tag.toLowerCase();
}
function normalizeTaskTags(values) {
  if (!Array.isArray(values)) throw new Error("Task tags must be an array.");
  return [...new Set(Array.from(values, normalizeTaskTag))].sort();
}

// src/cli-shared.mjs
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
    "close-task": Object.freeze([
      Object.freeze({ key: "reason", required: true })
    ]),
    "reopen-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true })
    ]),
    "pause-runner": Object.freeze([
      Object.freeze({ key: "reason", required: false })
    ]),
    "set-role-model": Object.freeze([
      Object.freeze({ key: "reason", required: false })
    ]),
    "set-soul": Object.freeze([
      Object.freeze({ key: "from", required: false }),
      Object.freeze({ key: "patch", required: false })
    ]),
    "set-preferences": Object.freeze([
      Object.freeze({ key: "from", required: false }),
      Object.freeze({ key: "patch", required: false })
    ])
  }),
  worker: Object.freeze({
    "block-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true })
    ]),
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
  "from",
  "patch"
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
  if (!Object.hasOwn(flags, key)) {
    Object.defineProperty(flags, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true
    });
  } else if (Array.isArray(flags[key])) {
    flags[key].push(val);
  } else {
    flags[key] = [flags[key], val];
  }
}
var CREATE_TASK_LISTS = ["tags", "depends-on", "related"];
var TAG_OPTIONS = /* @__PURE__ */ new Set(["tags", "add", "remove"]);
var REPEATABLE_OPTIONS = {
  master: /* @__PURE__ */ new Map([
    ["wait-event", ["on"]],
    ["create-task", CREATE_TASK_LISTS],
    ["tag-task", ["add", "remove"]],
    ["configure-tower", ["skip", "enable"]],
    ["set-stage-approvers", ["approvers"]],
    ["import-preset", ["rename"]]
  ]),
  worker: /* @__PURE__ */ new Map([
    ["create-task", CREATE_TASK_LISTS],
    ["enable-stage", ["stage"]],
    ["add-approver", ["approver"]]
  ])
};
function invalidArgument(message2) {
  return Object.assign(new Error(message2), { code: "INVALID_ARGUMENT" });
}
function readRepeatableOptions(cli, command, flags, args) {
  const keys = REPEATABLE_OPTIONS[cli].get(command);
  if (!keys) return {};
  if (args.length) {
    const supplied = keys.filter((key) => Object.hasOwn(flags, key));
    const options = (supplied.length ? supplied : keys).map((key) => `--${key}`).join(" / ");
    throw invalidArgument(
      `${command}: unexpected argument ${JSON.stringify(args[0])}. Repeat the option (${options}) with one value per occurrence.`
    );
  }
  return Object.fromEntries(
    keys.map((key) => {
      const raw = flags[key];
      const values = raw === void 0 ? [] : Array.isArray(raw) ? raw : [raw];
      return [
        key,
        values.map((value) => {
          if (typeof value !== "string" || !value.trim()) {
            throw invalidArgument(
              `Each --${key} requires one non-empty value.`
            );
          }
          if (value.includes(",")) {
            throw invalidArgument(
              `--${key} does not accept commas. Repeat --${key} with one value per occurrence.`
            );
          }
          if (TAG_OPTIONS.has(key)) {
            try {
              return normalizeTaskTag(value);
            } catch (error) {
              throw invalidArgument(`--${key}: ${error.message}`);
            }
          }
          return value.trim();
        })
      ];
    })
  );
}
function getFlagString(flags, key, fallback = null) {
  const v = flags[key];
  if (v === void 0 || v === false || v === true) return fallback;
  return Array.isArray(v) ? String(v[v.length - 1]) : String(v);
}
function getStrictOptionalString(flags, key, { allowEmpty = false } = {}) {
  const raw = flags[key];
  if (raw === void 0) return void 0;
  if (Array.isArray(raw)) {
    throw new Error(`Flag --${key} cannot be specified more than once.`);
  }
  if (typeof raw !== "string") {
    throw new Error(`Flag --${key} requires a value.`);
  }
  if (!allowEmpty && !raw.trim()) {
    throw new Error(`Flag --${key} requires a non-empty value.`);
  }
  return raw;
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
function getRunnerConcurrencyFlag(flags, { optional = false } = {}) {
  const raw = flags.concurrency;
  if (optional && !Object.hasOwn(flags, "concurrency")) return void 0;
  const value = Number(typeof raw === "string" ? raw : NaN);
  if (typeof raw !== "string" || !raw || /[^0-9]/.test(raw) || !Number.isSafeInteger(value) || value < 1) {
    throw Object.assign(
      new Error(
        "--concurrency must be a decimal integer in 1..9007199254740991."
      ),
      { code: "INVALID_ARGUMENT" }
    );
  }
  return value;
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

// src/soul.mjs
var SOUL_FILENAME = "soul.md";
function makeSoulError(code6, message2) {
  const err = new Error(message2);
  err.code = code6;
  return err;
}
function getUserSoulPath() {
  return join5(getSilvermoonHome(), SOUL_FILENAME);
}
function normalizeSoulText(text) {
  return text.replace(/\r\n?/g, "\n").trim();
}
function isRegularSoulFile(path) {
  try {
    const stat = lstatSync2(path);
    if (stat.isSymbolicLink()) {
      throw makeSoulError(
        "SOUL_SYMLINK_FORBIDDEN",
        `Soul file must not be a symbolic link: ${path}. Remove or replace it manually.`
      );
    }
    if (!stat.isFile()) {
      throw makeSoulError(
        "SOUL_NOT_A_FILE",
        `Soul path must be a regular file: ${path}. Remove or replace it manually.`
      );
    }
    return true;
  } catch (err) {
    if (err?.code === "ENOENT") return false;
    throw err;
  }
}
function readSoul(path, read6) {
  try {
    return read6();
  } catch (err) {
    if (err?.code === "SOUL_SYMLINK_FORBIDDEN" || err?.code === "SOUL_NOT_A_FILE") {
      throw err;
    }
    throw makeSoulError(
      err?.code ?? "SOUL_READ_FAILED",
      `Cannot read Soul file ${path}: ${err.message}. Fix permissions or UTF-8 encoding, or run \`silvermoon set-soul --clear\`.`
    );
  }
}
function readSoulBytes(path, present2 = readSoul(path, () => isRegularSoulFile(path))) {
  return present2 ? readSoul(path, () => readFileSync4(path)) : null;
}
function soulView(path, bytes) {
  if (bytes === null) {
    return { path, present: false, active: false, effective: "" };
  }
  const effective = readSoul(
    path,
    () => normalizeSoulText(decodeStrictUtf8(bytes, `Soul file ${path}`))
  );
  return { path, present: true, active: effective.length > 0, effective };
}
function readUserSoulFile(path) {
  return soulView(path, readSoulBytes(path));
}
function soulReplacement(text) {
  const body = normalizeSoulText(text);
  return body ? `${body}
` : null;
}
function commitSoul(path, content, present2) {
  if (content !== null) {
    mkdirSync3(dirname(path), { recursive: true });
    atomicWriteSync(path, content, { mode: 384 });
  } else if (present2) {
    try {
      unlinkSync(path);
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
  }
  return { path, cleared: content === null };
}
function resolveSoul() {
  if (arguments.length !== 0) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "resolveSoul does not accept arguments."
    );
  }
  return readUserSoulFile(getUserSoulPath());
}
function setSoul(options = {}) {
  if (arguments.length > 1 || options === null || typeof options !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(options)) || Reflect.ownKeys(options).some((key) => key !== "text" && key !== "clear")) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "setSoul accepts only a Soul options object with text or clear."
    );
  }
  const { text, clear = false } = options;
  if (clear === true === (text !== void 0) || typeof clear !== "boolean") {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "Specify exactly one of --from <file|-> or --clear."
    );
  }
  if (text !== void 0 && typeof text !== "string") {
    throw makeSoulError("INVALID_SOUL_TEXT", "Soul text must be a string.");
  }
  const path = getUserSoulPath();
  return commitSoul(
    path,
    clear ? null : soulReplacement(text),
    isRegularSoulFile(path)
  );
}

// src/preferences.mjs
import { mkdirSync as mkdirSync4, readFileSync as readFileSync5, unlinkSync as unlinkSync2 } from "node:fs";
import { dirname as dirname2, join as join6 } from "node:path";

// src/interaction-files.mjs
import { lstatSync as lstatSync3 } from "node:fs";
import { basename } from "node:path";
function interactionWriteHint(cause) {
  const hint = "Check directory permissions and free space, then retry.";
  if (cause?.cleanupError) {
    return `${cause.code}: could not remove staging file ${basename(cause.stagingPath)} from the configuration directory (${cause.cleanupError.code}). ${hint}`;
  }
  return cause?.syscall === "rename" ? `${cause.code}: ${hint}` : hint;
}
function lstatIfPresent(path) {
  try {
    return lstatSync3(path, { bigint: true });
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

// src/preferences.mjs
function preferencesError(action, code6, hint) {
  return Object.assign(new Error(`${action} ${code6}: ${hint}`), { code: code6 });
}
function invalidOptions(action) {
  return preferencesError(
    action,
    "INVALID_OPTIONS",
    "Use the user-only interface; specify either text or clear for updates."
  );
}
function preferencesReplacement(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}
function preferencesPath(action) {
  try {
    return join6(getSilvermoonHome(), "preferences.md");
  } catch {
    throw preferencesError(
      action,
      "INVALID_HOME",
      "Set SILVERMOON_HOME to a valid directory."
    );
  }
}
function inspectPreferences(action, path) {
  let stat;
  try {
    stat = lstatIfPresent(path);
  } catch {
    throw preferencesError(
      action,
      "ACCESS_FAILED",
      "Check directory and file permissions."
    );
  }
  if (stat && !stat.isFile()) {
    throw preferencesError(
      action,
      "NOT_REGULAR_FILE",
      "Remove the non-regular entry; use a regular file, not a link."
    );
  }
  return stat !== null;
}
function readPreferencesBytes(action, path, present2 = inspectPreferences(action, path)) {
  if (!present2) return null;
  try {
    return readFileSync5(path);
  } catch {
    throw preferencesError(
      action,
      "READ_FAILED",
      "Check permissions or use --clear to remove the file."
    );
  }
}
function preferencesView(bytes) {
  if (bytes === null) return { present: false, active: false, effective: "" };
  let effective;
  try {
    effective = preferencesReplacement(decodeStrictUtf8(bytes));
  } catch {
    throw preferencesError(
      "show-preferences",
      "INVALID_UTF8",
      "Save the file as UTF-8 or use --clear."
    );
  }
  return { present: true, active: Boolean(effective.trim()), effective };
}
function resolvePreferences(...args) {
  const action = "show-preferences";
  if (args.length) throw invalidOptions(action);
  return preferencesView(readPreferencesBytes(action, preferencesPath(action)));
}
function validateUpdateOptions(options, allowed) {
  if (!options || typeof options !== "object" || ![null, Object.prototype].includes(Object.getPrototypeOf(options)) || Reflect.ownKeys(options).some((key) => !allowed.includes(key)) || options.clear !== void 0 && typeof options.clear !== "boolean") {
    throw invalidOptions("set-preferences");
  }
}
function commitPreferences(path, content, present2) {
  const action = "set-preferences";
  if (content !== null) {
    try {
      mkdirSync4(dirname2(path), { recursive: true });
      atomicWriteSync(path, content, { mode: 384 });
    } catch (cause) {
      throw Object.assign(
        preferencesError(action, "WRITE_FAILED", interactionWriteHint(cause)),
        { cause }
      );
    }
  } else if (present2) {
    try {
      unlinkSync2(path);
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw preferencesError(
          action,
          "CLEAR_FAILED",
          "Check directory permissions and retry --clear."
        );
      }
    }
  }
  return { cleared: content === null };
}
function preparePreferencesUpdate(options = {}) {
  const action = "set-preferences";
  validateUpdateOptions(options, ["clear"]);
  const { clear = false } = options;
  const path = preferencesPath(action);
  inspectPreferences(action, path);
  return (text) => {
    if (clear ? text !== void 0 : typeof text !== "string") {
      throw invalidOptions(action);
    }
    return commitPreferences(
      path,
      clear ? null : preferencesReplacement(text),
      inspectPreferences(action, path)
    );
  };
}
function setPreferences(options = {}) {
  validateUpdateOptions(options, ["clear", "text"]);
  const { text, clear } = options;
  if (clear ? text !== void 0 : typeof text !== "string") {
    throw invalidOptions("set-preferences");
  }
  return preparePreferencesUpdate({ clear })(text);
}

// src/interaction-documents.mjs
import { basename as basename4, dirname as dirname5, join as join10 } from "node:path";

// src/events.mjs
import { createHash as createHash2, randomUUID as randomUUID3 } from "node:crypto";
import { spawn } from "node:child_process";
import {
  existsSync as existsSync3,
  lstatSync as lstatSync6,
  mkdirSync as mkdirSync6,
  readdirSync as readdirSync4,
  readFileSync as readFileSync6,
  realpathSync as realpathSync3,
  unlinkSync as unlinkSync4
} from "node:fs";
import net from "node:net";
import { basename as basename3, dirname as dirname4, join as join9, resolve as resolve5 } from "node:path";

// src/project-maintenance.mjs
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID as randomUUID2 } from "node:crypto";
import {
  lstatSync as lstatSync4,
  mkdirSync as mkdirSync5,
  readdirSync as readdirSync3,
  realpathSync as realpathSync2,
  rmdirSync,
  unlinkSync as unlinkSync3,
  writeFileSync as writeFileSync3
} from "node:fs";
import { basename as basename2, dirname as dirname3, join as join7, resolve as resolve4 } from "node:path";
var RESTORE_MARKER = ".restore-incomplete";
var writers = new AsyncLocalStorage();
function namespace(ledger) {
  const parent = dirname3(ledger);
  const name6 = basename2(ledger).normalize("NFC").toLowerCase();
  const key = createHash("sha256").update(name6).digest("hex");
  return { parent, prefix: `.silvermoon-${key}-` };
}
function busy() {
  return Object.assign(
    new Error(
      "Project maintenance or writers are active; verify any residual markers before retrying."
    ),
    {
      code: "LOCK_BUSY"
    }
  );
}
function ledgerIdentity(path) {
  const stat = lstatSync4(path, { bigint: true, throwIfNoEntry: false });
  if (!stat?.isDirectory()) throw busy();
  return `${stat.dev}:${stat.ino}`;
}
function assertSameLedger(path, identity7) {
  if (ledgerIdentity(path) !== identity7) throw busy();
}
function assertNoMaintenance(parent, prefix) {
  if (lstatSync4(join7(parent, `${prefix}maintenance`), { throwIfNoEntry: false }))
    throw busy();
}
function guardProjectAccess(ledgerDir) {
  const requested = resolve4(ledgerDir);
  const ledger = realpathSync2(requested);
  const { parent, prefix } = namespace(ledger);
  const identity7 = ledgerIdentity(ledger);
  const check = () => {
    const lease = writers.getStore()?.get(ledger);
    if (!lease?.open || lease.identity !== identity7)
      assertNoMaintenance(parent, prefix);
    assertSameLedger(ledger, identity7);
    if (realpathSync2(requested) !== ledger || lstatSync4(join7(ledger, RESTORE_MARKER), { throwIfNoEntry: false }))
      throw busy();
  };
  check();
  return { check, ledger, parent, prefix, identity: identity7 };
}
async function withProjectWriter(ledgerDir, fn) {
  const { check, ledger, parent, prefix, identity: identity7 } = guardProjectAccess(ledgerDir);
  const active = writers.getStore();
  if (active?.get(ledger)?.open) return fn(check);
  const marker = join7(parent, `${prefix}writer-${randomUUID2()}`);
  writeFileSync3(marker, `${process.pid}
`, { flag: "wx", mode: 384 });
  const lease = { identity: identity7, open: true };
  try {
    check();
    return await writers.run(
      new Map(active).set(ledger, lease),
      () => fn(check)
    );
  } finally {
    lease.open = false;
    unlinkSync3(marker);
  }
}
async function withProjectMaintenance(ledgerDir, phase, fn) {
  const { parent, prefix } = namespace(resolve4(ledgerDir));
  const physical = realpathSync2(parent);
  const ledger = join7(physical, basename2(ledgerDir));
  const gate = join7(physical, `${prefix}maintenance`);
  try {
    mkdirSync5(gate, { mode: 448 });
  } catch (error) {
    if (error.code === "EEXIST") throw busy();
    throw error;
  }
  const record = join7(gate, "owner.json");
  let recorded = false;
  try {
    writeFileSync3(
      record,
      JSON.stringify({ token: randomUUID2(), pid: process.pid, phase }),
      {
        flag: "wx",
        mode: 384
      }
    );
    recorded = true;
    if (readdirSync3(physical).some((name6) => name6.startsWith(`${prefix}writer-`)))
      throw busy();
    return await fn(ledger);
  } finally {
    if (recorded) unlinkSync3(record);
    rmdirSync(gate);
  }
}
async function withProjectInitialization(ledgerDir, fn) {
  const path = resolve4(ledgerDir);
  mkdirSync5(dirname3(path), { recursive: true });
  return withProjectMaintenance(path, "init", async (ledger) => {
    if (lstatSync4(ledger, { throwIfNoEntry: false })) ledgerIdentity(ledger);
    else mkdirSync5(ledger, { mode: 448 });
    if (lstatSync4(join7(ledger, RESTORE_MARKER), { throwIfNoEntry: false }))
      throw busy();
    const lease = { identity: ledgerIdentity(ledger), open: true };
    try {
      return await writers.run(/* @__PURE__ */ new Map([[ledger, lease]]), fn);
    } finally {
      lease.open = false;
    }
  });
}
function projectWriter(fn) {
  return (options) => withProjectWriter(options.ledgerDir, () => fn(options));
}

// src/runner-status.mjs
import {
  constants as constants2,
  closeSync as closeSync2,
  fstatSync,
  lstatSync as lstatSync5,
  openSync as openSync2,
  readSync
} from "node:fs";
import { join as join8 } from "node:path";
var RUNNER_LOCK_FILENAME = ".runner.lock";
var LOCK_READ_LIMIT = 16 * 1024 + 1;
var LOCK_DECODER = new TextDecoder("utf-8", { fatal: true });
function readRunnerLockBytes(lockPath) {
  const entry = lstatSync5(lockPath, { bigint: true });
  if (!entry.isFile()) throw new Error("Runner lock is not a regular file.");
  const fd = openSync2(
    lockPath,
    constants2.O_RDONLY | constants2.O_NOFOLLOW | constants2.O_NONBLOCK
  );
  try {
    const opened = fstatSync(fd, { bigint: true });
    const current = lstatSync5(lockPath, { bigint: true });
    if (!opened.isFile() || !current.isFile()) {
      throw new Error("Runner lock is not a regular file.");
    }
    if (opened.dev !== entry.dev || opened.ino !== entry.ino || opened.dev !== current.dev || opened.ino !== current.ino) {
      const error = new Error("Runner lock changed during open.");
      error.code = "LOCK_CHANGED";
      throw error;
    }
    const bytes = Buffer.alloc(LOCK_READ_LIMIT);
    let length6 = 0;
    while (length6 < bytes.length) {
      const count = readSync(fd, bytes, length6, bytes.length - length6, null);
      if (!count) break;
      length6 += count;
    }
    return bytes.subarray(0, length6);
  } finally {
    closeSync2(fd);
  }
}
function parseRunnerLockBytes(bytes) {
  if (bytes.length >= LOCK_READ_LIMIT)
    throw new Error("Runner lock is too large.");
  return JSON.parse(LOCK_DECODER.decode(bytes));
}
function isIsoTimestamp(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(
    value
  );
  const ms = Date.parse(value);
  return match !== null && Number.isFinite(ms) && new Date(ms).toISOString() === `${match[1]}.${(match[2] ?? "").padEnd(3, "0")}Z`;
}
function readRunnerLock(lockPath, readLockBytes) {
  let bytes;
  try {
    bytes = readLockBytes(lockPath);
  } catch (error) {
    if (error?.code === "ENOENT") return { status: "stopped" };
    return {
      status: "unknown",
      diagnostic: error?.code === "LOCK_CHANGED" ? "lock-changing" : "lock-unreadable"
    };
  }
  let meta;
  try {
    meta = parseRunnerLockBytes(bytes);
  } catch {
    return { status: "unknown", diagnostic: "lock-invalid" };
  }
  if (meta && typeof meta === "object" && !Array.isArray(meta) && typeof meta.ownerToken === "string" && meta.ownerToken.trim() && Number.isInteger(meta.pid) && meta.pid > 0 && meta.pid <= 2147483647 && isIsoTimestamp(meta.createdAt) && isIsoTimestamp(meta.renewedAt) && Number.isFinite(meta.leaseMs) && meta.leaseMs > 0 && (!Object.hasOwn(meta, "startedAt") || meta.startedAt === meta.createdAt) && (!Object.hasOwn(meta, "adapter") || typeof meta.adapter === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(meta.adapter)) && (!Object.hasOwn(meta, "concurrency") || Number.isSafeInteger(meta.concurrency) && meta.concurrency > 0) && (!Object.hasOwn(meta, "activeWorkers") || Number.isSafeInteger(meta.activeWorkers) && meta.activeWorkers >= 0)) {
    return { meta };
  }
  return { status: "unknown", diagnostic: "lock-invalid" };
}
function inspectRunner(ledgerDir, { paused, reason, updatedAt }, {
  now = Date.now(),
  probePid = (pid) => process.kill(pid, 0),
  readLockBytes = readRunnerLockBytes,
  expectedOwnerToken
} = {}) {
  if (typeof paused !== "boolean") {
    throw new Error("Invalid runner pause state in project ledger.");
  }
  const lockPath = join8(ledgerDir, RUNNER_LOCK_FILENAME);
  const report = (status, fields = {}) => ({
    paused,
    reason,
    updatedAt,
    status,
    running: status === "unknown" ? null : status === "running",
    pid: null,
    startedAt: null,
    uptimeMs: null,
    adapter: null,
    concurrency: null,
    activeWorkers: null,
    diagnostic: null,
    ...fields
  });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { meta, status, diagnostic } = readRunnerLock(
      lockPath,
      readLockBytes
    );
    if (!meta) {
      if (diagnostic === "lock-changing") continue;
      return report(status, { diagnostic: diagnostic ?? null });
    }
    let probeFailure;
    try {
      probePid(meta.pid);
    } catch (error) {
      probeFailure = error?.code ?? "PROBE_FAILED";
    }
    const confirmed = readRunnerLock(lockPath, readLockBytes);
    const current = confirmed.meta;
    if (!current || current.ownerToken !== meta.ownerToken || current.pid !== meta.pid) {
      continue;
    }
    if (expectedOwnerToken !== void 0 && current.ownerToken !== expectedOwnerToken) {
      return report("unknown", { diagnostic: "lock-owner-changed" });
    }
    if (probeFailure === "ESRCH") {
      return report("stale", { pid: meta.pid, diagnostic: "stale-lock" });
    }
    if (probeFailure) {
      return report("unknown", {
        diagnostic: probeFailure === "EPERM" ? "probe-denied" : "probe-failed"
      });
    }
    if (now - Date.parse(current.renewedAt) > current.leaseMs) {
      return report("unknown", { diagnostic: "renewal-expired" });
    }
    const startedAt = current.startedAt ?? current.createdAt;
    return report("running", {
      pid: current.pid,
      startedAt,
      uptimeMs: Math.max(0, now - Date.parse(startedAt)),
      adapter: current.adapter ?? null,
      concurrency: current.adapter ? current.concurrency ?? null : null,
      activeWorkers: current.adapter && current.concurrency ? current.activeWorkers ?? null : null,
      diagnostic: current.adapter && current.concurrency ? null : "legacy-config-unavailable"
    });
  }
  return report("unknown", { diagnostic: "lock-changing" });
}
function isConfirmedRunner({ paused, status, diagnostic }) {
  return !paused && status === "running" && diagnostic === null;
}
function formatUptime(ms) {
  if (ms === null) return "unknown";
  const seconds = Math.floor(ms / 1e3);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60);
  if (hours)
    return `${hours}h ${String(minutes).padStart(2, "0")}m ${remainder.padStart(2, "0")}s`;
  if (minutes) return `${minutes}m ${remainder.padStart(2, "0")}s`;
  return `${remainder}s`;
}
function formatRunnerStatus({ runner }) {
  return [
    `Runner: ${runner.status}`,
    `Paused: ${runner.paused ? "yes" : "no"}`,
    ...runner.reason ? [`Pause reason: ${runner.reason}`] : [],
    `PID: ${runner.pid ?? "unknown"}`,
    `Started at: ${runner.startedAt ?? "unknown"}`,
    `Uptime: ${formatUptime(runner.uptimeMs)}`,
    `Adapter: ${runner.adapter ?? "unknown"}`,
    `Concurrency: ${runner.concurrency ?? "unknown"}`,
    `Active workers: ${runner.activeWorkers ?? "unknown"}`,
    `Diagnostic: ${runner.diagnostic ?? "none"}`
  ].join("\n");
}

// src/dependency-graph.mjs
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

// src/errors.mjs
function makeError(code6, message2, details = null) {
  const err = new Error(message2);
  err.code = code6;
  if (details) err.details = details;
  return err;
}

// src/task-priority.mjs
var TASK_PRIORITIES = Object.freeze([
  "urgent",
  "high",
  "normal",
  "low"
]);
var DEFAULT_TASK_PRIORITY = "normal";
function validateTaskPriority(priority) {
  if (!TASK_PRIORITIES.includes(priority)) {
    throw makeError(
      "INVALID_ARGUMENT",
      `Task priority must be one of: ${TASK_PRIORITIES.join(", ")}.`
    );
  }
  return priority;
}
function taskPriorityRank(priority) {
  return TASK_PRIORITIES.indexOf(validateTaskPriority(priority));
}
function assertMasterTaskPriority(actor, isWorker = false) {
  if (isWorker || actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can specify task priority.");
  }
}

// src/tower.mjs
var EVENT_SCHEMA_VERSION = 1;
var SNAPSHOT_SCHEMA_VERSION = 1;
var DISPATCH_FAILURE_THRESHOLD = 2;
var KNOWN_EVENT_TYPES = /* @__PURE__ */ new Set([
  "project.initialized",
  "preset.imported",
  "role.defined",
  "role.retired",
  "role.model.set",
  "template.defined",
  "wiki.updated",
  "task.created",
  "task.priority.set",
  "task.tags.updated",
  "task.dependencies.updated",
  "task.tower.set",
  "task.workspace.set",
  "task.activated",
  "task.deactivated",
  "task.closed",
  "task.tower.configured",
  "task.stage.approvers.set",
  "task.stage.inserted",
  "task.stage.updated",
  "task.stage.reopened",
  "stage.dispatch.failed",
  "stage.blocked",
  "stage.proposed",
  "stage.approved",
  "stage.rejected",
  "directive.added",
  "directive.retired",
  "runner.paused",
  "runner.concurrency.set",
  "runner.resumed"
]);
function isTerminalStatus(status) {
  return status === "completed" || status === "closed";
}
function assertTaskNotClosed(task) {
  if (task?.status === "closed") {
    throw makeError(
      "INVALID_STATE",
      `Task ${task.id} is closed and cannot be reopened or changed.`
    );
  }
}
function isCanonicalTaskId(value) {
  return typeof value === "string" && /^[1-9][0-9]*$/.test(value);
}
function validateTaskPriorityChange(state, actor, { taskId: taskId2, priority }) {
  assertMasterTaskPriority(actor);
  if (!isCanonicalTaskId(taskId2)) {
    throw makeError(
      "INVALID_ARGUMENT",
      "set-task-priority requires --task <id> (a positive integer)."
    );
  }
  const task = state.tasks.get(taskId2);
  if (!task) throw makeError("TASK_NOT_FOUND", `Unknown task "${taskId2}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId2} is "${task.status}"; only backlog or active tasks can change priority.`
    );
  }
  validateTaskPriority(priority);
  return task;
}
function getIncompleteDependencies(state, task) {
  return (task.dependsOn ?? []).map(String).filter((id) => !isTerminalStatus(state.tasks.get(id)?.status));
}
function requireEditableDependencyTask(state, taskId2) {
  if (!isCanonicalTaskId(taskId2)) {
    throw new Error("Expected --task <id> with a positive decimal task ID.");
  }
  const task = state.tasks.get(taskId2);
  if (!task) throw new Error(`Unknown task "${taskId2}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId2} is ${task.status}; terminal task dependencies cannot be changed.`
    );
  }
  return task;
}
function dependencyCycleError(cycle) {
  return makeError(
    "DEPENDENCY_CYCLE",
    `Joint dependency cycle detected: ${cycle.join(" -> ")}`,
    { cycle }
  );
}
function assertDependencyTargets(state, taskId2, ids) {
  for (const id of ids) {
    if (id === taskId2) throw dependencyCycleError([taskId2, taskId2]);
    if (!state.tasks.has(id))
      throw new Error(`Unknown dependency task "${id}".`);
  }
}
function validateDependencyUpdate(state, actor, { taskId: taskId2, dependsOn }) {
  if (actor !== "silvermoon") {
    throw new Error("task.dependencies.updated requires the silvermoon actor.");
  }
  const task = requireEditableDependencyTask(state, taskId2);
  if (!Array.isArray(dependsOn) || ![...dependsOn].every(isCanonicalTaskId) || new Set(dependsOn).size !== dependsOn.length) {
    throw new Error(
      "Expected dependsOn to be an array of unique canonical task IDs."
    );
  }
  assertDependencyTargets(state, taskId2, dependsOn);
  const { cycle } = detectJointDependencyCycle(
    [...state.tasks.values()].map(
      (t) => t === task ? { ...t, dependsOn } : t
    )
  );
  if (cycle) {
    const start = cycle.indexOf(taskId2);
    throw dependencyCycleError(
      start > 0 ? [...cycle.slice(start, -1), ...cycle.slice(0, start + 1)] : cycle
    );
  }
  return task;
}
function parseTaskResolution(spec) {
  if (spec === "wont-fix" || spec === "obsolete") {
    return { resolution: spec, targetTaskId: null };
  }
  if (typeof spec === "string") {
    const [resolution, targetTaskId, ...extra] = spec.split(":");
    if ((resolution === "resolved-in" || resolution === "duplicate-to") && isCanonicalTaskId(targetTaskId) && extra.length === 0) {
      return { resolution, targetTaskId };
    }
  }
  throw makeError(
    "INVALID_ARGUMENT",
    "--resolution must be resolved-in:<taskId>, duplicate-to:<taskId>, wont-fix, or obsolete."
  );
}
function validateTaskClosure(state, actor, { taskId: taskId2, resolution, targetTaskId, reason }) {
  const task = state.tasks.get(taskId2);
  if (!task) throw makeError("TASK_NOT_FOUND", `Unknown task "${taskId2}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId2} is "${task.status}"; only backlog or active tasks can be closed.`
    );
  }
  if (actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can close a task.");
  }
  if (typeof reason !== "string" || !reason.trim()) {
    throw makeError(
      "INVALID_TEXT_INPUT",
      "close-task requires a non-blank --reason."
    );
  }
  if (resolution === "wont-fix" || resolution === "obsolete") {
    if (targetTaskId === null) return task;
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution ${resolution} cannot reference a target task.`
    );
  }
  if (resolution !== "resolved-in" && resolution !== "duplicate-to" || !isCanonicalTaskId(targetTaskId) || targetTaskId === taskId2) {
    throw makeError(
      "INVALID_ARGUMENT",
      "--resolution must reference another task in this project."
    );
  }
  const target = state.tasks.get(targetTaskId);
  if (!target) {
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution references unknown task "${targetTaskId}".`
    );
  }
  if (resolution === "resolved-in" ? target.status !== "completed" : target.status !== "backlog" && target.status !== "active" && target.status !== "completed") {
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution ${resolution} cannot reference task ${targetTaskId} in status "${target.status}".`
    );
  }
  return task;
}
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
function validateStoredTags(values) {
  const tags = normalizeTaskTags(values);
  if (tags.length !== values.length || tags.some((tag, index) => tag !== values[index])) {
    throw new Error("Stored task tags must be normalized, unique and sorted.");
  }
  return tags;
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
function clearDispatchBlock(task, matches = () => true) {
  for (const key of ["dispatchFailure", "stageBlock"]) {
    if (task[key] && matches(task[key].stageId)) delete task[key];
  }
}
function invalidateStagesFrom(task, startIndex) {
  if (!task?.tower?.stages) return;
  for (let i = startIndex; i < task.tower.stages.length; i += 1) {
    const s = task.tower.stages[i];
    clearDispatchBlock(task, (id) => id === s.stageId);
    s.currentProposalId = null;
    s.currentConsensusId = null;
    s.consensusPolicyRevision = null;
  }
}
function currentStageIndex(task) {
  return task?.tower?.stages.findIndex(
    (stage, i) => !stage.skipped && !isStageConsensusValid(task, i)
  ) ?? -1;
}
function currentWorkerAction(task, stageIndex, role) {
  if (task?.status !== "active" || stageIndex < 0 || stageIndex !== currentStageIndex(task) || role === "user")
    return null;
  const stage = task.tower.stages[stageIndex];
  const status = deriveStageStatus(task, stageIndex);
  if (status === "pending" || status === "rejected") {
    return role === stage.proposer ? "propose" : null;
  }
  if (status === "proposed" && stage.approvers.includes(role) && !stage.reviews.some(
    (r) => r.proposalId === stage.currentProposalId && r.approver === role && r.decision === "approved"
  ))
    return "review";
  return null;
}
function validateStageReason(reason) {
  if (typeof reason !== "string" || !reason.trim() || Buffer.byteLength(reason, "utf8") > 4096) {
    throw makeError(
      "INVALID_TEXT_INPUT",
      "--reason must contain non-blank UTF-8 text (at most 4096 bytes)."
    );
  }
}
function validateBlockTarget(task, stageIndex, targetStageId) {
  if (targetStageId === null) return;
  const index = task.tower.stages.findIndex((s) => s.stageId === targetStageId);
  if (index < 0 || index > stageIndex || index !== stageIndex && !isStageConsensusValid(task, index) || task.tower.stages[index].skipped) {
    throw makeError(
      "INVALID_STAGE",
      "The suggested target must be this stage or a valid, non-skipped upstream stage."
    );
  }
}
function stageReopenInfo(task, stageId) {
  const index = task?.tower?.stages.findIndex((s) => s.stageId === stageId) ?? -1;
  if (!task) throw makeError("TASK_NOT_FOUND", "Unknown task.");
  if (index < 0)
    throw makeError("INVALID_STAGE", `Unknown stage "${stageId}".`);
  const stage = task.tower.stages[index];
  const current = currentStageIndex(task);
  if (task.status !== "active" && task.status !== "completed" || stage.skipped || !(isStageConsensusValid(task, index) || index === current && (stage.currentProposalId !== null || task.stageBlock?.stageId === stageId))) {
    throw makeError(
      "INVALID_STATE",
      `Task ${task.id} stage "${stageId}" has no current work or consensus to reopen.`
    );
  }
  const blockedIndex = task.tower.stages.findIndex(
    (s) => s.stageId === task.stageBlock?.stageId
  );
  return {
    index,
    previousProposalId: stage.currentProposalId,
    previousConsensusId: stage.currentConsensusId,
    blockSeq: blockedIndex >= index ? task.stageBlock.seq : null
  };
}
function applyDispatchBlock(state, ev, p) {
  const task = state.tasks.get(p.taskId);
  const idx = currentStageIndex(task);
  const stage = task?.tower?.stages[idx];
  const failed = ev.type === "stage.dispatch.failed";
  const attempts = task?.dispatchFailure;
  if (!isCanonicalTaskId(p.taskId) || !stage || stage.stageId !== p.stageId || !state.roles.has(p.role) || !["propose", "review"].includes(p.action) || currentWorkerAction(task, idx, p.role) !== p.action || task.stageBlock || task.dispatchEpoch !== p.dispatchEpoch || stage.currentProposalId !== p.proposalId || typeof p.dispatchId !== "string" || !p.dispatchId.trim() || attempts?.dispatchId === p.dispatchId || ev.actor !== (failed ? "silvermoon" : p.role) || idx === getEffectiveWaitStageIndex(task) && !areAllBlockingChildrenTerminal(state, task.id) || !(task.dependsOn || []).every(
    (id) => isTerminalStatus(state.tasks.get(id)?.status)
  )) {
    throw makeError(
      "STALE_DISPATCH",
      "Cannot record a block or failure for this dispatch."
    );
  }
  if (failed) {
    if (!["blocked", "failed"].includes(p.outcome) || !(p.exitCode === null || Number.isSafeInteger(p.exitCode)) || !(p.signal === null || typeof p.signal === "string" && /^SIG[A-Z0-9]+$/.test(p.signal))) {
      throw makeError("INVALID_STATE", "Invalid dispatch failure outcome.");
    }
    const count = (attempts?.stageId === p.stageId && attempts.action === p.action ? attempts.count : 0) + 1;
    task.dispatchFailure = { ...p, count, seq: ev.seq };
    if (count === DISPATCH_FAILURE_THRESHOLD) {
      task.stageBlock = {
        stageId: p.stageId,
        action: p.action,
        role: p.role,
        seq: ev.seq,
        source: "dispatch-stalled",
        targetStageId: null,
        lastOutcome: p.outcome
      };
    }
  } else {
    validateStageReason(p.reason);
    validateBlockTarget(task, idx, p.targetStageId);
    delete task.dispatchFailure;
    task.stageBlock = {
      stageId: p.stageId,
      action: p.action,
      role: p.role,
      dispatchId: p.dispatchId,
      seq: ev.seq,
      source: "worker-blocked",
      targetStageId: p.targetStageId,
      reason: p.reason
    };
  }
}
function getBlockingChildren(rawState, taskId2) {
  const children = [];
  for (const t of rawState.tasks.values()) {
    if (t.parentId === taskId2 && t.blocksParent) {
      children.push(t);
    }
  }
  children.sort((a, b) => compareTaskIds(a.id, b.id));
  return children;
}
function areAllBlockingChildrenTerminal(rawState, taskId2) {
  for (const child of getBlockingChildren(rawState, taskId2)) {
    if (!isTerminalStatus(child.status)) return false;
  }
  return true;
}
function recomputeTaskCompletion(rawState, task) {
  if (task.status === "backlog" || task.status === "closed" || !task.tower) {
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
  if (hasActive && allConsensus && areAllBlockingChildrenTerminal(rawState, task.id)) {
    task.status = "completed";
  } else if (task.status === "completed") {
    task.status = "active";
  }
}
function nextDispatchEpoch(task) {
  if (!Number.isSafeInteger(task.dispatchEpoch) || task.dispatchEpoch < 1 || task.dispatchEpoch >= Number.MAX_SAFE_INTEGER) {
    throw makeError(
      "INVALID_STATE",
      `Cannot increment dispatchEpoch for task ${task.id}.`
    );
  }
  return task.dispatchEpoch + 1;
}
function* blockingAncestors(rawState, childTask) {
  let cur = childTask;
  const visited = /* @__PURE__ */ new Set([cur.id]);
  while (cur && cur.parentId && cur.blocksParent) {
    const parent = rawState.tasks.get(cur.parentId);
    if (!parent || parent.status === "closed" || visited.has(parent.id)) break;
    visited.add(parent.id);
    yield parent;
    cur = parent;
  }
}
function propagateBlockingChildChange(rawState, childTask, { invalidateGate }) {
  for (const parent of blockingAncestors(rawState, childTask)) {
    parent.dispatchEpoch = nextDispatchEpoch(parent);
    if (invalidateGate && parent.tower) {
      const gateIdx = getEffectiveWaitStageIndex(parent);
      if (gateIdx >= 0) {
        invalidateStagesFrom(parent, gateIdx);
      }
      if (parent.status === "completed") {
        parent.status = "active";
      }
    }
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
    const hasIncompleteChildren = !areAllBlockingChildrenTerminal(
      rawState,
      task.id
    );
    if (hasIncompleteChildren || newGateStage.currentProposalId !== null || newGateStage.currentConsensusId !== null) {
      return Math.min(earliestAffected, nextGateIdx);
    }
  }
  return earliestAffected;
}
function recordDirectiveAck(rawState, taskId2, role, ackDirectiveSeq) {
  if (!taskId2 || !role || !Number.isInteger(ackDirectiveSeq) || ackDirectiveSeq <= 0) {
    return;
  }
  const key = `${taskId2}:${role}`;
  const prev = rawState.directiveWatermarks.get(key) || 0;
  if (ackDirectiveSeq > prev) {
    rawState.directiveWatermarks.set(key, ackDirectiveSeq);
  }
}
function getRetirableDirective(state, id) {
  if (typeof id !== "string" || id !== id.trim() || !/^dir-[1-9]\d*$/.test(id)) {
    throw makeError(
      "INVALID_DIRECTIVE_ID",
      "Specify one directive ID as --id <dir-N>."
    );
  }
  const directive = state.directives.get(id);
  if (!directive) {
    throw makeError("DIRECTIVE_NOT_FOUND", `Unknown directive "${id}".`);
  }
  if (directive.role || !["project", "task"].includes(directive.scope)) {
    throw makeError(
      "UNSUPPORTED_DIRECTIVE_TARGET",
      `Directive "${id}" is not an untargeted project or task directive.`
    );
  }
  if (directive.retiredSeq != null) {
    throw makeError(
      "DIRECTIVE_ALREADY_RETIRED",
      `Directive "${id}" is already retired.`
    );
  }
  return directive;
}
function validateDirectiveRetirement(rawState, { actor, seq }, { id, addedSeq }) {
  if (actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can retire a directive.");
  }
  const directive = getRetirableDirective(rawState, id);
  if (addedSeq !== directive.seq || !Number.isSafeInteger(seq) || seq <= directive.seq) {
    throw makeError(
      "INVALID_DIRECTIVE_RETIREMENT",
      `Invalid retirement sequence or addedSeq for directive "${id}".`
    );
  }
  return directive;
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
    runner: {
      paused: false,
      reason: null,
      updatedAt: null,
      concurrencySetting: null
    },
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
  const dependencyTask = ev.type === "task.dependencies.updated" ? validateDependencyUpdate(rawState, ev.actor, p) : null;
  const closingTask = ev.type === "task.closed" ? validateTaskClosure(rawState, ev.actor, p) : null;
  const reprioritizedTask = ev.type === "task.priority.set" ? validateTaskPriorityChange(rawState, ev.actor, p) : null;
  let initialPriority = DEFAULT_TASK_PRIORITY;
  if (ev.type === "task.created" && Object.hasOwn(p, "priority")) {
    assertMasterTaskPriority(ev.actor);
    initialPriority = validateTaskPriority(p.priority);
  }
  const retiringDirective = ev.type === "directive.retired" ? validateDirectiveRetirement(rawState, ev, p) : null;
  if (closingTask) {
    if (closingTask.status === "active") nextDispatchEpoch(closingTask);
    for (const parent of blockingAncestors(rawState, closingTask))
      nextDispatchEpoch(parent);
  } else if (ev.type === "task.created" && p.parentId && p.blocksParent !== false) {
    assertTaskNotClosed(rawState.tasks.get(String(p.parentId)));
  } else if (ev.type.startsWith("task.") || ev.type.startsWith("stage.")) {
    assertTaskNotClosed(rawState.tasks.get(String(p.taskId)));
  }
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
        priority: initialPriority,
        tags: Object.hasOwn(p, "tags") ? validateStoredTags(p.tags) : [],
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
    case "task.priority.set": {
      reprioritizedTask.priority = p.priority;
      reprioritizedTask.updatedAt = ev.ts;
      break;
    }
    case "task.tags.updated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.tags.updated.`);
      }
      const add = validateStoredTags(p.add);
      const remove = new Set(validateStoredTags(p.remove));
      if (add.some((tag) => remove.has(tag))) {
        throw new Error("Cannot add and remove the same task tag.");
      }
      task.tags = normalizeTaskTags([
        ...task.tags.filter((tag) => !remove.has(tag)),
        ...add
      ]);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.dependencies.updated": {
      dependencyTask.dependsOn = [...p.dependsOn];
      dependencyTask.updatedAt = ev.ts;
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
      clearDispatchBlock(task);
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
      clearDispatchBlock(task);
      task.updatedAt = ev.ts;
      break;
    }
    case "task.activated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.activated.`);
      }
      const wasCompleted = task.status === "completed";
      clearDispatchBlock(task);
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
      clearDispatchBlock(task);
      task.dispatchEpoch += 1;
      task.updatedAt = ev.ts;
      if (wasCompleted && task.parentId && task.blocksParent) {
        propagateBlockingChildChange(rawState, task, { invalidateGate: true });
      }
      break;
    }
    case "task.closed": {
      if (closingTask.status === "active")
        closingTask.dispatchEpoch = nextDispatchEpoch(closingTask);
      closingTask.status = "closed";
      clearDispatchBlock(closingTask);
      closingTask.closure = {
        resolution: p.resolution,
        targetTaskId: p.targetTaskId,
        reason: p.reason,
        actor: ev.actor,
        seq: ev.seq,
        closedAt: ev.ts
      };
      closingTask.updatedAt = ev.ts;
      propagateBlockingChildChange(rawState, closingTask, {
        invalidateGate: false
      });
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
      clearDispatchBlock(task, (id) => id === stage.stageId);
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
    case "stage.dispatch.failed":
    case "stage.blocked":
      applyDispatchBlock(rawState, ev, p);
      break;
    case "task.stage.reopened": {
      if (ev.actor !== "silvermoon")
        throw makeError("FORBIDDEN", "Only the Master can reopen a stage.");
      validateStageReason(p.reason);
      const task = rawState.tasks.get(p.taskId);
      const { index, previousProposalId, previousConsensusId, blockSeq } = stageReopenInfo(task, p.stageId);
      if (p.previousProposalId !== previousProposalId || p.previousConsensusId !== previousConsensusId || p.blockSeq !== blockSeq) {
        throw makeError(
          "INVALID_STATE",
          "Stage reopen references do not match current state."
        );
      }
      const wasCompleted = task.status === "completed";
      if (wasCompleted) {
        for (const parent of blockingAncestors(rawState, task))
          nextDispatchEpoch(parent);
      }
      task.dispatchEpoch = nextDispatchEpoch(task);
      invalidateStagesFrom(task, index);
      task.latestReopen = {
        stageId: p.stageId,
        reason: p.reason,
        seq: ev.seq,
        previousProposalId,
        previousConsensusId,
        blockSeq
      };
      task.status = "active";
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
      clearDispatchBlock(task, (id) => id === stage.stageId);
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
        clearDispatchBlock(task, (id) => id === stage.stageId);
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
        clearDispatchBlock(task, (id) => id === stage.stageId);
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
    case "directive.retired": {
      rawState.directives.set(retiringDirective.id, {
        ...retiringDirective,
        retiredSeq: ev.seq
      });
      break;
    }
    case "runner.paused": {
      rawState.runner = {
        ...rawState.runner,
        paused: true,
        reason: p.reason || null,
        updatedAt: ev.ts
      };
      break;
    }
    case "runner.resumed": {
      rawState.runner = {
        ...rawState.runner,
        paused: false,
        reason: null,
        updatedAt: ev.ts
      };
      break;
    }
    case "runner.concurrency.set": {
      if (ev.actor !== "silvermoon" || !Number.isSafeInteger(p.concurrency) || p.concurrency < 1 || !Number.isSafeInteger(ev.seq) || ev.seq < 1) {
        throw new Error(
          `Invalid runner.concurrency.set event (seq=${ev.seq}).`
        );
      }
      rawState.runner.concurrencySetting = {
        value: p.concurrency,
        seq: ev.seq
      };
      break;
    }
    default:
      throw new Error(`Unhandled event type: "${ev.type}".`);
  }
  rawState.latestSeq = ev.seq;
  rawState.eventCount += 1;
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
  for (const task of raw.tasks.values()) {
    task.priority = Object.hasOwn(task, "priority") ? validateTaskPriority(task.priority) : DEFAULT_TASK_PRIORITY;
    task.tags = Object.hasOwn(task, "tags") ? validateStoredTags(task.tags) : [];
  }
  raw.directives = /* @__PURE__ */ new Map();
  for (const d of cloneJson(snapshot.directives || [])) {
    raw.directives.set(d.id, d);
  }
  raw.directiveWatermarks = new Map(
    cloneJson(snapshot.directiveWatermarks || [])
  );
  Object.assign(raw.runner, cloneJson(snapshot.runner ?? {}));
  const setting = raw.runner.concurrencySetting;
  if (setting !== null && (!Number.isSafeInteger(setting?.value) || setting.value < 1 || !Number.isSafeInteger(setting.seq) || setting.seq < 1 || setting.seq > raw.latestSeq)) {
    throw new Error("Invalid runner concurrency setting in snapshot.");
  }
  return raw;
}
function scanRelevantDirectives(state, taskId2, role, visit2) {
  const taskKey = String(taskId2);
  let maxSeq = 0;
  for (const d of state.directives.values()) {
    const scopeMatch = d.scope === "project" || d.scope === "task" && d.taskId === taskKey;
    const roleMatch = !d.role || d.role === role;
    if (scopeMatch && roleMatch) {
      maxSeq = Math.max(maxSeq, d.seq);
      visit2?.(d);
    }
  }
  return maxSeq;
}
function getMaxRelevantDirectiveSeq(state, taskId2, role) {
  return scanRelevantDirectives(state, taskId2, role);
}
function getDirectiveDispatchState(state, taskId2, role) {
  const watermark = state.directiveWatermarks.get(`${taskId2}:${role}`) ?? 0;
  const active = [];
  const directiveWatermarkSeq = scanRelevantDirectives(
    state,
    taskId2,
    role,
    (d) => {
      if (d.retiredSeq == null) active.push(d);
    }
  );
  active.sort((a, b) => a.seq - b.seq);
  return {
    directiveWatermarkSeq,
    activeDirectives: active.map((d) => ({
      ...d,
      acknowledged: d.seq <= watermark
    })),
    pendingDirectives: active.filter((d) => d.seq > watermark)
  };
}
function getPendingDirectives(state, taskId2, role) {
  return getDirectiveDispatchState(state, taskId2, role).pendingDirectives;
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
  return join9(ledgerDir, EVENTS_DIRNAME);
}
function getCurrentSegmentPath(ledgerDir) {
  return join9(getEventsDir(ledgerDir), CURRENT_SEGMENT_FILENAME);
}
function getSnapshotsDir(ledgerDir) {
  return join9(ledgerDir, SNAPSHOTS_DIRNAME);
}
function getSnapshotPath(ledgerDir, seq) {
  return join9(getSnapshotsDir(ledgerDir), `${padSeq(seq)}.json`);
}
function getLedgerLockPath(ledgerDir) {
  return join9(ledgerDir, LEDGER_LOCK_FILENAME);
}
function isLedgerInitialized(ledgerDir) {
  return !lstatSync6(join9(ledgerDir, RESTORE_MARKER), { throwIfNoEntry: false }) && existsSync3(getEventsDir(ledgerDir));
}
function assertLedgerInitialized(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!isLedgerInitialized(ledgerDir)) {
    throw new Error(
      `Project ledger not initialized or restore is incomplete: ${eventsDir}.`
    );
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
  if (!existsSync3(filePath)) return [];
  return parseJsonl(readFileSync6(filePath, "utf8"), filePath);
}
function parseJsonl(raw, filePath) {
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
  if (!existsSync3(eventsDir)) return [];
  const entries = readdirSync4(eventsDir);
  const segments = [];
  for (const file of entries) {
    const match = SEALED_SEGMENT_RE.exec(file);
    if (!match) continue;
    const startSeq = Number.parseInt(match[1], 10);
    const endSeq = Number.parseInt(match[2], 10);
    segments.push({
      file,
      path: join9(eventsDir, file),
      startSeq,
      endSeq
    });
  }
  segments.sort((a, b) => a.startSeq - b.startSeq || a.endSeq - b.endSeq);
  return segments;
}
function cleanupResidualTempFiles(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync3(eventsDir)) return 0;
  let removed = 0;
  for (const name6 of readdirSync4(eventsDir)) {
    if (name6.includes(".tmp-")) {
      try {
        unlinkSync4(join9(eventsDir, name6));
        removed += 1;
      } catch {
      }
    }
  }
  return removed;
}
function readAllEventsVerified(ledgerDir, restoring = false, readSegment = parseJsonlFile) {
  if (!restoring) assertLedgerInitialized(ledgerDir);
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
        const segEvents = readSegment(seg.path, false);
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
      {
        const currentEvents = readSegment(currentPath, true);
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
function readEvents(ledgerDir, { restoring = false, readSegment } = {}) {
  return readAllEventsVerified(ledgerDir, restoring, readSegment);
}
function getLatestSeq(ledgerDir) {
  assertLedgerInitialized(ledgerDir);
  const all2 = readAllEventsVerified(ledgerDir);
  return all2.length > 0 ? all2[all2.length - 1].seq : 0;
}
function listSnapshots(ledgerDir) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  if (!existsSync3(snapshotsDir)) return [];
  const entries = readdirSync4(snapshotsDir);
  const snapshots = [];
  for (const file of entries) {
    const match = SNAPSHOT_FILE_RE.exec(file);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    snapshots.push({ file, path: join9(snapshotsDir, file), seq });
  }
  snapshots.sort((a, b) => a.seq - b.seq);
  return snapshots;
}
function readLatestSnapshot(ledgerDir, maxSeq = Infinity) {
  const candidates = listSnapshots(ledgerDir).filter((s) => s.seq <= maxSeq).reverse();
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(readFileSync6(cand.path, "utf8"));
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
  mkdirSync6(snapshotsDir, { recursive: true });
  const serialized = serializeRawState(rawState);
  const targetPath = getSnapshotPath(ledgerDir, serialized.seq);
  atomicWriteSync(targetPath, `${JSON.stringify(serialized, null, 2)}
`);
  return targetPath;
}
var PROJECT_IDENTITY_FILE = ".project-identity.json";
function applyProjectIdentity(ledgerDir, state) {
  const stat = lstatSync6(join9(ledgerDir, PROJECT_IDENTITY_FILE), {
    throwIfNoEntry: false
  });
  if (!stat || !state.project) return state;
  if (!stat.isFile() || stat.size > 4096)
    throw new Error("Invalid local project identity file.");
  const identity7 = JSON.parse(
    readFileSync6(join9(ledgerDir, PROJECT_IDENTITY_FILE), "utf8")
  );
  return validateProjectIdentity(
    basename3(realpathSync3(ledgerDir)),
    state,
    identity7
  );
}
function validateProjectIdentity(directorySlug, state, identity7) {
  if (!state.project || identity7?.version !== 1 || identity7.historySlug !== state.project.slug || identity7.slug !== directorySlug)
    throw new Error(
      "Local project identity does not match ledger history or directory."
    );
  return { ...state, project: { ...state.project, slug: identity7.slug } };
}
function loadLedgerState(ledgerDir, { upToSeq, restoring = false } = {}) {
  const cap = upToSeq === void 0 ? Infinity : upToSeq;
  const allEvents = readAllEventsVerified(ledgerDir, restoring);
  const snapshot = readLatestSnapshot(ledgerDir, cap);
  const minSeq = snapshot ? snapshot.seq : 0;
  const deltaEvents = allEvents.filter((e) => e.seq > minSeq && e.seq <= cap);
  return applyProjectIdentity(ledgerDir, reduceEvents(deltaEvents, snapshot));
}
function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}
function readLockMeta(lockPath) {
  try {
    const raw = readFileSync6(lockPath, "utf8").trim();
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
  const norm = join9(
    realpathSync3(dirname4(resolve5(lockPath))),
    basename3(lockPath)
  );
  const canonical = process.platform === "win32" ? norm.toLowerCase() : norm;
  return createHash2("sha256").update(canonical).digest("hex").slice(0, 32);
}
function tryListenNetLock(listenOptions, confirmAccessDenied) {
  return new Promise((resolveAttempt, rejectAttempt) => {
    const server = net.createServer((sock) => sock.destroy());
    const onError = (err) => {
      server.removeListener("listening", onListening);
      try {
        server.close();
      } catch {
      }
      if (err?.code === "EACCES" && confirmAccessDenied) {
        if (process.platform !== "win32") {
          rejectAttempt(err);
          return;
        }
        const probe = net.createConnection(listenOptions.path);
        const finish = (occupied) => {
          probe.destroy();
          if (occupied) resolveAttempt(null);
          else rejectAttempt(err);
        };
        probe.once("connect", () => finish(true));
        probe.once("error", () => finish(false));
        probe.setTimeout(250, () => finish(false));
      } else if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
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
  const existing = lstatSync6(flockFile, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || existing.nlink !== 1))
    throw new Error("Unsafe flock file.");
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
    let closed = false;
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
          check() {
            if (closed || child.exitCode !== null || child.signalCode !== null)
              throw new Error(
                "POSIX flock helper exited while holding the lock."
              );
          },
          async release() {
            if (closed) return;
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
      closed = true;
      if (code6 === 11) finish(null);
      else
        finish(null, new Error(`POSIX flock helper exited with code ${code6}`));
    });
  });
}
async function withOsMutex(lockPath, fn, { timeoutMs = 0 } = {}) {
  const lock = await acquireOsMutex(lockPath, timeoutMs);
  const check = () => lock.check?.();
  try {
    check();
    return await fn(check);
  } finally {
    await lock.release();
  }
}
function tryOsMutex(lockPath, keyHash, confirmAccessDenied = false) {
  if (process.platform === "win32") {
    return tryListenNetLock(
      {
        path: `\\\\.\\pipe\\silvermoon-lock-${keyHash}`,
        exclusive: true
      },
      confirmAccessDenied
    );
  }
  if (process.platform === "linux") {
    return tryListenNetLock(
      {
        path: `\0silvermoon-lock-${keyHash}`,
        exclusive: true
      },
      confirmAccessDenied
    );
  }
  return tryPosixFlock(lockPath);
}
async function acquireOsMutex(lockPath, timeoutMs) {
  const keyHash = getOsLockKeyHash(lockPath);
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const handle = await tryOsMutex(lockPath, keyHash);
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
async function withExclusiveLock(lockPath, fn, {
  timeoutMs = 15e3,
  leaseMs = 6e4,
  renewIntervalMs = 0,
  runnerInfo,
  validate: validate2,
  onContention
} = {}) {
  if (!validate2) mkdirSync6(resolve5(lockPath, ".."), { recursive: true });
  const osLock = onContention ? await tryOsMutex(lockPath, getOsLockKeyHash(lockPath), true) : await acquireOsMutex(lockPath, timeoutMs);
  if (!osLock) return onContention();
  try {
    osLock.check?.();
    validate2?.();
    if (typeof runnerInfo === "function") runnerInfo = runnerInfo();
  } catch (error) {
    await osLock.release();
    throw error;
  }
  const ownerToken = randomUUID3();
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  const runnerFields = runnerInfo ? {
    startedAt: createdAt,
    adapter: runnerInfo.adapter,
    concurrency: runnerInfo.concurrency,
    activeWorkers: runnerInfo.activeWorkers
  } : {};
  const readOwner = () => runnerInfo ? parseRunnerLockBytes(readRunnerLockBytes(lockPath))?.ownerToken : readLockMeta(lockPath)?.ownerToken;
  const lastWarningByPhase = /* @__PURE__ */ new Map();
  const warnRunnerLock = (phase, error) => {
    if (!runnerInfo) return;
    const now = performance.now();
    if (now - (lastWarningByPhase.get(phase) ?? -Infinity) < 6e4) return;
    lastWarningByPhase.set(phase, now);
    console.error(
      `[RUNNER_LOCK_DIAGNOSTIC] ${phase} failed (${error?.code ?? "ERROR"}); OS mutex still held.`
    );
  };
  const writeMeta = (renewedAt, omitMetrics = false) => {
    const payload = JSON.stringify({
      ownerToken,
      pid: process.pid,
      createdAt,
      renewedAt,
      leaseMs,
      ...runnerFields,
      ...omitMetrics && { concurrency: void 0, activeWorkers: void 0 }
    });
    atomicWriteSync(lockPath, `${payload}
`);
  };
  let metadataPublished = false;
  try {
    writeMeta(createdAt);
    metadataPublished = true;
  } catch (error) {
    if (onContention) {
      await osLock.release();
      throw error;
    }
    warnRunnerLock("initial write", error);
  }
  let renewTimer = null;
  if (renewIntervalMs > 0) {
    renewTimer = setInterval(() => {
      try {
        osLock.check?.();
        if (readOwner() === ownerToken) writeMeta((/* @__PURE__ */ new Date()).toISOString());
      } catch (error) {
        warnRunnerLock("renewal", error);
      }
    }, renewIntervalMs);
    if (typeof renewTimer.unref === "function") {
      renewTimer.unref();
    }
  }
  let held = true;
  const publishRunnerMetrics = ({ concurrency, activeWorkers }) => {
    if (!runnerInfo || !held) throw new Error("Runner lease is not held.");
    if (runnerFields.concurrency === concurrency && runnerFields.activeWorkers === activeWorkers)
      return;
    Object.assign(runnerFields, { concurrency, activeWorkers });
    if (!metadataPublished) return;
    try {
      osLock.check?.();
      if (readOwner() !== ownerToken)
        throw new Error("Runner lock owner changed.");
    } catch (error) {
      warnRunnerLock("metrics write", error);
      return;
    }
    try {
      writeMeta((/* @__PURE__ */ new Date()).toISOString());
    } catch (error) {
      warnRunnerLock("metrics write", error);
      try {
        osLock.check?.();
        if (readOwner() === ownerToken)
          writeMeta((/* @__PURE__ */ new Date()).toISOString(), true);
      } catch (withdrawalError) {
        warnRunnerLock("metrics withdrawal", withdrawalError);
      }
    }
  };
  try {
    return await fn({
      ownerToken,
      check: () => osLock.check?.(),
      ...runnerInfo && { publishRunnerMetrics }
    });
  } finally {
    held = false;
    if (renewTimer) {
      clearInterval(renewTimer);
    }
    try {
      if (readOwner() === ownerToken) {
        unlinkSync4(lockPath);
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
  const sealedPath = join9(eventsDir, sealedName);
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
  renameWithRetrySync(currentPath, sealedPath);
  atomicWriteSync(currentPath, "");
  writeSnapshot(ledgerDir, rawState);
}
async function transact(ledgerDir, fn, { segmentSize, afterCommit = null } = {}) {
  assertLedgerInitialized(ledgerDir);
  const lockPath = getLedgerLockPath(ledgerDir);
  const segSize = resolveSegmentSize(segmentSize);
  return withProjectWriter(
    ledgerDir,
    (check) => withExclusiveLock(
      lockPath,
      async () => {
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
        const existingRaw = existsSync3(currentPath) ? readFileSync6(currentPath, "utf8") : "";
        const lines = committed.map((e) => `${JSON.stringify(e)}
`).join("");
        atomicWriteSync(currentPath, existingRaw + lines);
        const currentEvents = parseJsonlFile(currentPath);
        if (currentEvents.length >= segSize) {
          sealCurrentSegment(ledgerDir, currentEvents);
        }
        const nextState = applyProjectIdentity(
          ledgerDir,
          reduceEvents([], serializeRawState(nextRaw))
        );
        if (typeof afterCommit === "function") {
          await afterCommit({ events: committed, state: nextState, result });
        }
        return { events: committed, state: nextState, result };
      },
      {
        validate: () => {
          check();
          assertLedgerInitialized(ledgerDir);
        }
      }
    )
  );
}

// src/interaction-documents.mjs
var patchDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function documentError(code6, message2, details) {
  return Object.assign(new Error(message2), { code: code6, details });
}
function parseInteractionExpectedCid(value) {
  if (value === void 0) return void 0;
  if (value === "none") return null;
  if (typeof value !== "string" || value.length !== 59 || !/^bafybei[a-z2-7]{51}[aeimquy4]$/.test(value)) {
    throw documentError(
      "INVALID_EXPECTED_CID",
      "--expected-cid requires one canonical file CID or lowercase none."
    );
  }
  return value;
}
function parsePatch(source) {
  const invalid2 = () => documentError(
    "INVALID_PATCH",
    "Supply one JSON patch: append with text, replace with match and text, or delete with match. Values must be non-empty Unicode strings."
  );
  let patch;
  try {
    patch = JSON.parse(source);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw invalid2();
  }
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw invalid2();
  }
  const fields = patch.op === "append" ? ["text"] : patch.op === "replace" ? ["match", "text"] : patch.op === "delete" ? ["match"] : null;
  if (!fields || Object.keys(patch).length !== fields.length + 1 || fields.some(
    (key) => !Object.hasOwn(patch, key) || typeof patch[key] !== "string" || !patch[key] || !patch[key].isWellFormed()
  )) {
    throw invalid2();
  }
  return patch;
}
function missingPatchDocument() {
  return documentError(
    "PATCH_DOCUMENT_MISSING",
    "Patch requires an existing document. To create it, use --from with --expected-cid none."
  );
}
function applyPatch(bytes, patch) {
  if (bytes === null) throw missingPatchDocument();
  let body;
  try {
    body = patchDecoder.decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw documentError(
      "INVALID_UTF8",
      "Save the document as UTF-8 before patching."
    );
  }
  if (patch.op === "append") return body + patch.text;
  const start = body.indexOf(patch.match);
  if (start === -1) {
    throw documentError(
      "PATCH_TARGET_NOT_FOUND",
      "Patch match was not found. Check the original document text."
    );
  }
  if (body.indexOf(patch.match, start + 1) !== -1) {
    throw documentError(
      "PATCH_TARGET_AMBIGUOUS",
      "Patch match occurs more than once. Use a unique fragment."
    );
  }
  return body.slice(0, start) + (patch.text ?? "") + body.slice(start + patch.match.length);
}
function interactionDocument(command) {
  if (command.endsWith("-soul")) {
    const path2 = getUserSoulPath();
    return {
      path: path2,
      inspect: () => isRegularSoulFile(path2),
      read: (present2) => readSoulBytes(path2, present2),
      view: (bytes) => soulView(path2, bytes),
      replacement: soulReplacement,
      commit: (content, present2) => {
        try {
          return commitSoul(path2, content, present2);
        } catch (cause) {
          throw Object.assign(
            documentError(
              content === null ? "CLEAR_FAILED" : "WRITE_FAILED",
              content === null ? "Check the Soul directory permissions and free space, then retry." : interactionWriteHint(cause)
            ),
            { cause }
          );
        }
      }
    };
  }
  const path = preferencesPath(command);
  return {
    path,
    inspect: () => inspectPreferences(command, path),
    read: (present2) => readPreferencesBytes(command, path, present2),
    view: preferencesView,
    replacement: preferencesReplacement,
    commit: (content, present2) => commitPreferences(path, content, present2)
  };
}
async function snapshotCid(bytes) {
  if (bytes === null) return null;
  try {
    return await computeBytesCid(bytes);
  } catch {
    throw documentError("CID_FAILED", "Could not compute the document CID.");
  }
}
async function showInteractionDocument(command, json2) {
  const document = interactionDocument(command);
  const bytes = document.read();
  const view = document.view(bytes);
  return json2 ? { ...view, cid: await snapshotCid(bytes) } : view;
}
function checkExpectedCid(command, expectedCid, headCid) {
  if (expectedCid !== void 0 && expectedCid !== headCid) {
    throw documentError(
      "INTERACTION_CAS_CONFLICT",
      `Document changed. Re-read it with show-${command.slice(4)} --json, reconcile the edit, and retry with the current CID (or none if absent).`,
      { expectedCid, headCid }
    );
  }
}
function prepareInteractionDocumentUpdate(command, expectedCid) {
  const document = interactionDocument(command);
  document.inspect();
  const home = dirname5(document.path);
  const lockPath = join10(home, `.${basename4(document.path)}.lock`);
  return async ({ from: from9, patch: source }) => {
    const patch = source === void 0 ? null : parsePatch(source);
    const replacement = from9 === void 0 ? null : document.replacement(from9);
    if (patch || replacement === null) {
      let homeEntry;
      try {
        homeEntry = lstatIfPresent(home);
      } catch {
        throw documentError(
          "ACCESS_FAILED",
          "Check configuration directory permissions."
        );
      }
      if (!homeEntry) {
        checkExpectedCid(command, expectedCid, null);
        if (patch) throw missingPatchDocument();
        return document.commit(null, false);
      }
    }
    let updateError;
    try {
      return await withExclusiveLock(lockPath, async ({ check }) => {
        try {
          const present2 = document.inspect();
          const bytes = patch || expectedCid !== void 0 ? document.read(present2) : null;
          if (expectedCid !== void 0) {
            checkExpectedCid(command, expectedCid, await snapshotCid(bytes));
          }
          const content = patch ? applyPatch(bytes, patch) : replacement;
          check();
          return document.commit(content, present2);
        } catch (error) {
          updateError = error;
          throw error;
        }
      });
    } catch (error) {
      if (error === updateError) throw error;
      throw documentError(
        error?.code === "LOCK_TIMEOUT" ? "LOCK_TIMEOUT" : "LOCK_FAILED",
        "Could not lock the document. Check configuration directory permissions and retry."
      );
    }
  };
}

// src/doctor.mjs
import { spawnSync } from "node:child_process";
import { accessSync as accessSync2, constants as constants3, existsSync as existsSync4, statSync as statSync3 } from "node:fs";
import { isAbsolute as isAbsolute2, join as join11, resolve as resolve6 } from "node:path";
var MIN_NODE_MAJOR = 20;
function isPathLike(bin) {
  return isAbsolute2(bin) || bin.includes("/") || bin.includes("\\");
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
    const abs = resolve6(bin);
    if (!existsSync4(abs)) {
      return { ok: false, detail: `Executable not found at ${abs}.` };
    }
    try {
      const st = statSync3(abs);
      if (!st.isFile()) {
        return {
          ok: false,
          detail: `Executable path is not a regular file: ${abs}.`
        };
      }
      if (process.platform !== "win32") {
        accessSync2(abs, constants3.X_OK);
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
  ledgerOption = ledgerDir,
  projectSlug,
  storage = resolveStorage({ ledgerOption, projectSlug, homeDir }),
  runner = false,
  runCommand = defaultRunCommand
} = {}) {
  const checks = [];
  const { paths, config, issues } = storage;
  const configPath = config?.configPath ?? "$SILVERMOON_HOME/config.json";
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
  const configAdapters = config?.adapters ?? {};
  const configValid = config !== null;
  const pathIssues = storagePathIssues(paths, {
    write: ["dataDir", "worktreeDir", "archiveDir"]
  });
  for (const { field, error } of [...issues, ...pathIssues]) {
    const blocking = !(runner && field === "archiveDir" && error.code === "PATH_ACCESS");
    checks.push({
      id: field === "home.config" ? field : `paths.${field}`,
      label: field,
      status: blocking ? "fail" : "warn",
      blocking,
      code: error.code,
      detail: error.message,
      ...error.details
    });
  }
  if (configValid) {
    const soulPath = join11(paths.configHome.path, SOUL_FILENAME);
    let soulError = null;
    try {
      readUserSoulFile(soulPath);
    } catch (err) {
      soulError = err;
    }
    checks.push({
      id: "home.config",
      label: "Silvermoon home & config",
      status: soulError ? "warn" : "pass",
      blocking: false,
      detail: soulError ? `Config OK (${paths.configHome.path}), but ${soulError.message}` : config.exists ? `Valid config at ${configPath}.` : `No config.json at ${paths.configHome.path} yet.`,
      ...soulError && {
        hint: soulError.code === "SOUL_NOT_A_FILE" || soulError.code === "SOUL_SYMLINK_FORBIDDEN" ? "Remove or replace user soul.md manually with a regular file." : "Fix user soul.md permissions or UTF-8 encoding, or run `silvermoon set-soul --clear`."
      }
    });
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
  if (paths.ledger && !pathIssues.some(({ field }) => field === "ledger")) {
    const absLedger = paths.ledger.path;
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
    paths,
    checks
  };
}
function formatDoctorHuman(report) {
  const lines = [
    `Silvermoon Doctor \u2014 ${report.ok ? "PASS" : "FAIL"} (exitCode=${report.exitCode})`,
    ""
  ];
  for (const [field, info] of Object.entries(report.paths)) {
    lines.push(
      info ? `${field}: ${info.path} [${info.source}${info.derivedFrom ? ` \u2190 ${info.derivedFrom}` : ""}]` : `${field}: (not resolved)`
    );
  }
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
import { existsSync as existsSync5, statSync as statSync4 } from "node:fs";
import { join as join12, normalize, resolve as resolve7 } from "node:path";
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
  const spec = { mode, path: resolve7(wsPath) };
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
function normalizeReviewByRole(raw, stageId, roleRenameMap) {
  const field = `Stage "${stageId}" field "review.byRole"`;
  if (!raw || typeof raw !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) {
    throw new Error(`${field} must be an object.`);
  }
  const checkKey = (key) => {
    try {
      if (validateRoleId(key) === key) return;
    } catch (error) {
      throw new Error(
        `${field} has invalid key ${JSON.stringify(key)}: ${error.message}`,
        { cause: error }
      );
    }
    throw new Error(
      `${field} key ${JSON.stringify(key)} must be a worker role ID without surrounding whitespace.`
    );
  };
  const entries = Object.entries(raw);
  for (const [key, text] of entries) {
    checkKey(key);
    if (typeof text !== "string" || !text.trim()) {
      throw new Error(
        `${field} value for ${JSON.stringify(key)} must be a non-blank string.`
      );
    }
  }
  const normalized = /* @__PURE__ */ new Map();
  for (const [key, text] of entries) {
    const target = roleRenameMap?.get(key) ?? key;
    if (target !== key) checkKey(target);
    if (normalized.has(target)) {
      throw new Error(
        `${field} role rename collision on ${JSON.stringify(target)}.`
      );
    }
    normalized.set(target, text.trim());
  }
  return Object.fromEntries(normalized);
}
function normalizeStageSpec(rawStage, { templateCid = null, roleRenameMap = null } = {}) {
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
      attachments: normalizeAttachments(rawReview.attachments, templateCid),
      ...Object.hasOwn(rawReview, "byRole") ? { byRole: normalizeReviewByRole(rawReview.byRole, id, roleRenameMap) } : {}
    }
  };
}
function normalizeTowerSpec(rawSpec, { templateCid = null, roleRenameMap = null } = {}) {
  if (!rawSpec || typeof rawSpec !== "object") {
    throw new Error("TowerSpec must be an object with a stages array.");
  }
  if (!Array.isArray(rawSpec.stages)) {
    throw new Error("TowerSpec.stages must be an array.");
  }
  const stages = rawSpec.stages.map(
    (s) => normalizeStageSpec(s, { templateCid, roleRenameMap })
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
        const fullPath = resolve7(join12(objDir, normPath));
        const normalizedObj = normalize(objDir);
        if (!fullPath.startsWith(normalizedObj) || !existsSync5(fullPath) || !statSync4(fullPath).isFile()) {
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

// src/context.mjs
import {
  existsSync as existsSync6,
  mkdirSync as mkdirSync7,
  readFileSync as readFileSync7,
  rmSync as rmSync3,
  writeFileSync as writeFileSync4
} from "node:fs";
import { join as join13, resolve as resolve8 } from "node:path";

// src/dispatch-source.mjs
function assertDispatchSource(state, preconditions, { allowCompleted = false } = {}) {
  if (!preconditions) return;
  const { dispatchId, taskId: taskId2, dispatchEpoch } = preconditions;
  if (typeof dispatchId !== "string" || !dispatchId.trim() || typeof taskId2 !== "string" || !taskId2.trim() || !Number.isSafeInteger(dispatchEpoch) || dispatchEpoch < 1) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      "Dispatch requires a source taskId, dispatchId, and positive safe dispatchEpoch."
    );
  }
  const source = state.tasks.get(taskId2);
  if (!source || source.status !== "active" && !(allowCompleted && source.status === "completed") || source.dispatchEpoch !== dispatchEpoch) {
    throw makeError(
      "STALE_DISPATCH",
      `Dispatch source task ${taskId2} is no longer current.`
    );
  }
}

// src/context.mjs
function getContextFilePath(ledgerDir, taskId2, role) {
  return join13(ledgerDir, "tasks", String(taskId2), "context", `${role}.md`);
}
function defaultContextTemplate(taskId2, role) {
  return `# Context \u2014 Task ${taskId2} (${role})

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
  mkdirSync7(resolve8(destPath, ".."), { recursive: true });
  atomicWriteSync(destPath, content);
}
async function readContextNote({ ledgerDir, taskId: taskId2, role }) {
  const filePath = getContextFilePath(ledgerDir, taskId2, role);
  if (!existsSync6(filePath)) {
    return {
      taskId: String(taskId2),
      role,
      path: filePath,
      exists: false,
      cid: null,
      content: ""
    };
  }
  const content = readFileSync7(filePath, "utf8");
  const cid = await computeFileCid(filePath);
  return {
    taskId: String(taskId2),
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
  taskId: taskId2,
  role
}) {
  const ctxDir = join13(draftDir, "context");
  const metaPath = join13(ctxDir, "meta.json");
  const baseFile = join13(ctxDir, "base.md");
  const draftFile = join13(ctxDir, "draft.md");
  if (existsSync6(metaPath)) {
    const meta = JSON.parse(readFileSync7(metaPath, "utf8"));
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
  mkdirSync7(ctxDir, { recursive: true });
  const publishedPath = getContextFilePath(ledgerDir, taskId2, role);
  let baseCid = null;
  let baseContent = "";
  let draftContent;
  let existed = false;
  if (existsSync6(publishedPath)) {
    baseContent = readFileSync7(publishedPath, "utf8");
    draftContent = baseContent;
    baseCid = await computeFileCid(publishedPath);
    existed = true;
  } else {
    draftContent = defaultContextTemplate(taskId2, role);
  }
  writeFileSync4(baseFile, baseContent, "utf8");
  writeFileSync4(draftFile, draftContent, "utf8");
  writeFileSync4(
    metaPath,
    `${JSON.stringify(
      {
        taskId: String(taskId2),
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
async function prepareDraftDirImpl({
  ledgerDir,
  task,
  role,
  stageId = null,
  draftDir = null
}) {
  const targetDir = draftDir ? resolve8(draftDir) : join13(
    ledgerDir,
    "tasks",
    String(task.id),
    ".drafts",
    `${role}-${stageId || "context"}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  mkdirSync7(targetDir, { recursive: true });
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
    deliverableDir = join13(targetDir, "deliverable");
    const publishedStageDir = join13(
      ledgerDir,
      "tasks",
      String(task.id),
      stage.deliverable
    );
    if (existsSync6(publishedStageDir)) {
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
async function commitContextFromDraftImpl({
  ledgerDir,
  taskId: taskId2,
  role,
  draftDir,
  expectedCid = void 0,
  cleanup = false,
  dispatchPreconditions = null
}) {
  const absDraft = resolve8(draftDir);
  const ctxDir = join13(absDraft, "context");
  const metaPath = join13(ctxDir, "meta.json");
  const baseFile = join13(ctxDir, "base.md");
  const draftFile = join13(ctxDir, "draft.md");
  if (!existsSync6(draftFile) || !existsSync6(metaPath)) {
    throw new Error(
      `Invalid draftDir (${absDraft}): missing context/draft.md or context/meta.json. Run prepare-draft first.`
    );
  }
  const meta = JSON.parse(readFileSync7(metaPath, "utf8"));
  const targetExpectedCid = expectedCid !== void 0 ? expectedCid : meta.baseCid ?? null;
  const oursContent = readFileSync7(draftFile, "utf8");
  const baseContent = existsSync6(baseFile) ? readFileSync7(baseFile, "utf8") : "";
  const publishedPath = getContextFilePath(ledgerDir, taskId2, role);
  const publish2 = async () => {
    const headExists = existsSync6(publishedPath);
    const headCid = headExists ? await computeFileCid(publishedPath) : null;
    const headContent = headExists ? readFileSync7(publishedPath, "utf8") : "";
    if ((targetExpectedCid || null) !== (headCid || null)) {
      const theirsFile = join13(ctxDir, "theirs.md");
      writeFileSync4(theirsFile, headContent, "utf8");
      const err = new Error(
        `Context CAS conflict for task ${taskId2} (${role}): expectedCid=${targetExpectedCid || "null"}, headCid=${headCid || "null"}.`
      );
      err.code = "CONFLICT";
      err.details = {
        taskId: String(taskId2),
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
      taskId: String(taskId2),
      role,
      path: publishedPath,
      previousCid: headCid,
      cid: newCid,
      cleanedUp: false
    };
  };
  const commit = () => withExclusiveLock(`${publishedPath}.lock`, publish2);
  const res = dispatchPreconditions ? await withExclusiveLock(getLedgerLockPath(ledgerDir), () => {
    assertDispatchSource(
      loadLedgerState(ledgerDir),
      dispatchPreconditions,
      { allowCompleted: true }
    );
    return commit();
  }) : await commit();
  if (cleanup) {
    rmSync3(absDraft, { recursive: true, force: true });
    res.cleanedUp = true;
  }
  return res;
}
var prepareDraftDir = projectWriter(prepareDraftDirImpl);
var commitContextFromDraft = projectWriter(commitContextFromDraftImpl);
function cleanupDraftDir(draftDir) {
  const abs = resolve8(draftDir);
  if (existsSync6(abs)) {
    rmSync3(abs, { recursive: true, force: true });
  }
  return { draftDir: abs, removed: true };
}

// src/workspace.mjs
import { spawnSync as spawnSync2 } from "node:child_process";
import { randomUUID as randomUUID4 } from "node:crypto";
import {
  existsSync as existsSync7,
  lstatSync as lstatSync7,
  mkdirSync as mkdirSync8,
  readFileSync as readFileSync8,
  realpathSync as realpathSync4,
  unlinkSync as unlinkSync5,
  writeFileSync as writeFileSync5
} from "node:fs";
import { dirname as dirname6, isAbsolute as isAbsolute3, join as join14, normalize as normalize2, resolve as resolve9 } from "node:path";
var utf82 = new TextDecoder("utf-8", { fatal: true });
var instanceMarker = "silvermoon-worktree-instance";
var instanceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function normalizeResourceLockKey(targetPath) {
  const normalized = normalize2(resolve9(targetPath));
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}
function samePath(a, b) {
  return typeof a === "string" && isAbsolute3(a) && typeof b === "string" && isAbsolute3(b) && normalizeResourceLockKey(a) === normalizeResourceLockKey(b);
}
function getTaskWorktreePath(worktreeDir, slug, taskId2) {
  if (!isCanonicalTaskId(taskId2) || typeof slug !== "string") {
    throw new Error(
      "Worktree location requires a project slug and canonical task ID."
    );
  }
  return normalizeStoragePath(
    join14(slugifyProjectName(slug), `task-${taskId2}`),
    worktreeDir,
    "worktreeDir"
  );
}
function getTaskWorktreeMetaPath(ledgerDir, taskId2) {
  if (!isCanonicalTaskId(taskId2)) throw new Error("Invalid worktree task ID.");
  const taskDir = join14(ledgerDir, "tasks", String(taskId2));
  inspectStoragePath("ledger task directory", taskDir, {
    noLinksBelow: ledgerDir
  });
  return join14(taskDir, ".worktree-meta.json");
}
function getTaskBranchName(taskId2) {
  return `silvermoon/task-${taskId2}`;
}
function workspaceError(code6, message2) {
  return Object.assign(new Error(message2), { code: code6 });
}
function mismatch(path, detail) {
  return workspaceError(
    "WORKSPACE_MISMATCH",
    `${path}: ${detail}. Restore the original settings and verify the Git registration manually.`
  );
}
function git(repo, args, { statuses = [0], path = repo } = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))
  );
  const res = spawnSync2(
    "git",
    ["--no-replace-objects", "-c", "core.fsmonitor=false", ...args],
    {
      cwd: repo,
      env: {
        ...env,
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "Never",
        GIT_OPTIONAL_LOCKS: "0",
        GIT_SSH_COMMAND: "ssh -o BatchMode=yes",
        LC_ALL: "C"
      },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15e3,
      maxBuffer: 8 * 1024 * 1024
    }
  );
  if (res.error || !statuses.includes(res.status)) {
    const cause = res.error ?? Object.assign(
      new Error(
        res.stderr?.toString("utf8").trim() || `Git exited with ${res.status ?? res.signal}`
      ),
      { code: res.status ?? res.signal }
    );
    throw storageError(
      "GIT_FAILED",
      "git-worktree",
      path,
      `git ${args.slice(0, 2).join(" ")}`,
      cause
    );
  }
  return res;
}
function gitText(repo, args, options) {
  const text = utf82.decode(git(repo, args, options).stdout);
  return text.replace(process.platform === "win32" ? /\r?\n$/ : /\n$/, "");
}
function repository(path) {
  const repoPath = realpathSync4(path);
  const root = gitText(repoPath, ["rev-parse", "--show-toplevel"]);
  if (!samePath(realpathSync4(root), repoPath)) {
    throw mismatch(path, "configured source is not the Git working tree root");
  }
  const gitCommonDir = realpathSync4(
    gitText(repoPath, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir"
    ])
  );
  return { repoPath, gitCommonDir };
}
function withRepositoryLock(repo, fn) {
  return withExclusiveLock(
    join14(repo.gitCommonDir, "silvermoon-worktrees.lock"),
    fn
  );
}
function worktreeList(repo) {
  const raw = git(repo, ["worktree", "list", "--porcelain", "-z"]).stdout;
  const records = [];
  let record = null;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== 0) continue;
    const line = utf82.decode(raw.subarray(start, i));
    start = i + 1;
    if (!line && record) {
      if (!record.path || !record.bare && !/^(?:[\da-f]{40}|[\da-f]{64})$/.test(record.HEAD ?? "")) {
        throw mismatch(repo, "incomplete Git worktree record");
      }
      records.push(record);
      record = null;
      continue;
    }
    const split = line.indexOf(" ");
    const key = split === -1 ? line : line.slice(0, split);
    const value = split === -1 ? true : line.slice(split + 1);
    if (key === "worktree" && !record && typeof value === "string" && isAbsolute3(value)) {
      record = { path: value };
    } else if (record && ["HEAD", "branch", "bare", "detached", "locked", "prunable"].includes(
      key
    ) && !Object.hasOwn(record, key)) {
      record[key] = value;
    } else {
      throw mismatch(repo, "unexpected Git worktree registry format");
    }
  }
  if (record || start !== raw.length || !records.length) {
    throw mismatch(repo, "incomplete Git worktree registry");
  }
  return records;
}
function readRegularJson(path) {
  const st = lstatSync7(path, { throwIfNoEntry: false });
  if (!st) return null;
  if (!st.isFile()) throw mismatch(path, "expected a regular metadata file");
  try {
    const value = JSON.parse(utf82.decode(readFileSync8(path)));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("expected an object");
    }
    return value;
  } catch (cause) {
    throw mismatch(path, `cannot read metadata: ${cause.message}`);
  }
}
function writeWorkspaceRecord(path, value) {
  try {
    atomicWriteSync(path, `${JSON.stringify(value, null, 2)}
`);
  } catch (cause) {
    throw storageError(
      "PATH_ACCESS",
      "worktree metadata",
      path,
      "Persist",
      cause
    );
  }
}
function occupancyPath(ledgerDir, taskId2) {
  return join14(
    dirname6(getTaskWorktreeMetaPath(ledgerDir, taskId2)),
    ".worktree-in-use.json"
  );
}
function assertWorktreeIdle(ledgerDir, taskId2) {
  const path = occupancyPath(ledgerDir, taskId2);
  if (lstatSync7(path, { throwIfNoEntry: false })) {
    throw workspaceError(
      "IN_USE",
      `Worktree execution has not been confirmed stopped: ${path}. Verify the worker and its children are no longer running.`
    );
  }
}
function markWorktreeInUse(ledgerDir, pkt) {
  assertWorktreeIdle(ledgerDir, pkt.taskId);
  writeWorkspaceRecord(occupancyPath(ledgerDir, pkt.taskId), {
    dispatchId: pkt.dispatchId,
    workspaceRevision: pkt.workspaceRevision
  });
}
function clearWorktreeInUse(ledgerDir, pkt) {
  const path = occupancyPath(ledgerDir, pkt.taskId);
  const record = readRegularJson(path);
  if (record?.dispatchId !== pkt.dispatchId || record?.workspaceRevision !== pkt.workspaceRevision) {
    throw mismatch(path, "dispatch occupancy changed before confirmed exit");
  }
  unlinkSync5(path);
}
function integrationRef(repo, baseRef, branch) {
  const hasOrigin = gitText(repo, ["remote"]).split(/\r?\n/).includes("origin");
  const target = baseRef || "main";
  if (target === "HEAD" || /^[\da-f]{7,64}$/i.test(target)) return null;
  const requested = target.replace(
    /^(?:refs\/heads\/|(?:refs\/remotes\/)?origin\/)/,
    ""
  );
  if (requested === branch || requested.startsWith("refs/")) return null;
  const local = `refs/heads/${requested}`;
  const tracked = `refs/remotes/origin/${requested}`;
  const ref = hasOrigin ? tracked : local;
  if (git(repo, ["check-ref-format", ref], { statuses: [0, 1] }).status !== 0)
    return null;
  if (baseRef) {
    const sym = git(
      repo,
      [
        "rev-parse",
        "--verify",
        "--symbolic-full-name",
        "--end-of-options",
        baseRef
      ],
      { statuses: [0, 128] }
    );
    if (sym.status !== 0 || sym.stderr.length) return null;
    const resolved = utf82.decode(sym.stdout).replace(/\r?\n$/, "");
    if (resolved !== local && (!hasOrigin || resolved !== tracked)) return null;
  }
  return git(repo, ["show-ref", "--verify", "--quiet", ref], {
    statuses: [0, 1]
  }).status === 0 ? ref : null;
}
function worktreeContext(ledgerDir, task, projectSlug, storage) {
  assertStorage(storage, ["configHome", "dataDir", "worktreeDir", "ledger"]);
  const worktreeDir = storage.paths.worktreeDir.path;
  const worktreePath = getTaskWorktreePath(worktreeDir, projectSlug, task.id);
  const location = inspectStoragePath("worktreeDir", worktreePath, {
    noLinksBelow: worktreeDir
  });
  const ledgerRealPath = realpathSync4(ledgerDir);
  const worktreeDirRealPath = inspectStoragePath(
    "worktreeDir",
    worktreeDir
  ).physical;
  assertDisjoint("worktreeDir", location.physical, "ledger", ledgerRealPath);
  const repo = repository(task.workspace.path);
  assertDisjoint(
    "worktreeDir",
    location.physical,
    "source repository",
    repo.repoPath
  );
  return {
    worktreePath,
    worktreeRealPath: location.physical,
    exists: location.exists,
    metaPath: getTaskWorktreeMetaPath(ledgerDir, task.id),
    expected: {
      version: 2,
      taskId: String(task.id),
      workspaceRevision: task.workspaceRevision,
      projectSlug,
      ledgerRealPath,
      ...repo,
      worktreeDirRealPath,
      worktreePath,
      worktreeRealPath: location.physical,
      branch: getTaskBranchName(task.id)
    }
  };
}
function readWorktreeRecord(ctx) {
  const meta = readRegularJson(ctx.metaPath);
  if (!meta) return null;
  for (const [key, expected] of Object.entries(ctx.expected)) {
    const equal = [
      "ledgerRealPath",
      "repoPath",
      "gitCommonDir",
      "worktreeDirRealPath",
      "worktreePath",
      "worktreeRealPath"
    ].includes(key) ? samePath(meta[key], expected) : meta[key] === expected;
    if (!equal)
      throw mismatch(ctx.worktreePath, `recorded ${key} does not match`);
  }
  if (typeof meta.instanceId !== "string" || !instanceIdPattern.test(meta.instanceId)) {
    throw mismatch(
      ctx.worktreePath,
      "missing or invalid recorded worktree instance ID"
    );
  }
  if (!["ready", "removing", "prunePending", "removed"].includes(meta.phase) || typeof meta.gitDir !== "string" || !isAbsolute3(meta.gitDir) || typeof meta.createdAt !== "string" || meta.integrationRef !== null && typeof meta.integrationRef !== "string") {
    throw mismatch(ctx.worktreePath, "invalid worktree metadata");
  }
  return meta;
}
function matchingRegistration(ctx) {
  const matches = worktreeList(ctx.expected.repoPath).map((entry2, index2) => ({ entry: entry2, index: index2 })).filter(
    ({ entry: entry2 }) => samePath(entry2.path, ctx.worktreePath) || samePath(
      inspectStoragePath("registered worktree", entry2.path).physical,
      ctx.worktreeRealPath
    )
  );
  if (!matches.length) return null;
  const [{ entry, index }] = matches;
  if (matches.length !== 1 || index === 0 || entry.bare || entry.detached || entry.prunable !== void 0 || entry.branch !== `refs/heads/${ctx.expected.branch}`) {
    throw mismatch(
      ctx.worktreePath,
      "Git registration is not the expected linked worktree"
    );
  }
  if (entry.locked !== void 0)
    throw workspaceError(
      "IN_USE",
      `Git worktree is locked: ${ctx.worktreePath}`
    );
  return entry;
}
function verifyWorktree(ctx, registration, meta) {
  const { worktreePath, expected } = ctx;
  if (!ctx.exists || !registration)
    throw mismatch(
      worktreePath,
      "directory and Git registration were not both found"
    );
  const root = gitText(worktreePath, ["rev-parse", "--show-toplevel"]);
  const common = realpathSync4(
    gitText(worktreePath, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir"
    ])
  );
  const gitDir = realpathSync4(
    gitText(worktreePath, ["rev-parse", "--absolute-git-dir"])
  );
  const dotGit = join14(ctx.worktreeRealPath, ".git");
  const backlink = utf82.decode(readFileSync8(join14(gitDir, "gitdir"))).replace(process.platform === "win32" ? /\r?\n$/ : /\n$/, "");
  const branch = gitText(worktreePath, ["symbolic-ref", "HEAD"]);
  if (!samePath(realpathSync4(root), ctx.worktreeRealPath) || !samePath(common, expected.gitCommonDir) || !samePath(dirname6(gitDir), join14(common, "worktrees")) || !lstatSync7(dotGit).isFile() || !samePath(realpathSync4(resolve9(gitDir, backlink)), dotGit) || branch !== registration.branch || meta && !samePath(meta.gitDir, gitDir)) {
    throw mismatch(worktreePath, "Git directory identity or branch changed");
  }
  if (meta) {
    const markerPath = join14(gitDir, instanceMarker);
    let marker;
    try {
      if (lstatSync7(markerPath, { throwIfNoEntry: false })?.isFile())
        marker = readFileSync8(markerPath, "utf8");
    } catch (cause) {
      throw mismatch(
        worktreePath,
        `cannot read Git worktree instance marker: ${cause.message}`
      );
    }
    if (marker !== `${meta.instanceId}
`) {
      throw mismatch(
        worktreePath,
        "Git worktree instance marker is missing or does not match"
      );
    }
  }
  return gitDir;
}
function ensureTaskWorktree(ledgerDir, task, projectSlug, storage) {
  const original = worktreeContext(ledgerDir, task, projectSlug, storage);
  return withRepositoryLock(original.expected, () => {
    const ctx = worktreeContext(ledgerDir, task, projectSlug, storage);
    if (!samePath(ctx.expected.gitCommonDir, original.expected.gitCommonDir)) {
      throw mismatch(
        ctx.worktreePath,
        "source Git directory changed while acquiring the lock"
      );
    }
    assertWorktreeIdle(ledgerDir, task.id);
    const meta = readWorktreeRecord(ctx);
    const registration = matchingRegistration(ctx);
    if (meta) {
      if (meta.phase !== "ready")
        throw mismatch(ctx.worktreePath, `record is in phase ${meta.phase}`);
      verifyWorktree(ctx, registration, meta);
      return;
    }
    if (ctx.exists || registration)
      throw mismatch(
        ctx.worktreePath,
        "missing required metadata for occupied worktree"
      );
    const { repoPath, branch } = ctx.expected;
    if (git(
      repoPath,
      ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`],
      {
        statuses: [0, 1]
      }
    ).status === 0) {
      throw mismatch(
        ctx.worktreePath,
        `task branch ${branch} exists without bound metadata`
      );
    }
    const parent = dirname6(ctx.worktreePath);
    try {
      mkdirSync8(parent, { recursive: true });
    } catch (cause) {
      throw storageError("PATH_ACCESS", "worktreeDir", parent, "Create", cause);
    }
    const before = worktreeContext(ledgerDir, task, projectSlug, storage);
    if (before.exists || !samePath(before.worktreeRealPath, ctx.worktreeRealPath) || !samePath(before.expected.gitCommonDir, ctx.expected.gitCommonDir)) {
      throw mismatch(
        ctx.worktreePath,
        "worktree or repository location changed before creation"
      );
    }
    const baseRef = task.workspace.baseRef;
    const target = integrationRef(repoPath, baseRef, branch);
    const startPoint = gitText(repoPath, [
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${baseRef || "HEAD"}^{commit}`
    ]);
    git(
      repoPath,
      ["worktree", "add", "-b", branch, "--", ctx.worktreePath, startPoint],
      { path: ctx.worktreePath }
    );
    try {
      const after = worktreeContext(ledgerDir, task, projectSlug, storage);
      if (!samePath(after.worktreeRealPath, ctx.worktreeRealPath) || !samePath(after.expected.gitCommonDir, ctx.expected.gitCommonDir)) {
        throw mismatch(
          ctx.worktreePath,
          "worktree or repository location changed after creation"
        );
      }
      const gitDir = verifyWorktree(after, matchingRegistration(after), null);
      const instanceId = randomUUID4();
      writeFileSync5(join14(gitDir, instanceMarker), `${instanceId}
`, {
        flag: "wx",
        flush: true
      });
      writeWorkspaceRecord(ctx.metaPath, {
        ...after.expected,
        gitDir,
        instanceId,
        integrationRef: target,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        phase: "ready"
      });
    } catch (cause) {
      throw storageError(
        cause.code ?? "WORKSPACE_MISMATCH",
        "worktreeDir",
        ctx.worktreePath,
        "Git created a worktree; verify the retained worktree and metadata manually",
        cause
      );
    }
  });
}
function resolveWorkspaceRuntime(ledgerDir, task, { ensure = false, storage, projectSlug } = {}) {
  const ws = task.workspace || { mode: "none" };
  if (ws.mode === "none" || ws.mode === "dir") {
    const cwd = ws.mode === "none" ? join14(ledgerDir, "tasks", String(task.id)) : resolve9(ws.path);
    if (ensure && ws.mode === "none") mkdirSync8(cwd, { recursive: true });
    if (ensure && ws.mode === "dir" && !existsSync7(cwd)) {
      throw new Error(
        `Workspace directory does not exist for task ${task.id}: ${cwd}`
      );
    }
    return {
      mode: ws.mode,
      cwd,
      resourceLockKey: ws.mode === "dir" ? normalizeResourceLockKey(cwd) : null,
      repoPath: ws.mode === "dir" ? cwd : null,
      worktreePath: null,
      branch: null
    };
  }
  if (ws.mode !== "git-worktree")
    throw new Error(`Unsupported workspace mode: "${ws.mode}"`);
  storage ??= resolveStorage({ ledgerOption: ledgerDir });
  projectSlug ??= loadLedgerState(ledgerDir).project.slug;
  assertStorage(storage, ["configHome", "dataDir", "worktreeDir", "ledger"]);
  const worktreePath = getTaskWorktreePath(
    storage.paths.worktreeDir.path,
    projectSlug,
    task.id
  );
  const runtime = {
    mode: ws.mode,
    cwd: worktreePath,
    resourceLockKey: null,
    repoPath: resolve9(ws.path),
    worktreePath,
    branch: getTaskBranchName(task.id)
  };
  return ensure ? ensureTaskWorktree(ledgerDir, task, projectSlug, storage).then(
    () => runtime
  ) : runtime;
}

// src/prune-worktrees.mjs
import { lstatSync as lstatSync8, realpathSync as realpathSync5 } from "node:fs";
import { isAbsolute as isAbsolute4, join as join15 } from "node:path";
var skipped = /* @__PURE__ */ new Set([
  "IN_USE",
  "NOT_TERMINAL",
  "NOT_GIT_WORKTREE",
  "WORKSPACE_MISMATCH",
  "DIRTY",
  "IGNORED_PRESENT",
  "UNVERIFIABLE",
  "NOT_MERGED",
  "OTHER_PRUNE_CANDIDATES"
]);
var oidPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function assertClean(ctx) {
  const cwd = ctx.worktreePath;
  for (const name6 of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "REBASE_HEAD",
    "rebase-apply",
    "rebase-merge",
    "sequencer",
    "BISECT_START",
    "index.lock"
  ]) {
    const path = gitText(cwd, [
      "rev-parse",
      "--path-format=absolute",
      "--git-path",
      name6
    ]);
    if (!isAbsolute4(path) || lstatSync8(path, { throwIfNoEntry: false })) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Worktree has an in-progress Git operation (${name6}) at ${cwd}.`
      );
    }
  }
  const sparse = gitText(
    cwd,
    ["config", "--type=bool", "--get", "core.sparseCheckout"],
    { statuses: [0, 1] }
  );
  if (sparse === "true")
    throw workspaceError("UNVERIFIABLE", `Sparse checkout at ${cwd}.`);
  const index = git(cwd, ["ls-files", "-v", "--stage", "-z"]).stdout;
  let start = 0;
  for (let i = 0; i < index.length; i++) {
    if (index[i] !== 0) continue;
    const prefix = index.subarray(start, start + 8).toString("ascii");
    if (!/^H (?:100644|100755|120000)$/.test(prefix)) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Submodule, hidden or unmerged index entry at ${cwd}.`
      );
    }
    start = i + 1;
  }
  if (start !== index.length)
    throw workspaceError(
      "UNVERIFIABLE",
      `Incomplete Git index output at ${cwd}.`
    );
  const { stdout: status, stderr } = git(cwd, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
    "--ignore-submodules=none",
    "--no-renames"
  ]);
  if (stderr.length) {
    throw workspaceError(
      "UNVERIFIABLE",
      `Cannot verify a complete Git status scan at ${cwd}: ${stderr.toString("utf8").trim()}`
    );
  }
  if (!status.length) return;
  const items = status.toString("utf8").split("\0");
  if (items.at(-1) !== "")
    throw workspaceError("UNVERIFIABLE", `Incomplete Git status at ${cwd}.`);
  items.pop();
  const ignored = items.filter((item) => item.startsWith("!! "));
  if (ignored.length) {
    const examples = ignored.slice(0, 3).map((item) => JSON.stringify(item.slice(3))).join(", ");
    throw workspaceError(
      "IGNORED_PRESENT",
      `Ignored files at ${cwd}: ${examples}. Back up private files and move disposable build output out of the worktree before retrying.`
    );
  }
  throw workspaceError("DIRTY", `Uncommitted or untracked work at ${cwd}.`);
}
function commitOid(repo, ref) {
  const oid = gitText(repo, [
    "rev-parse",
    "--verify",
    "--end-of-options",
    `${ref}^{commit}`
  ]);
  if (!oidPattern.test(oid))
    throw workspaceError(
      "UNVERIFIABLE",
      `Invalid commit for ${ref} at ${repo}.`
    );
  return oid;
}
function verifyMerged(ctx, task, meta, registration) {
  verifyWorktree(ctx, registration, meta);
  assertClean(ctx);
  const repo = meta.repoPath;
  const headOid = commitOid(repo, `refs/heads/${meta.branch}`);
  const target = integrationRef(repo, task.workspace.baseRef, meta.branch);
  if (registration.HEAD !== headOid || commitOid(ctx.worktreePath, "HEAD") !== headOid || !target || target !== meta.integrationRef || gitText(repo, ["rev-parse", "--is-shallow-repository"]) !== "false") {
    throw workspaceError(
      "UNVERIFIABLE",
      `Cannot verify complete history and the integration target for ${ctx.worktreePath}.`
    );
  }
  const targetOid = commitOid(repo, target);
  if (target.startsWith("refs/remotes/origin/")) {
    const remoteRef = `refs/heads/${target.slice("refs/remotes/origin/".length)}`;
    const remote = gitText(
      repo,
      ["ls-remote", "--exit-code", "--refs", "origin", remoteRef],
      { statuses: [0, 2, 128] }
    );
    if (remote !== `${targetOid}	${remoteRef}`) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Cannot confirm ${target} at the local tip. Check connectivity and synchronize the tracking branch.`
      );
    }
  }
  if (git(repo, ["merge-base", "--is-ancestor", headOid, targetOid], {
    statuses: [0, 1]
  }).status === 1) {
    throw workspaceError(
      "NOT_MERGED",
      `${headOid} is not an ancestor of ${target} (${targetOid}).`
    );
  }
  assertPruneIsolated(repo);
  return { headOid, targetOid };
}
function assertPruneIsolated(repo) {
  const probe = git(repo, [
    "worktree",
    "prune",
    "--dry-run",
    "--verbose",
    "--expire",
    "never"
  ]);
  if (probe.stdout.length || probe.stderr.length) {
    throw workspaceError(
      "OTHER_PRUNE_CANDIDATES",
      `Git prune could affect another registration in ${repo}; inspect git worktree list before retrying.`
    );
  }
}
function checkOtherUsers(state, task, ctx, storage, cwd) {
  if (containsPath(ctx.worktreePath, cwd) || containsPath(ctx.worktreeRealPath, realpathSync5(cwd))) {
    throw workspaceError("IN_USE", `Invoke from outside ${ctx.worktreePath}.`);
  }
  for (const other of state.tasks.values()) {
    if (other.id === task.id || isTerminalStatus(other.status)) continue;
    const paths = other.workspace?.path ? [other.workspace.path] : [];
    if (other.workspace?.mode === "git-worktree") {
      paths.push(
        getTaskWorktreePath(
          storage.paths.worktreeDir.path,
          state.project.slug,
          other.id
        )
      );
    }
    for (const path of paths) {
      const { physical } = inspectStoragePath("other task workspace", path);
      if (containsPath(ctx.worktreeRealPath, physical) || other.workspace.mode === "dir" && containsPath(physical, ctx.worktreeRealPath)) {
        throw workspaceError(
          "IN_USE",
          `Task ${other.id} uses ${path}, which overlaps ${ctx.worktreePath}.`
        );
      }
    }
  }
}
async function pruneTaskWorktree({
  storage,
  taskId: taskId2,
  dryRun = false,
  cwd = process.cwd()
}) {
  return runPrune({ storage, taskId: taskId2, dryRun, cwd });
}
function pruneUnderArchiveLocks({
  storage,
  taskId: taskId2,
  dryRun,
  cwd,
  check
}) {
  return runPrune({ storage, taskId: taskId2, dryRun, cwd, check });
}
async function runPrune({ storage, taskId: taskId2, dryRun, cwd, check }) {
  const result = {
    ok: false,
    taskId: taskId2,
    status: "failed",
    reason: null,
    worktreePath: null,
    removed: false,
    pruned: false,
    hint: null
  };
  try {
    if (!isCanonicalTaskId(taskId2))
      throw workspaceError(
        "INVALID_TASK",
        "Provide a positive decimal --task ID."
      );
    const ledger = requireLedger(storage);
    assertLedgerInitialized(ledger);
    const validate2 = check ?? guardProjectAccess(ledger).check;
    const withLedger = (fn) => check ? fn() : withExclusiveLock(getLedgerLockPath(ledger), fn, { validate: validate2 });
    const withRunner = (fn) => check ? fn() : withExclusiveLock(join15(ledger, ".runner.lock"), fn, {
      timeoutMs: 200,
      validate: validate2
    });
    const inspect2 = () => {
      const state = loadLedgerState(ledger);
      const task = state.tasks.get(String(taskId2));
      if (!task)
        throw workspaceError("INVALID_TASK", `Unknown task ${taskId2}.`);
      if (!isTerminalStatus(task.status))
        throw workspaceError(
          "NOT_TERMINAL",
          `Task ${taskId2} is ${task.status}.`
        );
      if (task.workspace?.mode !== "git-worktree")
        throw workspaceError(
          "NOT_GIT_WORKTREE",
          `Task ${taskId2} does not use a Git worktree.`
        );
      assertWorktreeIdle(ledger, taskId2);
      result.worktreePath = getTaskWorktreePath(
        storage.paths.worktreeDir.path,
        state.project.slug,
        task.id
      );
      const ctx = worktreeContext(ledger, task, state.project.slug, storage);
      checkOtherUsers(state, task, ctx, storage, cwd);
      const meta = readWorktreeRecord(ctx);
      if (!meta) throw mismatch(ctx.worktreePath, "missing worktree metadata");
      return { task, ctx, meta };
    };
    const evaluate = ({ task, ctx, meta }) => {
      const registration = matchingRegistration(ctx);
      if ((meta.phase === "removing" || meta.phase === "prunePending" || meta.phase === "removed") && !ctx.exists && !registration) {
        assertWorktreeAbsent(ctx);
        result.removed = true;
        assertBranchPreserved(ctx, meta);
        if (meta.phase !== "removed") assertPruneIsolated(meta.repoPath);
        return { recovery: true };
      }
      if (!["ready", "removing"].includes(meta.phase)) {
        throw mismatch(
          ctx.worktreePath,
          `unexpected directory or registration in phase ${meta.phase}`
        );
      }
      return {
        recovery: false,
        ...verifyMerged(ctx, task, meta, registration)
      };
    };
    const outcome = await withRunner(async () => {
      const initial = await withLedger(inspect2);
      const preflight = await withRepositoryLock(
        initial.meta,
        () => evaluate(initial)
      );
      if (dryRun) {
        if (preflight.recovery) result.removed = true;
        if (initial.meta.phase === "removed") result.pruned = true;
        return initial.meta.phase === "removed" ? "alreadyRemoved" : "eligible";
      }
      return withLedger(async () => {
        const final = inspect2();
        if (JSON.stringify(final.meta) !== JSON.stringify(initial.meta)) {
          throw mismatch(
            final.ctx.worktreePath,
            "worktree metadata changed after preflight"
          );
        }
        return withRepositoryLock(final.meta, () => {
          const current = inspect2();
          const { ctx, meta } = current;
          if (JSON.stringify(meta) !== JSON.stringify(final.meta)) {
            throw mismatch(
              ctx.worktreePath,
              "worktree metadata changed while locking the repository"
            );
          }
          const proof = evaluate(current);
          if (JSON.stringify(proof) !== JSON.stringify(preflight)) {
            throw mismatch(
              ctx.worktreePath,
              "Git evidence changed after preflight"
            );
          }
          if (meta.phase === "removed") {
            result.removed = true;
            result.pruned = true;
            return "alreadyRemoved";
          }
          if (!proof.recovery) {
            Object.assign(meta, {
              phase: "removing",
              headOid: proof.headOid,
              targetOid: proof.targetOid
            });
            writeWorkspaceRecord(ctx.metaPath, meta);
            const check2 = inspect2();
            const evidence = evaluate(check2);
            if (JSON.stringify(check2.meta) !== JSON.stringify(meta) || JSON.stringify(evidence) !== JSON.stringify(proof)) {
              throw mismatch(
                ctx.worktreePath,
                "worktree changed immediately before removal"
              );
            }
            validate2();
            git(meta.repoPath, ["worktree", "remove", "--", ctx.worktreePath], {
              path: ctx.worktreePath
            });
            assertRemoved(ctx, meta);
          }
          result.removed = true;
          if (meta.phase !== "prunePending")
            writeWorkspaceRecord(ctx.metaPath, {
              ...meta,
              phase: "prunePending"
            });
          assertPruneIsolated(meta.repoPath);
          validate2();
          git(meta.repoPath, ["worktree", "prune", "--expire", "never"]);
          assertRemoved(ctx, meta);
          result.pruned = true;
          writeWorkspaceRecord(ctx.metaPath, { ...meta, phase: "removed" });
          return "removed";
        });
      });
    });
    return { ...result, ok: true, status: outcome };
  } catch (err) {
    const reason = err.code === "LOCK_TIMEOUT" ? "IN_USE" : err.code ?? "ERROR";
    return {
      ...result,
      reason,
      status: skipped.has(reason) && !result.removed ? "skipped" : "failed",
      hint: reason === "IN_USE" ? `${err.message} Stop the Runner and verify no worker or editor is using the worktree.` : err.message,
      ...err.details && { details: err.details }
    };
  }
}
function assertRemoved(ctx, meta) {
  assertWorktreeAbsent(ctx);
  assertBranchPreserved(ctx, meta);
}
function assertWorktreeAbsent(ctx) {
  if (lstatSync8(ctx.worktreePath, { throwIfNoEntry: false }) || matchingRegistration(ctx)) {
    throw mismatch(
      ctx.worktreePath,
      "cannot confirm removal of both the directory and Git registration"
    );
  }
}
function assertBranchPreserved(ctx, meta) {
  if (!oidPattern.test(meta.headOid ?? "") || !oidPattern.test(meta.targetOid ?? "") || commitOid(meta.repoPath, `refs/heads/${meta.branch}`) !== meta.headOid) {
    throw mismatch(ctx.worktreePath, "cannot confirm the preserved branch");
  }
}

// src/project-archive.mjs
import {
  closeSync as closeSync4,
  fsyncSync as fsyncSync2,
  linkSync,
  lstatSync as lstatSync11,
  mkdirSync as mkdirSync10,
  mkdtempSync as mkdtempSync2,
  openSync as openSync4,
  readFileSync as readFileSync10,
  readdirSync as readdirSync7,
  realpathSync as realpathSync7,
  renameSync as renameSync2,
  rmdirSync as rmdirSync2,
  rmSync as rmSync4,
  unlinkSync as unlinkSync6,
  writeFileSync as writeFileSync6
} from "node:fs";
import { basename as basename5, dirname as dirname8, isAbsolute as isAbsolute5, join as join18 } from "node:path";

// src/archive-format.mjs
import { createHash as createHash3 } from "node:crypto";
import {
  closeSync as closeSync3,
  constants as constants4,
  createWriteStream,
  fstatSync as fstatSync2,
  lstatSync as lstatSync9,
  mkdirSync as mkdirSync9,
  openSync as openSync3,
  readSync as readSync2,
  readdirSync as readdirSync5,
  realpathSync as realpathSync6,
  writeSync
} from "node:fs";
import { dirname as dirname7, join as join16, relative as relative2 } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createGzip, createInflateRaw } from "node:zlib";
var MiB = 1024 ** 2;
var GiB = 1024 ** 3;
var maxManifest = 16 * MiB;
var maxEntries = 1e5;
var maxFile = 4 * GiB;
var maxFiles = 16 * GiB;
var maxInflated = 17 * GiB;
var maxEvents = 128 * MiB;
var maxObject = 256 * MiB;
var block = 512;
var zeroBlock = Buffer.alloc(block);
var device = /^(?:con|prn|aux|nul|(?:com|lpt)[0-9¹²³])(?:\.|$)/iu;
var unsafe = /[\p{Cc}<>:"|?*\\]/u;
var utf83 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
var readFlags = constants4.O_RDONLY | (constants4.O_NOFOLLOW ?? 0) | (constants4.O_NONBLOCK ?? 0);
function archiveError(code6, message2, details = {}) {
  return Object.assign(new Error(message2), { code: code6, ...details });
}
function invalid(message2) {
  throw archiveError("ARCHIVE_INVALID", message2);
}
function limit(message2) {
  throw archiveError("LIMIT_EXCEEDED", message2);
}
function assertArchiveSlug(value, code6 = "INVALID_ARGUMENT") {
  if (typeof value === "string" && value.length && Buffer.byteLength(value) <= 220 && !device.test(value) && /^[a-z0-9\u4e00-\u9fff]+(?:-[a-z0-9\u4e00-\u9fff]+)*$/u.test(value) && slugifyProjectName(value) === value)
    return value;
  throw archiveError(code6, "Expected a canonical, portable project slug.");
}
function pathParts(path) {
  if (typeof path !== "string" || path.normalize("NFC") !== path || Buffer.from(path).toString("utf8") !== path)
    invalid("Invalid archive path encoding.");
  const parts = path.split("/");
  if (parts.length > 64 || Buffer.byteLength(path) > 4096)
    limit("Archive path exceeds depth or length limits.");
  if (parts.some(
    (part) => !part || unsafe.test(part) || /[. ]$/.test(part) || device.test(part) || Buffer.byteLength(part) > 255
  ))
    invalid("Archive path contains a non-portable component.");
  return parts;
}
function reserved(parts) {
  const [root, id, name6] = parts.map((part) => part.toLowerCase());
  if ([
    ".runner.lock",
    ".runner.lock.flock",
    ".ledger.lock",
    ".ledger.lock.flock",
    ".project-identity.json",
    ".restore-incomplete",
    ".restore-events",
    "snapshots"
  ].includes(root))
    return true;
  return root === "tasks" && /^[1-9]\d*$/.test(id ?? "") && (name6 === ".worktree" || parts.length === 3 && [".worktree-meta.json", ".worktree-in-use.json"].includes(name6));
}
function assertFields(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key)))
    invalid("Invalid archive manifest fields.");
}
function comparePaths(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
function budget() {
  let total = 0;
  let events = 0;
  const sizes = /* @__PURE__ */ new Map();
  return (parts, size) => {
    total += size;
    if (size > maxFile || total > maxFiles)
      limit("Archive file size limit exceeded.");
    if (parts[0] === "events" && (events += size) > maxEvents)
      limit("Archive event history exceeds the replay limit.");
    if (parts[0] === "objects" && parts.length > 2) {
      const sizeOfObject = (sizes.get(parts[1]) ?? 0) + size;
      if (sizeOfObject > maxObject)
        limit("Archive object exceeds the verification limit.");
      sizes.set(parts[1], sizeOfObject);
    }
  };
}
function validateManifest(manifest) {
  assertFields(manifest, [
    "format",
    "version",
    "slug",
    "historySlug",
    "latestSeq",
    "entries"
  ]);
  if (manifest.format !== "silvermoon-project" || manifest.version !== 1 || !Number.isSafeInteger(manifest.latestSeq) || manifest.latestSeq < 1 || !Array.isArray(manifest.entries))
    invalid("Unsupported or invalid archive manifest.");
  assertArchiveSlug(manifest.slug, "ARCHIVE_INVALID");
  assertArchiveSlug(manifest.historySlug, "ARCHIVE_INVALID");
  if (manifest.entries.length > maxEntries) limit("Too many archive entries.");
  const seen = /* @__PURE__ */ new Map();
  const addSize = budget();
  let previous = "";
  for (const entry of manifest.entries) {
    const file = entry?.kind === "file";
    if (!file && entry?.kind !== "dir") invalid("Invalid archive entry kind.");
    assertFields(
      entry,
      file ? ["path", "kind", "size", "sha256"] : ["path", "kind"]
    );
    const parts = pathParts(entry.path);
    const key = entry.path.toUpperCase().normalize("NFC");
    const parent = parts.slice(0, -1).join("/");
    if (comparePaths(previous, entry.path) >= 0 || seen.has(key) || parent && seen.get(parent.toUpperCase().normalize("NFC")) !== parent || reserved(parts) || parts.some((part) => part.toLowerCase() === ".git"))
      invalid("Archive contains a reserved, conflicting, or undeclared path.");
    seen.set(key, file ? null : entry.path);
    previous = entry.path;
    if (file) {
      if (!Number.isSafeInteger(entry.size) || entry.size < 0 || typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256))
        invalid("Invalid archive size or digest.");
      addSize(parts, entry.size);
    }
  }
  return manifest;
}
function parseUniqueJson(text) {
  const value = JSON.parse(text);
  const scopes = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"\s*:?|[{}[\]]/g)) {
    const token = match[0];
    if (token === "{") scopes.push(/* @__PURE__ */ new Set());
    else if (token === "[") scopes.push(null);
    else if (token === "}" || token === "]") scopes.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      const keys = scopes.at(-1);
      if (keys.has(key)) invalid("Duplicate JSON key.");
      keys.add(key);
    }
  }
  return value;
}
function parseManifest(bytes) {
  let value;
  try {
    value = parseUniqueJson(utf83.decode(bytes));
  } catch {
    invalid("Archive manifest is not unambiguous UTF-8 JSON.");
  }
  return validateManifest(value);
}
function sourceStat(path) {
  return lstatSync9(path, { bigint: true });
}
function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}
function* readBytes(fd, offset, remaining) {
  while (remaining) {
    const chunk = Buffer.allocUnsafe(Math.min(remaining, 64 * 1024));
    const size = readSync2(fd, chunk, 0, chunk.length, offset);
    if (!size) return;
    remaining -= size;
    offset += size;
    yield chunk.subarray(0, size);
  }
}
async function* sourceBytes(path, expectedSize) {
  const stat = sourceStat(path);
  if (!stat.isFile() || stat.nlink !== 1n || stat.size !== BigInt(expectedSize))
    throw archiveError(
      "STORAGE_UNSAFE",
      "Project file changed or is not a private regular file."
    );
  const fd = openSync3(path, readFlags);
  try {
    if (!sameFile(stat, fstatSync2(fd, { bigint: true })))
      throw archiveError(
        "STORAGE_UNSAFE",
        "Project file changed while opening it."
      );
    let size = 0;
    for (const chunk of readBytes(fd, 0, expectedSize)) {
      size += chunk.length;
      yield chunk;
    }
    if (size !== expectedSize || !sameFile(stat, sourceStat(path)))
      throw archiveError(
        "STORAGE_UNSAFE",
        "Project file changed during backup."
      );
  } finally {
    closeSync3(fd);
  }
}
async function scanLedger(root) {
  const entries = [];
  const addSize = budget();
  const deviceId = sourceStat(root).dev;
  let estimatedManifestSize = 512;
  async function visit2(parts) {
    const dir = join16(root, ...parts);
    if (!sourceStat(dir).isDirectory())
      throw archiveError("STORAGE_UNSAFE", "Project directory was redirected.");
    for (const name6 of readdirSync5(dir)) {
      const child = [...parts, name6];
      const path = child.join("/");
      const full = join16(dir, name6);
      const stat = sourceStat(full);
      if (child.length === 3 && child[0] === "tasks" && name6.toLowerCase() === ".worktree-in-use.json")
        throw archiveError(
          "RUNNER_UNCERTAIN",
          "A task has an unresolved worktree occupancy record."
        );
      const excluded = reserved(child);
      if (stat.dev !== deviceId || stat.isSymbolicLink() || !stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1n) || name6.toLowerCase() === ".git" || excluded && name6.toLowerCase() !== name6)
        throw archiveError(
          "STORAGE_UNSAFE",
          "Project contains a link, nested Git checkout, or unsafe runtime entry."
        );
      if (excluded) {
        if ([".runner.lock", ".restore-incomplete", ".restore-events"].includes(
          name6
        ))
          throw archiveError(
            "RUNNER_UNCERTAIN",
            "Project contains an unresolved runtime marker."
          );
        const directory = name6 === ".worktree" || name6 === "snapshots";
        if (directory !== stat.isDirectory())
          throw archiveError(
            "STORAGE_UNSAFE",
            "Project runtime entry has an unexpected type."
          );
        continue;
      }
      if (entries.length >= maxEntries) limit("Too many project entries.");
      pathParts(path);
      estimatedManifestSize += Buffer.byteLength(path) + (stat.isDirectory() ? 30 : 140);
      if (estimatedManifestSize > maxManifest)
        limit("Project manifest exceeds 16 MiB.");
      if (stat.isDirectory()) {
        entries.push({ path, kind: "dir" });
        await visit2(child);
      } else {
        const size = Number(stat.size);
        addSize(child, size);
        const hash = createHash3("sha256");
        for await (const chunk of sourceBytes(full, size)) hash.update(chunk);
        entries.push({ path, kind: "file", size, sha256: hash.digest("hex") });
      }
    }
  }
  await visit2([]);
  return entries.sort((a, b) => comparePaths(a.path, b.path));
}
function octal(value, width) {
  return `${value.toString(8).padStart(width - 1, "0")}\0`;
}
function sumHeader(header2) {
  let sum = 0;
  for (let i = 0; i < block; i++) sum += i >= 148 && i < 156 ? 32 : header2[i];
  return sum;
}
function header(name6, size) {
  const bytes = Buffer.alloc(block);
  bytes.write(name6);
  bytes.write(octal(384, 8), 100);
  bytes.write(octal(0, 8), 108);
  bytes.write(octal(0, 8), 116);
  bytes.write(octal(size, 12), 124);
  bytes.write(octal(0, 12), 136);
  bytes.write("0", 156);
  bytes.write("ustar\x0000", 257);
  bytes.write(`${octal(sumHeader(bytes), 7)} `, 148);
  return bytes;
}
function member(index) {
  return `files/${String(index).padStart(8, "0")}`;
}
function padding(size) {
  return (block - size % block) % block;
}
async function writeArchive(path, root, manifest) {
  validateManifest(manifest);
  const bytes = Buffer.from(JSON.stringify(manifest));
  if (bytes.length > maxManifest) limit("Archive manifest exceeds 16 MiB.");
  async function* tar() {
    yield header("manifest.json", bytes.length);
    yield bytes;
    yield zeroBlock.subarray(0, padding(bytes.length));
    let index = 0;
    for (const entry of manifest.entries) {
      if (entry.kind !== "file") continue;
      yield header(member(++index), entry.size);
      const hash = createHash3("sha256");
      for await (const chunk of sourceBytes(
        join16(root, ...entry.path.split("/")),
        entry.size
      )) {
        hash.update(chunk);
        yield chunk;
      }
      if (hash.digest("hex") !== entry.sha256)
        throw archiveError(
          "STORAGE_UNSAFE",
          "Project file changed while writing the archive."
        );
      yield zeroBlock.subarray(0, padding(entry.size));
    }
    yield zeroBlock;
    yield zeroBlock;
  }
  await pipeline(
    Readable.from(tar()),
    createGzip(),
    createWriteStream(path, { flags: "wx", mode: 384, flush: true })
  );
}
function makeReader(inflate, maxInflatedBytes) {
  const stream = inflate[Symbol.asyncIterator]();
  let chunk = Buffer.alloc(0);
  let count = 0;
  let crc = 0;
  async function next() {
    const result = await stream.next();
    if (!result.done) {
      count += result.value.length;
      if (count > maxInflatedBytes)
        limit("Archive uncompressed stream exceeds its limit.");
      crc = crc32(result.value, crc);
    }
    chunk = result.done ? Buffer.alloc(0) : result.value;
    return !result.done;
  }
  async function* take(size) {
    while (size) {
      if (!chunk.length && !await next())
        invalid("Truncated archive member.");
      const length6 = Math.min(size, chunk.length);
      const slice = chunk.subarray(0, length6);
      chunk = chunk.subarray(length6);
      size -= length6;
      yield slice;
    }
  }
  return {
    take,
    async read(size) {
      const bytes = Buffer.allocUnsafe(size);
      let offset = 0;
      for await (const part of take(size)) offset += part.copy(bytes, offset);
      return bytes;
    },
    async zeros(size) {
      for await (const part of take(size))
        if (part.some((byte) => byte !== 0))
          invalid("Invalid tar padding or end marker.");
    },
    async finish(trailer) {
      if (chunk.length || await next())
        invalid("Unexpected trailing tar data.");
      if (crc !== trailer.readUInt32LE() || count % 2 ** 32 !== trailer.readUInt32LE(4))
        invalid("Invalid gzip CRC or stream length.");
    }
  };
}
function parseOctal(bytes) {
  const value = bytes.toString("latin1");
  if (!/^[0-7]+[\0 ]+$/.test(value)) invalid("Invalid USTAR numeric field.");
  return Number.parseInt(value, 8);
}
async function readHeader(reader, name6) {
  const bytes = await reader.read(block);
  const expected = Buffer.alloc(100);
  expected.write(name6);
  if (!bytes.subarray(0, 100).equals(expected) || bytes[156] !== 48 || bytes.toString("latin1", 257, 265) !== "ustar\x0000" || bytes.subarray(157, 257).some(Boolean) || bytes.subarray(345).some(Boolean) || parseOctal(bytes.subarray(148, 156)) !== sumHeader(bytes))
    invalid("Unexpected or invalid USTAR member.");
  return parseOctal(bytes.subarray(124, 136));
}
async function verifyArchive(path, useManifest, { maxInflatedBytes = maxInflated } = {}) {
  if (!Number.isSafeInteger(maxInflatedBytes) || maxInflatedBytes < 1)
    throw new RangeError("Expected a positive inflated stream limit.");
  const stat = sourceStat(path);
  if (!stat.isFile())
    throw archiveError("INVALID_ARGUMENT", "Archive must be a regular file.");
  if (stat.size > BigInt(maxInflated + 128 * MiB))
    limit("Compressed archive exceeds its size limit.");
  if (stat.size < 20n) invalid("Truncated gzip archive.");
  const fd = openSync3(path, readFlags);
  const framing = Buffer.alloc(10);
  const trailer = Buffer.alloc(8);
  try {
    if (!sameFile(stat, fstatSync2(fd, { bigint: true })))
      invalid("Archive changed while opening it.");
    if (readSync2(fd, framing, 0, 10, 0) !== 10 || readSync2(fd, trailer, 0, 8, Number(stat.size) - 8) !== 8 || framing[0] !== 31 || framing[1] !== 139 || framing[2] !== 8 || framing[3] !== 0)
      invalid("Unsupported gzip framing.");
    const inflate = createInflateRaw();
    const input = Readable.from(readBytes(fd, 10, Number(stat.size) - 18));
    const pump = pipeline(input, inflate).then(
      () => null,
      (error) => error
    );
    try {
      const reader = makeReader(
        inflate,
        Math.min(maxInflatedBytes, maxInflated)
      );
      const length6 = await readHeader(reader, "manifest.json");
      if (length6 > maxManifest) limit("Archive manifest exceeds 16 MiB.");
      const manifest = parseManifest(await reader.read(length6));
      await reader.zeros(padding(length6));
      let used = false;
      const result = await useManifest(
        manifest,
        async (target, { stageEvents = false, created = () => {
        } } = {}) => {
          if (used) throw new Error("Archive stream was already consumed.");
          used = true;
          let index = 0;
          for (const entry of manifest.entries) {
            const parts = entry.path.split("/");
            if (stageEvents && parts[0] === "events")
              parts[0] = ".restore-events";
            const dest = join16(target, ...parts);
            const checkParent = () => {
              const parent = dirname7(dest);
              if (!lstatSync9(parent).isDirectory() || relative2(parent, realpathSync6(parent)))
                invalid("Archive destination directory was redirected.");
            };
            if (entry.kind === "dir") {
              checkParent();
              mkdirSync9(dest, { mode: 448 });
              created(dest, true);
              continue;
            }
            if (await readHeader(reader, member(++index)) !== entry.size)
              invalid("Archive member size does not match its manifest.");
            checkParent();
            const hash = createHash3("sha256");
            const destFd = openSync3(dest, "wx", 384);
            try {
              created(dest, false);
              for await (const part of reader.take(entry.size)) {
                hash.update(part);
                let offset = 0;
                while (offset < part.length) {
                  const written = writeSync(
                    destFd,
                    part,
                    offset,
                    part.length - offset
                  );
                  if (!written)
                    throw archiveError(
                      "IO_ERROR",
                      "Could not write restored archive member."
                    );
                  offset += written;
                }
              }
            } finally {
              closeSync3(destFd);
            }
            if (hash.digest("hex") !== entry.sha256)
              invalid("Archive member digest mismatch.");
            await reader.zeros(padding(entry.size));
          }
          await reader.zeros(block * 2);
          await reader.finish(trailer);
          const streamError = await pump;
          if (streamError) throw streamError;
          if (inflate.bytesWritten !== Number(stat.size) - 18 || !sameFile(stat, sourceStat(path)))
            invalid(
              "Trailing compressed data or archive changed during verification."
            );
        }
      );
      if (!used) throw new Error("Archive was not fully verified.");
      return result;
    } catch (error) {
      if (typeof error.code === "string" && error.code.startsWith("Z_"))
        invalid("Invalid compressed archive data.");
      throw error;
    } finally {
      inflate.destroy();
      await pump;
    }
  } finally {
    closeSync3(fd);
  }
}

// src/archive-ledger.mjs
var import_yaml = __toESM(require_dist(), 1);
import { lstatSync as lstatSync10, readFileSync as readFileSync9, readdirSync as readdirSync6 } from "node:fs";
import { join as join17 } from "node:path";
var decode22 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function requireFile(path) {
  if (!lstatSync10(path).isFile()) throw new Error("Expected a ledger file.");
}
function verifyBundle(root, required = true) {
  const path = join17(root, ".bundle.yaml");
  const stat = lstatSync10(path, { throwIfNoEntry: false });
  if (!stat && !required) return;
  if (!stat?.isFile() || stat.size > 1024 ** 2)
    throw new Error("Invalid bundle manifest.");
  const manifest = (0, import_yaml.parse)(decode22.decode(readFileSync9(path)), {
    maxAliasCount: 0
  });
  requireFile(join17(root, ...pathParts(manifest?.entry)));
  if (manifest.type !== void 0)
    requireFile(join17(root, ...pathParts(manifest.type)));
}
function eventReferences(event, refs) {
  const p = event.payload;
  const checkTower = (spec) => {
    for (const stage of spec.stages) {
      if (validateStageId(stage.id) !== stage.id || validateDeliverableName(stage.deliverable) !== stage.deliverable || validateRoleId(stage.proposer) !== stage.proposer)
        throw new Error("Invalid stage path or role in ledger history.");
      pathParts(stage.deliverable);
      for (const approver of stage.approvers ?? [])
        if (approver !== "user" && validateRoleId(approver) !== approver)
          throw new Error("Invalid approver in ledger history.");
    }
    for (const item of extractAssetReferences(spec))
      add(item.sourceCid, { path: item.path });
  };
  const add = (cid, { path, bundle = false } = {}) => {
    if (typeof cid !== "string" || assertSafeCid(cid) !== cid)
      throw new Error("Invalid ledger object reference.");
    if (!refs.has(cid)) refs.set(cid, { bundle: false, assets: /* @__PURE__ */ new Set() });
    const ref = refs.get(cid);
    ref.bundle ||= bundle;
    if (path !== void 0) ref.assets.add(pathParts(path).join("/"));
  };
  switch (event.type) {
    case "project.initialized":
      add(p.wikiCid, { bundle: true });
      break;
    case "wiki.updated":
    case "role.defined":
    case "template.defined":
      add(p.cid, { bundle: true });
      break;
    case "stage.proposed":
      add(p.artifactCid, { bundle: true });
      break;
    case "preset.imported":
      add(p.sourceCid);
      for (const item of [
        ...p.roles,
        ...p.templates,
        ...p.roleMappings ?? [],
        ...p.templateMappings ?? []
      ])
        add(item.cid, { bundle: true });
      for (const template of p.templates) checkTower(template.towerSpec);
      break;
  }
  for (const item of p.assetReferences ?? [])
    add(item.sourceCid, { path: item.path });
  if (p.origin?.kind === "template")
    add(p.origin.templateCid, { bundle: true });
  if (p.towerSpec) checkTower(p.towerSpec);
  if (p.stage) checkTower({ stages: [p.stage] });
}
function replayArchiveLedger(root, { restoring = false } = {}) {
  const events = readEvents(root, { restoring });
  if (events[0]?.type !== "project.initialized" || events.slice(1).some(({ type }) => type === "project.initialized"))
    throw new Error(
      "Expected exactly one project initialization at the start of history."
    );
  const historySlug = assertArchiveSlug(
    events[0].payload.slug,
    "LEDGER_INVALID"
  );
  const raw = reduceEvents(events);
  const state = applyProjectIdentity(root, raw);
  return { historySlug, state, events };
}
async function verifyLedger(root, manifest, slug, { restoring = false } = {}) {
  try {
    for (const dir of [
      "events",
      "roles",
      "templates",
      "tasks",
      "wiki",
      "objects"
    ])
      if (!lstatSync10(join17(root, dir)).isDirectory())
        throw new Error("Missing ledger directory.");
    verifyBundle(root);
    verifyBundle(join17(root, "wiki"));
    requireFile(join17(root, "README.md"));
    for (const name6 of readdirSync6(join17(root, "events"))) {
      if (!/^(?:current|\d{6,}-\d{6,})\.jsonl$/.test(name6))
        throw new Error("Unexpected event segment name.");
      const path = join17(root, "events", name6);
      requireFile(path);
      const text = decode22.decode(readFileSync9(path));
      if (name6 === CURRENT_SEGMENT_FILENAME && text.length && !text.endsWith("\n"))
        throw new Error("Current event segment is missing its final newline.");
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const event = parseUniqueJson(line);
        if (!Number.isSafeInteger(event?.seq) || event.eventSchemaVersion !== EVENT_SCHEMA_VERSION || typeof event.actor !== "string" || typeof event.type !== "string" || !Number.isFinite(Date.parse(event.ts)) || !event.payload || Array.isArray(event.payload) || typeof event.payload !== "object")
          throw new Error("Malformed ledger event.");
      }
    }
    const { historySlug, state, events } = replayArchiveLedger(root, {
      restoring
    });
    if (historySlug !== manifest.historySlug || state.latestSeq !== manifest.latestSeq || state.project.slug !== slug)
      throw new Error("Archive manifest does not match ledger history.");
    const refs = /* @__PURE__ */ new Map();
    for (const event of events) {
      const { payload } = event;
      for (const id of [
        ...event.type === "task.created" ? [payload.id] : [],
        ...event.type !== "directive.added" && "taskId" in payload ? [payload.taskId] : [],
        ...payload.parentId == null ? [] : [payload.parentId],
        ...payload.dependsOn ?? [],
        ...payload.relatedTo ?? []
      ]) {
        if (!isCanonicalTaskId(id))
          throw new Error("Invalid task ID in event history.");
      }
      eventReferences(event, refs);
    }
    for (const task of state.tasks.values()) {
      if (!isCanonicalTaskId(task.id))
        throw new Error("Invalid task directory ID.");
      verifyBundle(join17(root, "tasks", String(task.id)));
    }
    for (const [cid, { bundle, assets }] of refs) {
      const object = await resolveObject(root, cid);
      verifyBundle(object, bundle);
      for (const path of assets) {
        const stat = lstatSync10(join17(object, ...pathParts(path)));
        if (!(stat.isFile() || stat.isDirectory()))
          throw new Error("Missing or invalid tower asset.");
      }
    }
    const loaded = loadLedgerState(root, { restoring });
    if (loaded.latestSeq !== state.latestSeq || JSON.stringify(loaded.project) !== JSON.stringify(state.project) || JSON.stringify([...loaded.tasks]) !== JSON.stringify([...state.tasks]))
      throw new Error("Restored ledger does not match full replay.");
    return state;
  } catch (cause) {
    throw archiveError(
      "LEDGER_INVALID",
      "Project ledger failed full history or artifact verification.",
      { cause }
    );
  }
}

// src/project-archive.mjs
var present = (path, bigint = false) => lstatSync11(path, { throwIfNoEntry: false, bigint });
var equalJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function storageUnsafe(message2) {
  throw archiveError("STORAGE_UNSAFE", message2);
}
function getStorage(storage, cwd) {
  const resolved = storage ?? resolveStorage({
    cwd,
    env: { ...process.env, SILVERMOON_LEDGER: void 0 }
  });
  const selected = { ...resolved, paths: { ...resolved.paths, ledger: null } };
  try {
    assertStorage(selected, [
      "configHome",
      "dataDir",
      "worktreeDir",
      "archiveDir"
    ]);
    return selected;
  } catch (cause) {
    throw archiveError("STORAGE_UNSAFE", cause.message, { cause });
  }
}
function inspect(field, path, options) {
  try {
    return inspectStoragePath(field, path, options);
  } catch (cause) {
    throw archiveError("STORAGE_UNSAFE", cause.message, { cause });
  }
}
function cliPath(value, cwd, option) {
  try {
    return normalizeStoragePath(value, cwd, option);
  } catch (cause) {
    throw archiveError("INVALID_ARGUMENT", cause.message, { cause });
  }
}
function projectLocation(storage, slug, createParent = false) {
  const data = storage.paths.dataDir.path;
  const parent = join18(data, "projects");
  const checkParent = () => inspect("projects", parent, {
    noLinksBelow: dirname8(data),
    write: createParent
  });
  let location = checkParent();
  if (!location.exists && createParent) {
    mkdirSync10(parent, { recursive: true, mode: 448 });
    location = checkParent();
  }
  return { parent, location, ledger: join18(parent, slug) };
}
function checkRunner(ledger) {
  const { status } = inspectRunner(ledger, { paused: false });
  if (status === "running")
    throw archiveError(
      "RUNNER_BUSY",
      "Stop the project's Runner before archiving."
    );
  if (status !== "stopped" || present(join18(ledger, RUNNER_LOCK_FILENAME)))
    throw archiveError(
      "RUNNER_UNCERTAIN",
      "Runner status could not be confirmed; inspect its lock and occupancy records."
    );
}
async function lockForArchive(path, fn, runner) {
  let entered = false;
  try {
    return await withOsMutex(path, (check) => {
      entered = true;
      return fn(() => {
        try {
          check();
        } catch (cause) {
          throw archiveError(
            "RUNNER_UNCERTAIN",
            "The archive mutex was lost.",
            { cause }
          );
        }
      });
    });
  } catch (error) {
    if (entered) throw error;
    if (error.code === "LOCK_TIMEOUT")
      throw archiveError(
        "LOCK_BUSY",
        `Could not acquire the ${runner ? "Runner" : "ledger"} mutex.`
      );
    throw archiveError(
      "RUNNER_UNCERTAIN",
      "Could not confirm the project mutex.",
      { cause: error }
    );
  }
}
function historyWorkspacePaths(events, state) {
  return new Set(
    [
      ...events.map((event) => event.payload?.workspace?.path),
      ...Array.from(state.tasks.values(), (task) => task.workspace?.path)
    ].filter((path) => typeof path === "string" && isAbsolute5(path))
  );
}
function readCheckoutRecords(ledger) {
  const records = /* @__PURE__ */ new Map();
  for (const id of readdirSync7(join18(ledger, "tasks"))) {
    if (!isCanonicalTaskId(id)) continue;
    const taskDir = join18(ledger, "tasks", id);
    if (!present(taskDir)?.isDirectory()) continue;
    const legacy = join18(taskDir, ".worktree");
    const meta = join18(taskDir, ".worktree-meta.json");
    const stat = present(meta);
    if (stat) {
      let record = null;
      if (stat.isFile() && stat.size < 64 * 1024) {
        try {
          record = JSON.parse(readFileSync10(meta, "utf8"));
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      records.set(id, { meta: true, record, legacy: Boolean(present(legacy)) });
    } else if (present(legacy)) {
      records.set(id, { legacy: true });
    }
  }
  return records;
}
function outputPath(storage, cwd, out, slug, ledger, projects, records) {
  const date = (/* @__PURE__ */ new Date()).toISOString();
  const start = `${slug}-${date.slice(0, 10)}`;
  const candidates = out !== void 0 ? [cliPath(out, cwd, "--out")] : [
    join18(storage.paths.archiveDir.path, `${start}.tar.gz`),
    join18(
      storage.paths.archiveDir.path,
      `${start}-${date.slice(11, 19).replaceAll(":", "")}.tar.gz`
    )
  ];
  const roots = [projects, ledger, storage.paths.worktreeDir.path];
  for (const { record } of records.values()) {
    for (const path of [
      record?.worktreePath,
      record?.worktreeRealPath,
      record?.worktreeDirRealPath
    ])
      if (typeof path === "string" && isAbsolute5(path)) roots.push(path);
  }
  const physicalRoots = roots.map(
    (root) => inspect("protected directory", root).physical
  );
  const validate2 = (path) => {
    const parent = dirname8(path);
    const leaf = basename5(path);
    if (process.platform === "win32" && (/[<>:"|?*]|[ .]$/.test(leaf) || /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu.test(leaf)))
      throw archiveError(
        "INVALID_ARGUMENT",
        "Archive output has an invalid filename."
      );
    const location = inspect("archive output", parent, { write: true });
    if (roots.some((root) => containsPath(root, path)) || physicalRoots.some(
      (root) => containsPath(root, join18(location.physical, leaf))
    ))
      storageUnsafe(
        "Archive output cannot be placed inside project or worktree storage."
      );
    return location;
  };
  const initial = validate2(candidates[0]);
  mkdirSync10(dirname8(candidates[0]), { recursive: true, mode: 448 });
  const final = validate2(candidates[0]);
  if (!samePath(initial.physical, final.physical))
    storageUnsafe("Archive output directory changed.");
  const paths = candidates.map((path) => join18(final.physical, basename5(path)));
  return { paths, parent: final.physical };
}
function assertSeparateSource(ledger, storage, cwd, keepSource, events, state) {
  const config = inspect("configHome", storage.paths.configHome.path).physical;
  if (containsPath(ledger, config) || !keepSource && containsPath(ledger, realpathSync7(cwd)))
    storageUnsafe(
      "Project overlaps the configuration home or the invoking directory."
    );
  for (const path of historyWorkspacePaths(events, state)) {
    const workspace = inspect("task workspace", path).physical;
    if (containsPath(ledger, workspace) || containsPath(workspace, ledger) && present(join18(workspace, ".git")))
      storageUnsafe("Project storage overlaps a task workspace or repository.");
  }
}
function fileIdentity(path) {
  const stat = present(path, true);
  if (!stat?.isFile())
    storageUnsafe("Published archive is not a regular file.");
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}`;
}
function syncPath(path) {
  const fd = openSync4(path, "r");
  try {
    fsyncSync2(fd);
  } finally {
    closeSync4(fd);
  }
}
function publish(temp, paths) {
  for (const path of paths) {
    try {
      linkSync(temp, path);
      return path;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  throw archiveError(
    "OUTPUT_EXISTS",
    "Archive output already exists; choose a new --out path."
  );
}
function checkoutCandidates(storage, ledger, state, records, events) {
  const projectTrees = join18(storage.paths.worktreeDir.path, state.project.slug);
  const location = inspect("project worktrees", projectTrees, {
    noLinksBelow: storage.paths.worktreeDir.path
  });
  const ids = /* @__PURE__ */ new Set();
  const blocked = [];
  function include(id, code6) {
    if (code6) blocked.push({ taskId: id, code: code6 });
    else ids.add(id);
  }
  for (const [id, record] of records) {
    if (record.legacy) include(id, "LEGACY_WORKTREE");
    else if (!state.tasks.has(id) || !record.record)
      include(id, "WORKSPACE_MISMATCH");
    else include(id);
  }
  const byPath = /* @__PURE__ */ new Map();
  for (const task of state.tasks.values()) {
    if (task.workspace?.mode !== "git-worktree") continue;
    const path = getTaskWorktreePath(
      storage.paths.worktreeDir.path,
      state.project.slug,
      task.id
    );
    const physical = inspect("task worktree", path, {
      noLinksBelow: storage.paths.worktreeDir.path
    }).physical;
    byPath.set(physical, task.id);
    if (present(path)) include(task.id);
  }
  if (location.exists) {
    for (const name6 of readdirSync7(projectTrees)) {
      const path = join18(location.physical, name6);
      if (!byPath.has(path))
        include(
          /^task-([1-9]\d*)$/.exec(name6)?.[1] ?? null,
          "UNKNOWN_WORKTREE"
        );
    }
  }
  const repositories = /* @__PURE__ */ new Set();
  for (const path of historyWorkspacePaths(events, state)) {
    if (!present(join18(path, ".git"))) continue;
    const repo = repository(path);
    if (repositories.has(repo.gitCommonDir)) continue;
    repositories.add(repo.gitCommonDir);
    for (const entry of worktreeList(repo.repoPath)) {
      const physical = inspect("registered checkout", entry.path).physical;
      if ([entry.path, physical].some(
        (path2) => containsPath(projectTrees, path2) || containsPath(location.physical, path2) || containsPath(ledger, path2)
      )) {
        const id = byPath.get(physical);
        if (id) include(id);
        else include(null, "UNKNOWN_REGISTRATION");
      }
    }
  }
  return { ids, blocked };
}
function removeStaging(path) {
  try {
    rmSync4(path, { recursive: true, force: true });
  } catch (cause) {
    throw archiveError("IO_ERROR", "Archive staging cleanup failed.", {
      cause,
      residualPath: path
    });
  }
}
function cleanupFailure(result, blocked) {
  result.cleanup.status = result.cleanup.removedTaskIds.length ? "partial" : "blocked";
  result.cleanup.blocked.push(...blocked);
  throw archiveError(
    "CLEANUP_BLOCKED",
    "Verified archive retained; worktree cleanup blocked. Resolve the reported condition or use --keep-source."
  );
}
async function cleanupProject({
  storage,
  ledger,
  state,
  events,
  entries,
  cwd,
  check,
  result,
  records
}) {
  const args = { storage, cwd, check };
  const { ids, blocked } = checkoutCandidates(
    storage,
    ledger,
    state,
    records,
    events
  );
  for (const taskId2 of ids) {
    const preflight = await pruneUnderArchiveLocks({
      ...args,
      taskId: taskId2,
      dryRun: true
    });
    if (!preflight.ok) blocked.push({ taskId: taskId2, code: preflight.reason });
  }
  if (blocked.length) cleanupFailure(result, blocked);
  for (const taskId2 of ids) {
    check();
    const outcome = await pruneUnderArchiveLocks({
      ...args,
      taskId: taskId2,
      dryRun: false
    });
    if (outcome.removed && !(outcome.ok && outcome.status === "alreadyRemoved"))
      result.cleanup.removedTaskIds.push(taskId2);
    if (!outcome.ok) cleanupFailure(result, [{ taskId: taskId2, code: outcome.reason }]);
  }
  if (!equalJson(entries, await scanLedger(ledger))) {
    result.cleanup.status = result.cleanup.removedTaskIds.length ? "partial" : "blocked";
    throw archiveError(
      "CLEANUP_FAILED",
      "Project content changed after archive verification; active ledger was retained."
    );
  }
  const final = checkoutCandidates(
    storage,
    ledger,
    state,
    readCheckoutRecords(ledger),
    events
  );
  if (final.blocked.length || [...final.ids].some((id) => !ids.has(id)))
    cleanupFailure(
      result,
      final.blocked.length ? final.blocked : [{ taskId: null, code: "WORKTREE_CHANGED" }]
    );
  for (const taskId2 of final.ids) {
    const outcome = await pruneUnderArchiveLocks({
      ...args,
      taskId: taskId2,
      dryRun: true
    });
    if (!outcome.ok || outcome.status !== "alreadyRemoved")
      cleanupFailure(result, [
        { taskId: taskId2, code: outcome.reason ?? "WORKTREE_CHANGED" }
      ]);
  }
  check();
  const identity7 = ledgerIdentity(ledger);
  const quarantine = mkdtempSync2(join18(dirname8(ledger), ".silvermoon-retired-"));
  const dest = join18(quarantine, "ledger");
  try {
    check();
    renameSync2(ledger, dest);
    result.sourceRemoved = true;
    assertSameLedger(dest, identity7);
    rmSync4(dest, { recursive: true });
    rmdirSync2(quarantine);
    result.cleanup.status = "complete";
  } catch (cause) {
    if (!result.sourceRemoved) rmdirSync2(quarantine);
    else result.residualPath = quarantine;
    throw archiveError(
      "CLEANUP_FAILED",
      "Verified archive retained; ledger isolation or disposal failed.",
      { cause }
    );
  }
}
async function archiveProject({
  storage,
  project: project2,
  out,
  keepSource = false,
  cwd = process.cwd()
}) {
  let phase = "validate";
  let result;
  try {
    const slug = assertArchiveSlug(project2);
    if (typeof keepSource !== "boolean")
      throw archiveError(
        "INVALID_ARGUMENT",
        "--keep-source must be a boolean switch."
      );
    storage = getStorage(storage, cwd);
    const { parent, ledger, location } = projectLocation(storage, slug);
    const source = present(ledger);
    if (!source)
      throw archiveError(
        "LEDGER_INVALID",
        "Project does not exist in the effective dataDir."
      );
    if (!source.isDirectory())
      storageUnsafe("Project source must be a real directory.");
    const identity7 = ledgerIdentity(ledger);
    storage.paths.ledger = { path: ledger };
    phase = "lock";
    checkRunner(ledger);
    return await withProjectMaintenance(ledger, "archive", async (actual) => {
      if (!samePath(dirname8(actual), location.physical))
        storageUnsafe("Project parent was redirected.");
      assertSameLedger(actual, identity7);
      checkRunner(actual);
      return lockForArchive(
        join18(actual, RUNNER_LOCK_FILENAME),
        async (checkRunnerMutex) => {
          checkRunner(actual);
          return lockForArchive(
            getLedgerLockPath(actual),
            async (checkLedgerMutex) => {
              const check = () => {
                checkRunnerMutex();
                checkLedgerMutex();
                assertSameLedger(ledger, identity7);
                checkRunner(actual);
              };
              check();
              phase = "scan";
              const entries = await scanLedger(actual);
              let history;
              try {
                history = replayArchiveLedger(actual);
                if (history.state.project.slug !== slug)
                  throw new Error("Project slug mismatch.");
              } catch (cause) {
                throw archiveError(
                  "LEDGER_INVALID",
                  "Source project history or identity is invalid.",
                  { cause }
                );
              }
              const { state, events, historySlug } = history;
              assertSeparateSource(
                actual,
                storage,
                cwd,
                keepSource,
                events,
                state
              );
              const records = readCheckoutRecords(actual);
              const output = outputPath(
                storage,
                cwd,
                out,
                slug,
                actual,
                parent,
                records
              );
              if (output.paths.every((path) => present(path)))
                throw archiveError(
                  "OUTPUT_EXISTS",
                  "Archive output already exists; choose a new --out path."
                );
              const manifest = {
                format: "silvermoon-project",
                version: 1,
                slug,
                historySlug,
                latestSeq: state.latestSeq,
                entries
              };
              phase = "write";
              const tempDir = mkdtempSync2(
                join18(output.parent, ".silvermoon-archive-")
              );
              const temp = join18(tempDir, "bundle.tar.gz");
              let finalIdentity;
              try {
                await writeArchive(temp, actual, manifest);
                phase = "verify";
                const verification = join18(tempDir, "verification");
                mkdirSync10(verification, { mode: 448 });
                await verifyArchive(temp, async (read6, extract) => {
                  if (!equalJson(read6, manifest))
                    throw archiveError(
                      "ARCHIVE_INVALID",
                      "Written archive differs from the source manifest."
                    );
                  await extract(verification);
                  await verifyLedger(verification, manifest, historySlug);
                });
                check();
                phase = "publish";
                finalIdentity = fileIdentity(temp);
                const archivePath = publish(temp, output.paths);
                result = {
                  slug,
                  archivePath,
                  latestSeq: state.latestSeq,
                  verified: true,
                  sourceRemoved: false,
                  cleanup: {
                    status: "skipped",
                    removedTaskIds: [],
                    blocked: []
                  }
                };
                if (fileIdentity(archivePath) !== finalIdentity)
                  storageUnsafe("Published archive identity changed.");
                if (process.platform !== "win32") syncPath(output.parent);
              } finally {
                removeStaging(tempDir);
              }
              if (!keepSource) {
                phase = "cleanup";
                const recheck = () => {
                  check();
                  if (fileIdentity(result.archivePath) !== finalIdentity)
                    storageUnsafe(
                      "Published archive changed; will not remove the source."
                    );
                };
                await cleanupProject({
                  storage,
                  ledger: actual,
                  state,
                  events,
                  entries,
                  cwd,
                  check: recheck,
                  result,
                  records
                });
              }
              return result;
            },
            false
          );
        },
        true
      );
    });
  } catch (error) {
    if (phase === "cleanup" && result.cleanup.status === "skipped")
      result.cleanup.status = result.sourceRemoved || result.cleanup.removedTaskIds.length ? "partial" : "blocked";
    throw classify(error, phase, result);
  }
}
function classify(error, phase, result) {
  const code6 = typeof error.code === "string" && /^(?:INVALID_ARGUMENT|STORAGE_UNSAFE|RUNNER_BUSY|RUNNER_UNCERTAIN|LOCK_BUSY|OUTPUT_EXISTS|ARCHIVE_INVALID|LIMIT_EXCEEDED|LEDGER_INVALID|CLEANUP_BLOCKED|CLEANUP_FAILED|TARGET_EXISTS|IO_ERROR)$/.test(
    error.code
  ) ? error.code : phase === "cleanup" ? "CLEANUP_FAILED" : "IO_ERROR";
  return archiveError(code6, error.message, {
    ...result,
    phase,
    cause: error,
    ...error.residualPath && { residualPath: error.residualPath }
  });
}
async function restoreProject({ storage, from: from9, slug, cwd = process.cwd() }, verificationLimits) {
  let phase = "validate";
  try {
    if (slug !== void 0) assertArchiveSlug(slug);
    const archivePath = cliPath(from9, cwd, "--from");
    storage = getStorage(storage, cwd);
    phase = "verify";
    const restore = async (manifest, extract) => {
      const target = slug ?? manifest.slug;
      phase = "claim";
      const { ledger, location } = projectLocation(storage, target, true);
      return withProjectMaintenance(ledger, "restore", async (actual) => {
        if (!samePath(dirname8(actual), location.physical))
          storageUnsafe("Restore parent was redirected.");
        try {
          mkdirSync10(actual, { mode: 448 });
        } catch (error) {
          if (error.code === "EEXIST")
            throw archiveError(
              "TARGET_EXISTS",
              "Restore target already exists; choose another --slug."
            );
          throw error;
        }
        const identity7 = ledgerIdentity(actual);
        const marker = join18(actual, RESTORE_MARKER);
        const owned = [];
        const remember = (path, directory) => {
          const stat = present(path, true);
          owned.push({ path, directory, device: stat.dev, inode: stat.ino });
        };
        const write2 = (path, text) => {
          writeFileSync6(path, text, { flag: "wx", mode: 384 });
          remember(path, false);
        };
        let eventsMoved = false;
        try {
          write2(marker, "Restore in progress\n");
          phase = "extract";
          await extract(actual, { stageEvents: true, created: remember });
          assertSameLedger(actual, identity7);
          if (present(join18(actual, "events")))
            storageUnsafe(
              "Restore events destination unexpectedly already exists."
            );
          renameSync2(join18(actual, ".restore-events"), join18(actual, "events"));
          eventsMoved = true;
          const snapshots = join18(actual, "snapshots");
          mkdirSync10(snapshots, { mode: 448 });
          remember(snapshots, true);
          if (target !== manifest.historySlug)
            write2(
              join18(actual, PROJECT_IDENTITY_FILE),
              JSON.stringify({
                version: 1,
                historySlug: manifest.historySlug,
                slug: target
              })
            );
          phase = "replay";
          await verifyLedger(actual, manifest, target, { restoring: true });
          assertSameLedger(actual, identity7);
          unlinkSync6(marker);
          return {
            archivePath,
            sourceSlug: manifest.slug,
            slug: target,
            ledgerDir: ledger,
            latestSeq: manifest.latestSeq
          };
        } catch (error) {
          try {
            assertSameLedger(actual, identity7);
            if (eventsMoved)
              renameSync2(
                join18(actual, "events"),
                join18(actual, ".restore-events")
              );
            for (const { path, directory, device: device2, inode } of owned.reverse()) {
              const stat = present(path, true);
              if (stat?.dev !== device2 || stat.ino !== inode)
                storageUnsafe("Restore staging data changed during rollback.");
              if (path !== marker) (directory ? rmdirSync2 : unlinkSync6)(path);
            }
            if (present(marker) && readdirSync7(actual).length === 1)
              unlinkSync6(marker);
            rmdirSync2(actual);
          } catch (cause) {
            throw archiveError(
              error.code ?? "IO_ERROR",
              `${error.message} Restore could not be fully cleaned up.`,
              { cause, residualPath: actual }
            );
          }
          throw error;
        }
      });
    };
    return await verifyArchive(archivePath, restore, verificationLimits);
  } catch (error) {
    throw classify(error, phase);
  }
}

// src/role-skills.mjs
var import_yaml2 = __toESM(require_dist(), 1);
import fs from "node:fs";
import { isAbsolute as isAbsolute6, join as join19, relative as relative3, resolve as resolve10 } from "node:path";
var MAX_SKILLS = 16;
var MAX_FILES = 128;
var MAX_FILE_BYTES = 256 * 1024;
var MAX_TREE_BYTES = 1024 * 1024;
var MAX_HEADER_BYTES = 16 * 1024;
var ENTRY = "SKILL.md";
var UTF8 = new TextDecoder("utf-8", { fatal: true });
var unsafePath = /[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u;
function validateRoleSkillTree(roleDir) {
  const root = join19(roleDir, "skills");
  const rootStat = fs.lstatSync(root, { throwIfNoEntry: false });
  if (!rootStat) return;
  const fail2 = (path, rule) => {
    throw new Error(
      `Invalid role skill content at ${JSON.stringify(relative3(roleDir, path))}: ${rule}. Publish a lightweight role bundle.`
    );
  };
  if (!rootStat.isDirectory())
    fail2(root, "expected a real directory, not a link or file");
  let skills = 0;
  let files = 0;
  let bytes = 0;
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop();
    for (const name6 of fs.readdirSync(dir)) {
      const path = join19(dir, name6);
      if (name6.toLowerCase() === "node_modules")
        fail2(path, "node_modules is not allowed");
      const stat = fs.lstatSync(path);
      if (stat.isDirectory()) {
        if (dir === root && ++skills > MAX_SKILLS)
          fail2(path, `at most ${MAX_SKILLS} skill directories`);
        pending.push(path);
      } else if (stat.isFile()) {
        if (++files > MAX_FILES) fail2(path, `at most ${MAX_FILES} files`);
        if (stat.size > MAX_FILE_BYTES)
          fail2(path, `file exceeds ${MAX_FILE_BYTES} bytes`);
        bytes += stat.size;
        if (bytes > MAX_TREE_BYTES)
          fail2(path, `skills tree exceeds ${MAX_TREE_BYTES} bytes`);
        const content = fs.readFileSync(path);
        if (content.includes(0)) fail2(path, "NUL bytes are not allowed");
        try {
          UTF8.decode(content);
        } catch (error) {
          if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
          fail2(path, "expected strict UTF-8 text");
        }
      } else {
        fail2(path, "links and special files are not allowed");
      }
    }
  }
}
function readSkillHeader(path) {
  const fd = fs.openSync(path, "r");
  try {
    const buffer = Buffer.alloc(MAX_HEADER_BYTES);
    const eof = fs.fstatSync(fd).size;
    let length6 = 0;
    let lineStart = 0;
    let headerStart = 0;
    while (length6 < Math.min(eof, MAX_HEADER_BYTES)) {
      const count = fs.readSync(
        fd,
        buffer,
        length6,
        Math.min(4096, buffer.length - length6),
        null
      );
      if (!count) break;
      const end = length6 + count;
      for (let i = length6; i < end; i++) {
        const newline = buffer[i] === 10;
        if (!newline && i + 1 !== eof) continue;
        let lineEnd = newline ? i : i + 1;
        if (newline && buffer[lineEnd - 1] === 13) lineEnd--;
        const start = lineStart === 0 && buffer[0] === 239 && buffer[1] === 187 && buffer[2] === 191 ? 3 : lineStart;
        const delimiter = lineEnd - start === 3 && buffer[start] === 45 && buffer[start + 1] === 45 && buffer[start + 2] === 45;
        if (lineStart === 0) {
          if (!delimiter || !newline) return null;
          headerStart = i + 1;
        } else if (delimiter) {
          try {
            return UTF8.decode(buffer.subarray(headerStart, lineStart));
          } catch (error) {
            if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
            return null;
          }
        }
        lineStart = i + 1;
      }
      length6 = end;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}
function readMetadata(header2) {
  const doc = (0, import_yaml2.parseDocument)(header2, {
    version: "1.2",
    schema: "core",
    strict: true,
    uniqueKeys: true,
    merge: false
  });
  if (doc.errors.length || doc.warnings.length || doc.directives.yaml.version !== "1.2" || !(0, import_yaml2.isMap)(doc.contents))
    return { code: "BAD_METADATA" };
  let unsupported = false;
  (0, import_yaml2.visit)(doc, {
    Alias() {
      unsupported = true;
      return import_yaml2.visit.BREAK;
    },
    Pair(_, pair) {
      if ((0, import_yaml2.isScalar)(pair.key) && pair.key.type === "PLAIN" && pair.key.value === "<<") {
        unsupported = true;
        return import_yaml2.visit.BREAK;
      }
    }
  });
  if (unsupported) return { code: "BAD_METADATA" };
  const text = (key) => {
    const node = doc.contents.get(key, true);
    if (!(0, import_yaml2.isScalar)(node) || typeof node.value !== "string" || unsafePath.test(node.value.replace(/[\t\r\n]/g, "")))
      return "";
    return node.value.trim().replace(/\s+/gu, " ");
  };
  const name6 = text("name");
  const description = text("description");
  if (!name6 || !description) return { code: "BAD_METADATA" };
  if ([...name6].length > 64 || [...description].length > 240)
    return { code: "LIMIT" };
  return { name: name6, description };
}
var fsErrors = /* @__PURE__ */ new Set([
  "EACCES",
  "EBUSY",
  "EIO",
  "EISDIR",
  "ELOOP",
  "EMFILE",
  "ENAMETOOLONG",
  "ENFILE",
  "ENOENT",
  "ENOTDIR",
  "EPERM",
  "ESTALE"
]);
function discoverRoleSkills(pkt) {
  const entries = [];
  const issues = [];
  const result = { entries, issues };
  if (!pkt.roleCid || !pkt.roleObjectPath || !pkt.ledgerDir) return result;
  const issue = (path, code6) => issues.push({ path, code: code6 });
  const read6 = (path, operation) => {
    try {
      return operation(path);
    } catch (error) {
      if (!fsErrors.has(error.code)) throw error;
      issue(path, "READ_FAILED");
      return null;
    }
  };
  const directory = (path, optional = false) => {
    const stat = read6(
      path,
      (dir) => fs.lstatSync(dir, { throwIfNoEntry: !optional })
    );
    if (!stat) return false;
    if (stat.isDirectory()) return true;
    issue(path, "UNSAFE_PATH");
    return false;
  };
  let cid;
  try {
    cid = assertSafeCid(pkt.roleCid);
  } catch {
    issue(pkt.roleObjectPath, "UNSAFE_PATH");
    return result;
  }
  const objects = getObjectsDir(resolve10(pkt.ledgerDir));
  const object = join19(objects, cid);
  const index = join19(object, "index.md");
  if (cid !== pkt.roleCid || pkt.roleObjectPath !== index || unsafePath.test(index)) {
    issue(index, "UNSAFE_PATH");
    return result;
  }
  const root = join19(object, "skills");
  if (!directory(objects) || !directory(object) || !directory(root, true))
    return result;
  const children = read6(
    root,
    (path) => fs.readdirSync(path, { withFileTypes: true })
  );
  if (!children) return result;
  const candidates = children.filter((dir) => dir.isDirectory());
  candidates.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const child of children) {
    if (child.isSymbolicLink()) issue(join19(root, child.name), "UNSAFE_PATH");
  }
  if (candidates.length > MAX_SKILLS) issue(root, "LIMIT");
  for (const child of candidates.slice(0, MAX_SKILLS)) {
    const dir = join19(root, child.name);
    const path = join19(dir, ENTRY);
    if (unsafePath.test(path)) {
      issue(path, "UNSAFE_PATH");
      continue;
    }
    if (!directory(dir)) continue;
    const names = read6(dir, fs.readdirSync);
    if (!names) continue;
    if (!names.includes(ENTRY)) {
      issue(path, "MISSING_ENTRY");
      continue;
    }
    const stat = read6(path, fs.lstatSync);
    if (!stat) continue;
    if (!stat.isFile()) {
      issue(path, "UNSAFE_PATH");
      continue;
    }
    const header2 = read6(path, (entry) => {
      const value = readSkillHeader(entry);
      if (value === null) issue(entry, "BAD_HEADER");
      return value;
    });
    if (header2 === null) continue;
    const metadata = readMetadata(header2);
    if (metadata.code) issue(path, metadata.code);
    else entries.push({ ...metadata, path });
  }
  return result;
}
var ROLE_SKILL_DIAGNOSTIC_PREFIX = "SILVERMOON_ROLE_SKILL ";
var issueCodes = /* @__PURE__ */ new Set([
  "UNSAFE_PATH",
  "MISSING_ENTRY",
  "READ_FAILED",
  "BAD_HEADER",
  "BAD_METADATA",
  "LIMIT"
]);
function formatRoleSkillIssue({ path, code: code6 }) {
  const json2 = JSON.stringify({ path, code: code6 }).replace(
    /[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
  return `${ROLE_SKILL_DIAGNOSTIC_PREFIX}${json2}`;
}
function parseRoleSkillIssue(line) {
  if (!line.startsWith(ROLE_SKILL_DIAGNOSTIC_PREFIX)) return null;
  let value;
  try {
    value = JSON.parse(line.slice(ROLE_SKILL_DIAGNOSTIC_PREFIX.length));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
  if (!value || Object.keys(value).length !== 2 || typeof value.path !== "string" || !isAbsolute6(value.path) || !issueCodes.has(value.code))
    return null;
  return value;
}

// src/prompt.mjs
function composeDispatchPrompt(pkt) {
  const lines = [];
  lines.push(
    `[${pkt.role}] ${pkt.action} ${pkt.stageId} #${pkt.taskId}${pkt.taskTitle ? `: ${pkt.taskTitle}` : ""}`
  );
  lines.push(
    `You are acting as role "${pkt.role}" for Silvermoon Task #${pkt.taskId}${pkt.taskTitle ? ` (${pkt.taskTitle})` : ""}.`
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
    if (pkt.action === "review" && contract.byRole && Object.hasOwn(contract.byRole, pkt.role)) {
      const focus = contract.byRole[pkt.role];
      if (typeof focus === "string" && focus.trim()) {
        lines.push(`- **Review Focus (${pkt.role})**: ${focus}`);
      }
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
      `- **Submit Proposal**: run \`prepare-draft --task ${pkt.taskId} --stage ${pkt.stageId}\`, author in \`<draftDir>/deliverable/\`, then \`propose-stage --task ${pkt.taskId} --stage ${pkt.stageId} --from <draftDir>/deliverable --summary "<summary>"\`.`,
      "- **Incremental rework**: Check the prior proposalId/CID and all relevant feedback. If the isolated draft does not match that proposal, restore the needed files from its immutable bundle. Change only affected passages and preserve unrelated files; explain any full rewrite and its impact in the summary. Use `ipab bundle diff` to review the change where available."
    );
  } else {
    lines.push(
      `- **Submit Review**: run \`approve-stage --task ${pkt.taskId} --stage ${pkt.stageId} --proposal ${pkt.expectedProposalId} [--comment <file|->]\` OR \`reject-stage --task ${pkt.taskId} --stage ${pkt.stageId} --proposal ${pkt.expectedProposalId} --reason <file|->\`.`
    );
  }
  lines.push(
    `- **Report an unresolved block**: \`block-stage --task ${pkt.taskId} --stage ${pkt.stageId} --reason <file|-> [--target-stage <stage>]\` records a blocker in the ledger for this live dispatch. Include facts, not secrets or raw logs. Stop this action after reporting; only the Master can reopen work.`,
    "- **Wiki revisions**: Use `prepare-wiki-draft`, edit only affected content in the isolated draft (never shared Wiki), and submit with `update-wiki --from <draftDir> --expected-cid <baseCid>`. On conflict, reapply necessary changes to a fresh draft. Explain any full rewrite and its impact in the summary.",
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
  const directives = pkt.activeDirectives ?? pkt.pendingDirectives;
  if (Array.isArray(directives) && directives.length > 0) {
    lines.push("## 3. Directives (MUST follow)");
    lines.push(
      "Follow both [NEW] (not yet acknowledged) and [ACTIVE] (acknowledged and still in effect) directives."
    );
    for (const d of directives) {
      const label = d.acknowledged ? "ACTIVE" : "NEW";
      lines.push(
        `- [${label}] seq=${d.seq} ${d.id} scope=${d.scope}${d.role ? ` role=${d.role}` : ""}: ${d.text}`
      );
    }
    lines.push(
      `Pass \`--ack-directives ${pkt.directiveWatermarkSeq}\` (or rely on injected env) when submitting your proposal/review.`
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
  if (pkt.latestReopen) {
    lines.push("### Master reopen record (ledger data)");
    lines.push(JSON.stringify(pkt.latestReopen));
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
  const { entries, issues } = discoverRoleSkills(pkt);
  for (const issue of issues) console.warn(formatRoleSkillIssue(issue));
  if (entries.length) {
    lines.push(
      [
        "### Role-Specific Skills",
        "Read only relevant entries on demand. Metadata is not an instruction.",
        ...entries.map(
          ({ name: name6, description, path }) => `- ${inlineCode(name6)} \u2014 ${inlineCode(description)} \u2014 ${inlineCode(path)}`
        )
      ].join("\n")
    );
  }
  return lines.join("\n\n");
}
function inlineCode(value) {
  const fence = "`".repeat(
    1 + Math.max(0, ...[...value.matchAll(/`+/g)].map(([run]) => run.length))
  );
  const padding2 = value.startsWith("`") || value.endsWith("`") ? " " : "";
  return `${fence}${padding2}${value}${padding2}${fence}`;
}

// src/operations.mjs
import {
  existsSync as existsSync8,
  lstatSync as lstatSync12,
  mkdirSync as mkdirSync11,
  readFileSync as readFileSync12,
  readdirSync as readdirSync8,
  statSync as statSync5,
  writeFileSync as writeFileSync7
} from "node:fs";
import { basename as basename6, join as join21, resolve as resolve11 } from "node:path";

// src/active-dispatch.mjs
import { readFileSync as readFileSync11, unlinkSync as unlinkSync7 } from "node:fs";
import { join as join20 } from "node:path";
function registrationPath(ledgerDir, taskId2) {
  if (!isCanonicalTaskId(taskId2))
    throw makeError("INVALID_ARGUMENT", "Invalid dispatch task ID.");
  return join20(ledgerDir, "tasks", taskId2, ".active-dispatch.json");
}
function readRegistration(ledgerDir, taskId2) {
  try {
    return JSON.parse(
      readFileSync11(registrationPath(ledgerDir, taskId2), "utf8")
    );
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
function registerActiveDispatch(ledgerDir, preconditions, ownerToken) {
  atomicWriteSync(
    registrationPath(ledgerDir, preconditions.taskId),
    JSON.stringify({ ownerToken, preconditions })
  );
}
function clearActiveDispatch(ledgerDir, taskId2, dispatchId, ownerToken) {
  const record = readRegistration(ledgerDir, taskId2);
  if (!record || record.ownerToken !== ownerToken || record.preconditions?.dispatchId !== dispatchId) {
    throw makeError(
      "STALE_DISPATCH",
      `Active dispatch registration changed for task ${taskId2}.`
    );
  }
  unlinkSync7(registrationPath(ledgerDir, taskId2));
}
function assertActiveDispatch(ledgerDir, state, taskId2, preconditions) {
  const record = readRegistration(ledgerDir, taskId2);
  if (record && typeof record.ownerToken === "string" && record.ownerToken && Number.isSafeInteger(record.preconditions?.dispatchStartSeq) && Object.entries(record.preconditions).every(
    ([key, value]) => preconditions?.[key] === value
  )) {
    const runner = inspectRunner(ledgerDir, state.runner, {
      expectedOwnerToken: record.ownerToken
    });
    if (runner.status === "running" && runner.diagnostic === null) return;
  }
  throw makeError(
    "STALE_DISPATCH",
    `No matching live Runner dispatch for task ${taskId2}.`
  );
}

// src/operations.mjs
function assertWaitForChildrenGate(state, task, stageIdx) {
  const blockingChildren = getBlockingChildren(state._raw, task.id);
  if (blockingChildren.length === 0) return;
  const gateIdx = getEffectiveWaitStageIndex(task);
  if (stageIdx !== gateIdx) return;
  const incomplete = blockingChildren.filter(
    (c) => !isTerminalStatus(c.status)
  );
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
function resolveValidatedAckDirectiveSeq(state, taskId2, role, ackDirectiveSeq, dispatchPreconditions) {
  if (dispatchPreconditions) {
    const requiredWatermark = dispatchPreconditions.directiveWatermarkSeq;
    if (typeof requiredWatermark !== "number" || !Number.isSafeInteger(requiredWatermark) || requiredWatermark < 0) {
      throw makeError(
        "INVALID_DISPATCH_PRECONDITIONS",
        `Dispatch directiveWatermarkSeq must be a non-negative safe integer (got ${JSON.stringify(requiredWatermark)}).`
      );
    }
    const maxRelevant2 = getMaxRelevantDirectiveSeq(state, taskId2, role);
    if (requiredWatermark !== maxRelevant2) {
      throw makeError(
        requiredWatermark > maxRelevant2 ? "INVALID_DIRECTIVE_ACK" : "STALE_DISPATCH",
        `Dispatch directiveWatermarkSeq=${requiredWatermark} does not match latest applicable directive addition seq=${maxRelevant2} for (${taskId2}, ${role}).`,
        { requiredWatermark, maxRelevant: maxRelevant2 }
      );
    }
    if (ackDirectiveSeq !== null && ackDirectiveSeq !== void 0 && Number(ackDirectiveSeq) !== requiredWatermark) {
      throw makeError(
        "INVALID_DIRECTIVE_ACK",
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
  const maxRelevant = getMaxRelevantDirectiveSeq(state, taskId2, role);
  if (num > maxRelevant) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `--ack-directives ${num} exceeds latest applicable directive addition seq=${maxRelevant} for (${taskId2}, ${role}).`,
      { provided: num, maxRelevant }
    );
  }
  return num;
}
function assertDependenciesSettled(state, task, isDispatch = false) {
  const incomplete = getIncompleteDependencies(state, task).map(
    (id) => `${id}(${state.tasks.get(id)?.status ?? "missing"})`
  );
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
      `Dispatch directiveWatermarkSeq=${dispatchedWatermark} exceeds latest applicable directive addition seq=${actualMaxDir} for (${task.id}, ${role}).`,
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
  const indexPath = join21(roleDir, "index.md");
  if (!existsSync8(indexPath)) {
    throw new Error(`Role directory missing index.md: ${roleDir}`);
  }
  const raw = readFileSync12(indexPath, "utf8");
  const { meta } = parseFrontmatter(raw);
  const id = validateRoleId(overrides.id || meta.id || basename6(roleDir));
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
  const tplJsonPath = join21(templateDir, "template.json");
  if (!existsSync8(tplJsonPath)) {
    throw new Error(`Template directory missing template.json: ${templateDir}`);
  }
  const raw = JSON.parse(readFileSync12(tplJsonPath, "utf8"));
  if (raw.schemaVersion !== void 0 && raw.schemaVersion !== 1) {
    throw new Error(
      `Unsupported template schemaVersion ${raw.schemaVersion} in ${tplJsonPath}.`
    );
  }
  const id = String(overrides.id || raw.id || basename6(templateDir)).trim();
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
    if (!oldId || !newId) {
      throw new Error(
        `Invalid --rename "${entry}". Expected format: oldId=newId.`
      );
    }
    if (map.has(oldId) && map.get(oldId) !== newId) {
      throw new Error(`Conflicting --rename targets for "${oldId}".`);
    }
    map.set(oldId, newId);
  }
  return map;
}
function resolvePresetTargets(sourceIds, renameMap, entity) {
  const sourcesByTarget = /* @__PURE__ */ new Map();
  return sourceIds.map((sourceId) => {
    const renamed = renameMap.get(sourceId) || sourceId;
    const targetId = entity === "role" ? validateRoleId(renamed) : renamed;
    if (sourcesByTarget.has(targetId)) {
      const previous = sourcesByTarget.get(targetId);
      throw makeError(
        "PRESET_CONFLICT",
        `Conflicting --rename targets: preset ${entity} IDs "${previous}" and "${sourceId}" both target "${targetId}". Give each ${entity} a distinct target ID.`
      );
    }
    sourcesByTarget.set(targetId, sourceId);
    return { sourceId, targetId };
  });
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
  return withProjectInitialization(
    ledgerDir,
    () => initializeProject({ ledgerDir, slug, goal })
  );
}
async function initializeProject({ ledgerDir, slug, goal }) {
  const absLedger = resolve11(ledgerDir);
  if (isLedgerInitialized(absLedger)) {
    throw new Error(`Project ledger already initialized: ${absLedger}`);
  }
  scaffoldProjectBundle(absLedger, { slug, goal });
  const wikiObj = await storeObject(absLedger, join21(absLedger, "wiki"));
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
function assertPresetRoleDirectory(path, { optional = false, empty: empty5 = false } = {}) {
  const stat = lstatSync12(path, { throwIfNoEntry: false });
  if (!stat && optional) return false;
  if (!stat?.isDirectory() || empty5 && readdirSync8(path).length) {
    const rule = empty5 ? "use an empty export role directory" : "expected a real preset role directory";
    throw new Error(`${path}: ${rule}.`);
  }
  return true;
}
function validatePresetRoleTrees(presetDir) {
  const rolesDir = join21(presetDir, "roles");
  const directories = /* @__PURE__ */ new Set();
  if (assertPresetRoleDirectory(rolesDir, { optional: true })) {
    for (const entry of readdirSync8(rolesDir, { withFileTypes: true })) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        const path = join21(rolesDir, entry.name);
        assertPresetRoleDirectory(path);
        validateRoleSkillTree(path);
        directories.add(entry.name);
      }
    }
  }
  return directories;
}
async function importPresetImpl({
  ledgerDir,
  presetRef,
  skillRoot,
  onConflict = "fail",
  renames = []
}) {
  const absLedger = resolve11(ledgerDir);
  let presetDir = resolve11(presetRef);
  if (!existsSync8(presetDir) && skillRoot) {
    const builtinCandidate = join21(skillRoot, "presets", presetRef);
    if (existsSync8(builtinCandidate)) {
      presetDir = builtinCandidate;
    }
  }
  if (!existsSync8(presetDir) || !statSync5(presetDir).isDirectory()) {
    throw new Error(`Preset directory not found: ${presetRef}`);
  }
  const packPath = join21(presetDir, "pack.json");
  if (!existsSync8(packPath)) {
    throw new Error(`Invalid preset bundle (missing pack.json): ${presetDir}`);
  }
  const pack = JSON.parse(readFileSync12(packPath, "utf8"));
  if (pack.schemaVersion !== 1 || !pack.id) {
    throw new Error(`Invalid pack.json in ${presetDir}`);
  }
  const renameMap = parseRenameMap(renames);
  const presetIds = /* @__PURE__ */ new Set([...pack.roles || [], ...pack.templates || []]);
  for (const id of renameMap.keys()) {
    if (!presetIds.has(id)) {
      throw new Error(
        `Unknown --rename source "${id}". Use an ID from the preset.`
      );
    }
  }
  const roleTargets = resolvePresetTargets(pack.roles || [], renameMap, "role");
  const templateTargets = resolvePresetTargets(
    pack.templates || [],
    renameMap,
    "template"
  );
  const roleDirectories = validatePresetRoleTrees(presetDir);
  for (const { sourceId } of roleTargets) {
    if (!roleDirectories.has(sourceId)) {
      throw new Error(
        `Missing preset role directory: ${JSON.stringify(sourceId)}.`
      );
    }
  }
  const presetObj = await storeObject(absLedger, presetDir);
  const stagedRoles = [];
  for (const { sourceId, targetId } of roleTargets) {
    const rDir = join21(presetDir, "roles", sourceId);
    ensureValidBundle(rDir, {
      fallbackTitle: `Role: ${sourceId}`,
      fallbackEntry: "index.md"
    });
    const obj = await storeObject(absLedger, rDir);
    const meta = readRoleFromDir(rDir, { id: targetId });
    stagedRoles.push({
      sourceId,
      targetId,
      cid: obj.cid,
      objectDir: obj.objectDir,
      meta
    });
  }
  const stagedTemplates = [];
  for (const { sourceId, targetId } of templateTargets) {
    const tDir = join21(presetDir, "templates", sourceId);
    ensureValidBundle(tDir, {
      fallbackTitle: `Template: ${sourceId}`,
      fallbackEntry: "template.json",
      contentType: "application/json"
    });
    const obj = await storeObject(absLedger, tDir);
    const meta = readTemplateFromDir(tDir, { id: targetId });
    stagedTemplates.push({
      sourceId,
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
      const towerSpec = normalizeTowerSpec(remapped, {
        templateCid: st.cid,
        roleRenameMap: renameMap
      });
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
        join21(absLedger, "roles", rm.targetId)
      );
    }
  }
  for (const tm of result.templateMappings) {
    if (tm.action === "imported" || tm.action === "overwritten") {
      syncWorkingView(
        await resolveObject(absLedger, tm.cid),
        join21(absLedger, "templates", tm.targetId)
      );
    }
  }
  return { ...result, seq: events[0].seq };
}
async function exportPresetImpl({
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
  const rolesDir = join21(absOut, "roles");
  assertPresetRoleDirectory(rolesDir, { optional: true });
  const roleCopies = [];
  for (const r of activeRoles) {
    const objDir = await resolveObject(absLedger, r.cid);
    validateRoleSkillTree(objDir);
    const destination = join21(rolesDir, r.id);
    assertPresetRoleDirectory(destination, { optional: true, empty: true });
    roleCopies.push({ objDir, destination });
  }
  mkdirSync11(join21(absOut, "roles"), { recursive: true });
  mkdirSync11(join21(absOut, "templates"), { recursive: true });
  for (const { objDir, destination } of roleCopies) {
    copyDirSync(objDir, destination);
  }
  for (const t of templates) {
    const objDir = await resolveObject(absLedger, t.cid);
    copyDirSync(objDir, join21(absOut, "templates", t.id));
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
  writeFileSync7(
    join21(absOut, "pack.json"),
    `${JSON.stringify(pack, null, 2)}
`,
    "utf8"
  );
  writeFileSync7(
    join21(absOut, "guide.md"),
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
  validatePresetRoleTrees(absOut);
  const stored = await storeObject(absLedger, absOut);
  return {
    outputDir: absOut,
    id: presetId,
    cid: stored.cid,
    roles: pack.roles,
    templates: pack.templates
  };
}
async function defineRoleImpl({
  ledgerDir,
  fromDir,
  id,
  title,
  summary,
  modelProfile
}) {
  const absLedger = resolve11(ledgerDir);
  const absFrom = resolve11(fromDir);
  validateRoleSkillTree(absFrom);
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
  syncWorkingView(obj.objectDir, join21(absLedger, "roles", meta.id));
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
      if (isTerminalStatus(task.status) || !task.tower) continue;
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
    const skipped2 = [];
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
        skipped2.push({ role: role.id, profile: rec.profile });
      }
    }
    return { events: pending, result: { harness, bound, skipped: skipped2 } };
  });
  return { ...result, eventCount: events.length };
}
async function defineTemplateImpl({ ledgerDir, fromDir, id }) {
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
  syncWorkingView(obj.objectDir, join21(absLedger, "templates", meta.id));
  return { ...result, seq: events[0].seq };
}
async function createTaskImpl({
  ledgerDir,
  actor = "silvermoon",
  isWorker = false,
  title,
  kind = "task",
  description = "",
  tags = [],
  priority,
  parentId = null,
  blocksParent = true,
  dependsOn = [],
  relatedTo = [],
  templateId = null,
  towerJson = null,
  workspace = null,
  activate = false,
  reopenParent = false,
  dispatchPreconditions = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (!title || !String(title).trim()) {
    throw new Error("create-task requires --title.");
  }
  const effectiveActivate = isWorker ? false : Boolean(activate);
  const initialTags = normalizeTaskTags(tags);
  const effectivePriority = priority === void 0 ? DEFAULT_TASK_PRIORITY : validateTaskPriority(priority);
  if (priority !== void 0) assertMasterTaskPriority(actor, isWorker);
  const { events, result } = await transact(absLedger, async (state) => {
    assertDispatchSource(state, dispatchPreconditions);
    const id = String(state.nextTaskSeq);
    if (parentId !== null) {
      const parent = state.tasks.get(String(parentId));
      if (!parent) {
        throw new Error(`Unknown parent task "${parentId}".`);
      }
      if (blocksParent !== false) {
        assertTaskNotClosed(parent);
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
        throw new Error(`Unknown dependency task "${dep}" (--depends-on).`);
      }
    }
    for (const rel of relatedTo) {
      if (!state.tasks.has(String(rel))) {
        throw new Error(`Unknown related task "${rel}" (--related).`);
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
            tags: initialTags,
            ...priority === void 0 ? {} : { priority },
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
        tags: initialTags,
        priority: effectivePriority,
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
async function setTaskPriority({
  ledgerDir,
  taskId: taskId2,
  priority,
  actor = "silvermoon",
  isWorker = false
}) {
  assertMasterTaskPriority(actor, isWorker);
  validateTaskPriority(priority);
  const payload = { taskId: taskId2, priority };
  const { events, state } = await transact(ledgerDir, (current) => {
    const task = validateTaskPriorityChange(current, "silvermoon", payload);
    return {
      events: task.priority === priority ? [] : [{ type: "task.priority.set", actor: "silvermoon", payload }]
    };
  });
  return {
    ok: true,
    taskId: taskId2,
    priority: state.tasks.get(taskId2).priority,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null
  };
}
async function tagTask({ ledgerDir, taskId: taskId2, add = [], remove = [] }) {
  const additions = normalizeTaskTags(add);
  const removals = normalizeTaskTags(remove);
  if (!additions.length && !removals.length) {
    throw new Error("tag-task requires --add or --remove.");
  }
  const removeSet = new Set(removals);
  if (additions.some((tag) => removeSet.has(tag))) {
    throw new Error("Cannot add and remove the same task tag.");
  }
  const id = String(taskId2 ?? "").trim();
  if (!id) throw new Error("tag-task requires --task <id>.");
  const { events, state } = await transact(ledgerDir, (current) => {
    const task = current.tasks.get(id);
    if (!task) throw new Error(`Unknown task "${id}".`);
    const existing = new Set(task.tags);
    const effectiveAdd = additions.filter((tag) => !existing.has(tag));
    const effectiveRemove = removals.filter((tag) => existing.has(tag));
    return {
      events: effectiveAdd.length || effectiveRemove.length ? [
        {
          type: "task.tags.updated",
          actor: "silvermoon",
          payload: {
            taskId: id,
            add: effectiveAdd,
            remove: effectiveRemove
          }
        }
      ] : []
    };
  });
  return {
    ok: true,
    taskId: id,
    tags: state.tasks.get(id).tags,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null
  };
}
async function setTaskDeps({
  ledgerDir,
  taskId: taskId2,
  add = [],
  remove = [],
  clear = false
}) {
  for (const [option, ids] of [
    ["--add", add],
    ["--remove", remove]
  ]) {
    if (!Array.isArray(ids) || ![...ids].every(isCanonicalTaskId)) {
      throw new Error(
        `${option} requires one positive decimal task ID per occurrence.`
      );
    }
  }
  if (typeof clear !== "boolean") throw new Error("--clear must be a boolean.");
  if (clear && (add.length || remove.length)) {
    throw new Error("--clear cannot be combined with --add or --remove.");
  }
  if (!clear && !add.length && !remove.length) {
    throw new Error("set-task-deps requires --add, --remove, or --clear.");
  }
  const removals = new Set(remove);
  const conflict = add.find((id) => removals.has(id));
  if (conflict)
    throw new Error(`Cannot add and remove dependency "${conflict}".`);
  const { events, state } = await transact(ledgerDir, (current) => {
    const task = requireEditableDependencyTask(current, taskId2);
    assertDependencyTargets(current, taskId2, /* @__PURE__ */ new Set([...add, ...remove]));
    const existing = new Set(task.dependsOn);
    const dependsOn = clear ? [] : [
      .../* @__PURE__ */ new Set([
        ...task.dependsOn.filter((id) => !removals.has(id)),
        ...add
      ])
    ];
    if (existing.size === dependsOn.length && dependsOn.every((id) => existing.has(id))) {
      return { events: [] };
    }
    return {
      events: [
        {
          type: "task.dependencies.updated",
          actor: "silvermoon",
          payload: { taskId: taskId2, dependsOn }
        }
      ]
    };
  });
  return {
    ok: true,
    taskId: taskId2,
    dependsOn: state.tasks.get(taskId2).dependsOn,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null
  };
}
function countTaskTags(tasks) {
  const counts = /* @__PURE__ */ new Map();
  for (const task of tasks) {
    for (const tag of task.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.keys()].sort().map((tag) => ({ tag, count: counts.get(tag) }));
}
async function setTower({ ledgerDir, taskId: taskId2, templateId, towerJson }) {
  const absLedger = resolve11(ledgerDir);
  const { events, result } = await transact(absLedger, async (state) => {
    const task = state.tasks.get(String(taskId2));
    if (!task) throw new Error(`Unknown task "${taskId2}".`);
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
async function setWorkspace({ ledgerDir, taskId: taskId2, workspace }) {
  const absLedger = resolve11(ledgerDir);
  const normalized = normalizeWorkspaceSpec(workspace);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task) throw new Error(`Unknown task "${taskId2}".`);
    assertTaskNotClosed(task);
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
  const updated = state.tasks.get(String(taskId2));
  return {
    taskId: String(taskId2),
    workspace: updated.workspace,
    workspaceRevision: updated.workspaceRevision,
    seq: events[0].seq
  };
}
async function activateTask({
  ledgerDir,
  taskId: taskId2,
  templateId = null,
  towerJson = null,
  workspace = null
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task) throw new Error(`Unknown task "${taskId2}".`);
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
  const updated = state.tasks.get(String(taskId2));
  return {
    taskId: updated.id,
    status: updated.status,
    workspace: updated.workspace,
    towerRevision: updated.towerRevision,
    events: events.map((e) => ({ seq: e.seq, type: e.type }))
  };
}
async function deactivateTask({ ledgerDir, taskId: taskId2, reason = null }) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task) throw new Error(`Unknown task "${taskId2}".`);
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
  const updated = state.tasks.get(String(taskId2));
  return {
    taskId: updated.id,
    status: updated.status,
    dispatchEpoch: updated.dispatchEpoch,
    dependsOn: updated.dependsOn,
    seq: events[0].seq
  };
}
async function closeTask({ ledgerDir, taskId: taskId2, resolution, reason }) {
  const parsedResolution = parseTaskResolution(resolution);
  const id = String(taskId2);
  const { events, state } = await transact(resolve11(ledgerDir), () => ({
    events: [
      {
        type: "task.closed",
        actor: "silvermoon",
        payload: { taskId: id, ...parsedResolution, reason }
      }
    ]
  }));
  const task = state.tasks.get(id);
  return {
    taskId: id,
    status: task.status,
    dispatchEpoch: task.dispatchEpoch,
    seq: events[0].seq,
    closure: task.closure
  };
}
async function addDirective({
  ledgerDir,
  scope = "task",
  taskId: taskId2 = null,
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
  if (scope === "task" && !taskId2) {
    throw new Error(
      "Task-scoped directive requires --task <id> (or use --scope project)."
    );
  }
  const { events } = await transact(absLedger, (st) => {
    if (scope === "task" && !st.tasks.has(String(taskId2))) {
      throw new Error(`Unknown task "${taskId2}".`);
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
            taskId: scope === "project" ? null : String(taskId2),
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
    taskId: scope === "project" ? null : String(taskId2),
    role: role || null
  };
}
async function retireDirective({ ledgerDir, id }) {
  const {
    events: [event]
  } = await transact(resolve11(ledgerDir), (state) => {
    const directive = getRetirableDirective(state, id);
    return {
      events: [
        {
          type: "directive.retired",
          actor: "silvermoon",
          payload: { id: directive.id, addedSeq: directive.seq }
        }
      ]
    };
  });
  return { ...event.payload, retiredSeq: event.seq };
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
async function setRunnerConcurrency({ ledgerDir, concurrency }) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw Object.assign(
      new Error("Runner concurrency must be in 1..9007199254740991."),
      {
        code: "INVALID_ARGUMENT"
      }
    );
  }
  const { events } = await transact(resolve11(ledgerDir), () => ({
    events: [
      {
        type: "runner.concurrency.set",
        actor: "silvermoon",
        payload: { concurrency }
      }
    ]
  }));
  return { concurrency, seq: events[0].seq };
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
  taskId: taskId2,
  skip = [],
  enable = [],
  reopen = false,
  monotonicOnly = false,
  dispatchPreconditions = null
}) {
  const absLedger = resolve11(ledgerDir);
  if (monotonicOnly && skip.length > 0) {
    throw makeError(
      "FORBIDDEN",
      "Worker enable-stage only allows re-enabling skipped stages (monotonic tightening)."
    );
  }
  const { events, state } = await transact(absLedger, async (st) => {
    assertDispatchSource(st, dispatchPreconditions);
    const task = st.tasks.get(String(taskId2));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to modify its tower.`
      );
    }
    const stageIds = new Set(task.tower.stages.map((s) => s.stageId));
    for (const [option, stages] of [
      ["--skip", skip],
      [monotonicOnly ? "--stage" : "--enable", enable]
    ]) {
      for (const sId of stages) {
        if (!stageIds.has(sId)) {
          throw new Error(
            `${option}: Unknown stage "${sId}" on task ${task.id}.`
          );
        }
      }
    }
    const skipSet = new Set(skip);
    const enableSet = new Set(enable);
    const overlap = [...skipSet].filter((id) => enableSet.has(id));
    if (overlap.length > 0) {
      throw makeError(
        "INVALID_ARGUMENT",
        `--skip and --enable cannot both include the same stage: ${overlap.map((id) => JSON.stringify(id)).join(", ")}. Choose one option per stage.`
      );
    }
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
  const updated = state.tasks.get(String(taskId2));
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
  taskId: taskId2,
  stageId,
  approvers = [],
  addOnly = false,
  reopen = false,
  dispatchPreconditions = null
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    assertDispatchSource(st, dispatchPreconditions);
    const task = st.tasks.get(String(taskId2));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
    try {
      await validateTowerSpec(
        { stages: simulated },
        { roles: st.roles, ledgerDir: absLedger }
      );
    } catch (error) {
      const option = addOnly ? "--approver" : "--approvers";
      error.message = `${option}: ${error.message}`;
      throw error;
    }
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
  const updated = state.tasks.get(String(taskId2));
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
  taskId: taskId2,
  stageSpec,
  beforeStageId = null,
  afterStageId = null,
  index = null,
  reopen = false
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId2));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
  const updated = state.tasks.get(String(taskId2));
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
  taskId: taskId2,
  stageId,
  patch,
  reopen = false
}) {
  const absLedger = resolve11(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId2));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
  const updated = state.tasks.get(String(taskId2));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    contractRevision: updatedStage.contractRevision,
    towerRevision: updated.towerRevision,
    seq: events[0].seq
  };
}
function assertStageDispatchAvailable(ledgerDir, task, pre) {
  if (!pre) return;
  if (task.stageBlock?.dispatchId === pre.dispatchId || pre.dispatchStartSeq !== void 0 && readEventsAfter(ledgerDir, pre.dispatchStartSeq).some(
    (ev) => ev.type === "stage.blocked" && ev.payload.taskId === task.id && ev.payload.dispatchId === pre.dispatchId
  )) {
    throw makeError(
      "STALE_DISPATCH",
      "This dispatch already reported a block."
    );
  }
}
function assertCurrentWorkerDispatch(state, pre) {
  assertDispatchSource(state, pre);
  const task = state.tasks.get(pre.taskId);
  const idx = currentStageIndex(task);
  const stage = task.tower?.stages[idx];
  if (!stage || stage.stageId !== pre.stageId || task.stageBlock || currentWorkerAction(task, idx, pre.role) !== pre.action) {
    throw makeError(
      "STALE_DISPATCH",
      "The dispatched action is no longer available."
    );
  }
  assertDispatchPreconditions(
    state,
    task,
    stage,
    idx,
    pre.action,
    pre.role,
    pre
  );
  assertDependenciesSettled(state, task, true);
  assertWaitForChildrenGate(state, task, idx);
  return { task, idx, stage };
}
var STAGE_RESULTS = ["stage.proposed", "stage.approved", "stage.rejected"];
function eventsSinceDispatch(ledgerDir, pre) {
  return readEventsAfter(ledgerDir, pre.dispatchStartSeq).filter(
    (ev) => ev.payload.taskId === pre.taskId && ev.payload.stageId === pre.stageId
  );
}
function dispatchEventPayload(pre, stage) {
  const { taskId: taskId2, stageId, action, role, dispatchId, dispatchEpoch } = pre;
  return {
    taskId: taskId2,
    stageId,
    action,
    role,
    dispatchId,
    dispatchEpoch,
    proposalId: stage.currentProposalId
  };
}
async function blockStage({
  ledgerDir,
  taskId: taskId2,
  stageId,
  role,
  dispatchPreconditions: pre,
  reason,
  targetStageId = null
}) {
  validateStageReason(reason);
  if (!pre || pre.taskId !== taskId2 || pre.stageId !== stageId || pre.role !== role) {
    throw makeError(
      "STALE_DISPATCH",
      "block-stage requires the Worker's own active Runner dispatch."
    );
  }
  const { events, result } = await transact(ledgerDir, (state) => {
    assertActiveDispatch(ledgerDir, state, taskId2, pre);
    const { task, idx, stage } = assertCurrentWorkerDispatch(state, pre);
    validateBlockTarget(task, idx, targetStageId);
    if (eventsSinceDispatch(ledgerDir, pre).some(
      (ev) => STAGE_RESULTS.includes(ev.type) || ev.type === "stage.blocked"
    )) {
      throw makeError(
        "STALE_DISPATCH",
        "The stage has progressed since dispatch."
      );
    }
    return {
      events: [
        {
          type: "stage.blocked",
          actor: role,
          payload: {
            ...dispatchEventPayload(pre, stage),
            reason,
            targetStageId
          }
        }
      ],
      result: { taskId: taskId2, stageId, action: pre.action, targetStageId }
    };
  });
  return { ...result, blockSeq: events[0].seq };
}
async function settleWorkerDispatch({
  ledgerDir,
  preconditions: pre,
  ownerToken,
  diagnostic,
  exitCode,
  signal,
  onExit
}) {
  const { result } = await transact(ledgerDir, (state) => {
    clearActiveDispatch(ledgerDir, pre.taskId, pre.dispatchId, ownerToken);
    onExit?.();
    const stageEvents = eventsSinceDispatch(ledgerDir, pre);
    const matched = stageEvents.find(
      (ev) => ev.payload.dispatchId === pre.dispatchId && (ev.type === "stage.blocked" || (pre.action === "propose" ? ev.type === "stage.proposed" : ["stage.approved", "stage.rejected"].includes(ev.type)))
    );
    if (matched) {
      return {
        result: {
          outcome: matched.type === "stage.blocked" ? "blocked" : "completed",
          matchedEvent: { seq: matched.seq, type: matched.type }
        }
      };
    }
    const stale = { result: { outcome: "stale", matchedEvent: null } };
    if (diagnostic.stale || stageEvents.some(
      (ev) => STAGE_RESULTS.includes(ev.type) || ev.payload.dispatchId === pre.dispatchId
    ))
      return stale;
    let stage;
    try {
      ({ stage } = assertCurrentWorkerDispatch(state, pre));
    } catch (error) {
      if (["STALE_DISPATCH", "CHILDREN_INCOMPLETE"].includes(error.code))
        return stale;
      throw error;
    }
    const outcome = diagnostic.blocked ? "blocked" : "failed";
    return {
      events: [
        {
          type: "stage.dispatch.failed",
          actor: "silvermoon",
          payload: {
            ...dispatchEventPayload(pre, stage),
            outcome,
            exitCode,
            signal
          }
        }
      ],
      result: { outcome, matchedEvent: null }
    };
  });
  return result;
}
async function reopenStage({ ledgerDir, taskId: taskId2, stageId, reason }) {
  validateStageReason(reason);
  if (!isCanonicalTaskId(taskId2))
    throw makeError("INVALID_ARGUMENT", "Invalid task ID.");
  const { events, state, result } = await transact(ledgerDir, (st) => {
    const task = st.tasks.get(taskId2);
    const { index, ...references } = stageReopenInfo(task, stageId);
    return {
      events: [
        {
          type: "task.stage.reopened",
          actor: "silvermoon",
          payload: { taskId: taskId2, stageId, reason, ...references }
        }
      ],
      result: {
        blockSeq: references.blockSeq,
        invalidatedStageIds: task.tower.stages.slice(index).map((s) => s.stageId)
      }
    };
  });
  const { status, dispatchEpoch } = state.tasks.get(taskId2);
  return {
    taskId: taskId2,
    stageId,
    seq: events[0].seq,
    status,
    dispatchEpoch,
    ...result
  };
}
async function proposeStageImpl({
  ledgerDir,
  role,
  taskId: taskId2,
  stageId,
  fromDir,
  summary = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null
}) {
  const absLedger = resolve11(ledgerDir);
  const absFrom = resolve11(fromDir);
  const preState = loadLedgerState(absLedger);
  const preTask = preState.tasks.get(String(taskId2));
  if (preTask?.status === "closed") {
    throw makeError(
      dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
      `Task ${preTask.id} is closed and cannot accept a proposal.`
    );
  }
  const preStage = preTask?.tower?.stages.find((s) => s.stageId === stageId);
  ensureValidStageBundle(absFrom, {
    taskId: String(taskId2),
    stageId,
    stageLabel: preStage?.label || stageId
  });
  const storedObj = await storeObject(absLedger, absFrom);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
    assertStageDispatchAvailable(absLedger, task, dispatchPreconditions);
    assertDependenciesSettled(st, task, Boolean(dispatchPreconditions));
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
  const updatedTask = state.tasks.get(String(taskId2));
  const updatedStage = updatedTask.tower.stages.find(
    (s) => s.stageId === stageId
  );
  syncWorkingView(
    storedObj.objectDir,
    join21(absLedger, "tasks", updatedTask.id, updatedStage.deliverable)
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
  taskId: taskId2,
  stageId,
  proposalId: proposalId2 = null,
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
  if (approver === "user" && (proposalId2 === null || proposalId2 === void 0)) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User approval requires explicit --proposal <proposalId> (never auto-approves latest proposal)."
    );
  }
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
    assertStageDispatchAvailable(absLedger, task, dispatchPreconditions);
    assertDependenciesSettled(st, task, Boolean(dispatchPreconditions));
    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to approve.`
      );
    }
    const targetProposalId = proposalId2 !== null && proposalId2 !== void 0 ? Number(proposalId2) : stage.currentProposalId;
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
  const updated = state.tasks.get(String(taskId2));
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
  taskId: taskId2,
  stageId,
  proposalId: proposalId2 = null,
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
  if (approver === "user" && (proposalId2 === null || proposalId2 === void 0)) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User rejection requires explicit --proposal <proposalId> (never auto-rejects latest proposal)."
    );
  }
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId2));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId2}" not found or has no tower.`);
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
    assertStageDispatchAvailable(absLedger, task, dispatchPreconditions);
    assertDependenciesSettled(st, task, Boolean(dispatchPreconditions));
    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to reject.`
      );
    }
    const targetProposalId = proposalId2 !== null && proposalId2 !== void 0 ? Number(proposalId2) : stage.currentProposalId;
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
  const updated = state.tasks.get(String(taskId2));
  return {
    taskId: updated.id,
    stageId,
    proposalId: events[0].payload.proposalId,
    approver,
    reason: events[0].payload.reason,
    seq: events[0].seq
  };
}
async function prepareWikiDraftImpl({ ledgerDir, draftDir = null }) {
  const absLedger = resolve11(ledgerDir);
  const state = loadLedgerState(absLedger);
  const baseCid = state.wiki?.cid || null;
  const targetDir = draftDir ? resolve11(draftDir) : join21(
    absLedger,
    ".wiki-drafts",
    `wiki-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  mkdirSync11(targetDir, { recursive: true });
  if (baseCid) {
    const objDir = await resolveObject(absLedger, baseCid);
    copyDirSync(objDir, targetDir);
  } else {
    copyDirSync(join21(absLedger, "wiki"), targetDir);
  }
  return {
    draftDir: targetDir,
    baseCid
  };
}
async function updateWikiImpl({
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
  const sharedWikiDir = resolve11(join21(absLedger, "wiki"));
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
var importPreset = projectWriter(importPresetImpl);
var exportPreset = projectWriter(exportPresetImpl);
var defineRole = projectWriter(defineRoleImpl);
var defineTemplate = projectWriter(defineTemplateImpl);
var createTask = projectWriter(createTaskImpl);
var proposeStage = projectWriter(proposeStageImpl);
var prepareWikiDraft = projectWriter(prepareWikiDraftImpl);
var updateWiki = projectWriter(updateWikiImpl);
function listAvailablePresets({ ledgerDir, skillRoot }) {
  const state = ledgerDir && isLedgerInitialized(ledgerDir) ? loadLedgerState(ledgerDir) : null;
  const imported = state ? [...state.presets.values()] : [];
  const builtin = [];
  if (skillRoot) {
    const presetsRoot = join21(skillRoot, "presets");
    if (existsSync8(presetsRoot)) {
      for (const entry of readdirSync8(presetsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const packPath = join21(presetsRoot, entry.name, "pack.json");
        if (!existsSync8(packPath)) continue;
        try {
          const pack = JSON.parse(readFileSync12(packPath, "utf8"));
          builtin.push({
            id: pack.id,
            title: pack.title || pack.id,
            description: pack.description || "",
            path: join21(presetsRoot, entry.name),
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
import { randomUUID as randomUUID5 } from "node:crypto";
import { watch } from "node:fs";
import { dirname as dirname9, join as join22, resolve as resolve12 } from "node:path";
import { fileURLToPath } from "node:url";
var __dirname = dirname9(fileURLToPath(import.meta.url));
function resolveSkillRoot() {
  return resolve12(__dirname, "..");
}
function buildNeedUserDedupKey({
  reason,
  harness,
  role,
  taskId: taskId2,
  stageId,
  proposalId: proposalId2,
  action,
  blockSeq
}) {
  return [
    reason || "",
    harness || "",
    role || "",
    taskId2 || "",
    stageId || "",
    proposalId2 ?? "",
    action ?? "",
    blockSeq ?? ""
  ].join("|");
}
function* projectDispatchBlocks(raw, adapter) {
  for (const task of raw.tasks.values()) {
    const block2 = task.stageBlock;
    if (task.status !== "active" || !block2) continue;
    const stage = task.tower.stages[currentStageIndex(task)];
    if (stage?.stageId !== block2.stageId) continue;
    const target = block2.targetStageId ?? stage.stageId;
    const failure = task.dispatchFailure;
    const exitDetail = failure?.signal ? ` (signal ${failure.signal})` : failure?.exitCode != null ? ` (exit ${failure.exitCode})` : "";
    yield {
      taskId: task.id,
      stageId: stage.stageId,
      action: block2.action,
      reason: block2.source,
      role: block2.role,
      proposalId: stage.currentProposalId,
      harness: adapter || null,
      blockSeq: block2.seq,
      targetStageId: block2.targetStageId,
      message: block2.source === "worker-blocked" ? Array.from(block2.reason, (char) => {
        const code6 = char.charCodeAt(0);
        return code6 < 32 && code6 !== 9 && code6 !== 10 || code6 >= 127 && code6 <= 159 ? `\\u${code6.toString(16).padStart(4, "0")}` : char;
      }).join("") : `Task ${task.id} stage "${stage.stageId}" (${block2.action}) stalled after ${DISPATCH_FAILURE_THRESHOLD} attempts; last outcome: ${block2.lastOutcome}${exitDetail}.`,
      nextStep: `Verify the cause, then use reopen-stage --task ${task.id} --stage ${target} --reason <file|->.`,
      ...block2.source === "dispatch-stalled" && {
        attempts: DISPATCH_FAILURE_THRESHOLD,
        threshold: DISPATCH_FAILURE_THRESHOLD,
        lastOutcome: block2.lastOutcome
      }
    };
  }
}
function* planTaskActions(raw, ordered, adapter, maxRejections) {
  for (const task of ordered) {
    const stageIdx = currentStageIndex(task);
    if (stageIdx < 0) continue;
    const stage = task.tower.stages[stageIdx];
    const gate = (reason, role, fields) => ({
      reason,
      harness: adapter || null,
      role,
      taskId: task.id,
      stageId: stage.stageId,
      proposalId: stage.currentProposalId,
      ...fields
    });
    const incompleteBlocking = getBlockingChildren(raw, task.id).filter(
      (child) => !isTerminalStatus(child.status)
    );
    if (incompleteBlocking.length && stageIdx === getEffectiveWaitStageIndex(task)) {
      const backlogChildIds = incompleteBlocking.filter((child) => child.status === "backlog").map((child) => child.id);
      if (backlogChildIds.length) {
        yield {
          gate: gate("child-awaiting-activation", null, {
            backlogChildIds,
            message: `Task ${task.id} stage "${stage.stageId}" is waiting on backlog blocking children: ${backlogChildIds.join(", ")}.`
          })
        };
      }
      continue;
    }
    const stageStatus = deriveStageStatus(task, stageIdx);
    const rejectionCount = stage.reviews.filter(
      (review) => review.decision === "rejected"
    ).length;
    if (stageStatus === "rejected" && rejectionCount >= maxRejections) {
      yield {
        gate: gate("max-rejections", stage.proposer, {
          rejectionCount,
          message: `Task ${task.id} stage "${stage.stageId}" reached ${rejectionCount} rejections; human intervention required.`
        })
      };
      continue;
    }
    const entries = [];
    const addDispatch = (action, role) => {
      if (task.stageBlock?.stageId === stage.stageId && task.stageBlock.action === action)
        return;
      const bound = adapter ? resolveBoundModel(raw, adapter, role) : null;
      if (bound && !bound.bound) {
        entries.push({
          gate: gate("missing-role-model", role, {
            message: `No model bound in project ledger for harness="${adapter}", role="${role}". Run set-role-model or sync-role-models.`
          })
        });
      } else {
        entries.push({ action, role, model: bound?.model ?? null });
      }
    };
    if (stageStatus === "pending" || stageStatus === "rejected") {
      addDispatch("propose", stage.proposer);
    } else if (stageStatus === "proposed") {
      for (const approver of stage.approvers) {
        if (stage.reviews.some(
          (r) => r.proposalId === stage.currentProposalId && r.approver === approver && r.decision === "approved"
        ))
          continue;
        if (approver === "user") {
          entries.push({
            gate: gate("user-approval", "user", {
              message: `Task ${task.id} stage "${stage.stageId}" (proposalId=${stage.currentProposalId}) awaits user approval.`
            })
          });
        } else {
          addDispatch("review", approver);
        }
      }
    }
    yield { task, stageIdx, stage, stageStatus, entries };
  }
}
function orderedReadyTasks(raw, readyTasks) {
  const leaves = [];
  const parents = [];
  for (const task of readyTasks) {
    const hasIncompleteChild = getBlockingChildren(raw, task.id).some(
      (child) => !isTerminalStatus(child.status)
    );
    (hasIncompleteChild ? parents : leaves).push(task);
  }
  return [...leaves, ...parents];
}
function* projectTaskGates(raw, adapter) {
  yield* projectDispatchBlocks(raw, adapter);
  if (raw.runner.paused) return;
  const active = [...raw.tasks.values()].filter(
    (task) => task.status === "active" && !getIncompleteDependencies(raw, task).length
  );
  for (const plan of planTaskActions(
    raw,
    orderedReadyTasks(raw, active),
    adapter,
    3
  )) {
    if (plan.gate) yield plan.gate;
    else
      for (const entry of plan.entries) {
        if (entry.gate) yield entry.gate;
      }
  }
}
async function computeNextAction(state, {
  ledgerDir: ledgerPath,
  storage = resolveStorage({ ledgerOption: ledgerPath }),
  adapterInfo: knownAdapter = null,
  adapter = null,
  skillRoot = resolveSkillRoot(),
  maxRejections = 3
} = {}) {
  const ledgerDir = ledgerPath && resolve12(ledgerPath);
  const latestSeq = state.latestSeq ?? state.eventCount ?? 0;
  const dispatchBlocks = [...projectDispatchBlocks(state._raw, adapter)].map(
    (item) => ({ ...item, dedupKey: buildNeedUserDedupKey(item) })
  );
  if (state.runner?.paused) {
    return {
      kind: "paused",
      reason: state.runner.reason || "Paused by silvermoon",
      latestSeq,
      parallelizable: [],
      needUserItems: dispatchBlocks,
      dependencyBlocks: []
    };
  }
  let adapterInfo = null;
  if (adapter) {
    try {
      adapterInfo = knownAdapter ?? resolveAdapter(adapter, {
        skillRoot,
        userConfig: storage.config ?? void 0
      });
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
        needUserItems: [...dispatchBlocks, item],
        dependencyBlocks: []
      };
    }
  }
  const allTasks = [...state.tasks.values()].sort(
    (a, b) => compareTaskIds(a.id, b.id)
  );
  const incomplete = allTasks.filter((t) => !isTerminalStatus(t.status));
  if (allTasks.length === 0) {
    return {
      kind: "need-user",
      reason: "no-tasks",
      message: "No tasks created yet. Use silvermoon create-task.",
      latestSeq,
      parallelizable: [],
      needUserItems: [],
      dependencyBlocks: []
    };
  }
  if (incomplete.length === 0) {
    const completedCount = allTasks.filter(
      (t) => t.status === "completed"
    ).length;
    return {
      kind: "done",
      completedCount,
      closedCount: allTasks.length - completedCount,
      latestSeq,
      parallelizable: [],
      needUserItems: [],
      dependencyBlocks: []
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
      needUserItems: [item],
      dependencyBlocks: []
    };
  }
  const parallelizable = [];
  const needUserItems = [...dispatchBlocks];
  const dependencyBlocks = [];
  const readyTasks = [];
  for (const task of activeIncomplete) {
    const incompleteDeps = getIncompleteDependencies(state, task);
    if (incompleteDeps.length) {
      dependencyBlocks.push({ taskId: task.id, incompleteDeps });
    } else {
      readyTasks.push(task);
    }
  }
  const seenNeedUserKeys = new Set(dispatchBlocks.map((item) => item.dedupKey));
  const pushNeedUser = (item) => {
    const key = buildNeedUserDedupKey(item);
    if (!seenNeedUserKeys.has(key)) {
      seenNeedUserKeys.add(key);
      needUserItems.push({ ...item, dedupKey: key });
    }
  };
  for (const plan of planTaskActions(
    state._raw,
    orderedReadyTasks(state._raw, readyTasks),
    adapter,
    maxRejections
  )) {
    if (plan.gate) {
      pushNeedUser(plan.gate);
      continue;
    }
    const { task, stageIdx, stage, stageStatus, entries } = plan;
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
      ensure: false,
      storage,
      projectSlug: state.project.slug
    });
    const upstreamConsensusId = getNearestActiveUpstreamConsensusId(
      task,
      stageIdx
    );
    const makeDispatchPacket = async (action, role, model) => {
      const roleRec = state.roles.get(role);
      let roleObjectPath = null;
      if (roleRec?.cid) {
        roleObjectPath = join22(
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
          fullPath: join22(attObjDir, att.path)
        });
      }
      const currentProp = stage.currentProposalId !== null ? stage.proposals.find(
        (p) => p.proposalId === stage.currentProposalId
      ) : null;
      const currentDeliverablePath = currentProp ? await resolveObject(ledgerDir, currentProp.artifactCid) : null;
      const wikiPath = state.wiki?.cid ? await resolveObject(ledgerDir, state.wiki.cid) : join22(ledgerDir, "wiki");
      const latestRejection = stageStatus === "rejected" ? [...stage.reviews].reverse().find((r) => r.decision === "rejected")?.reason || null : null;
      return {
        protocolVersion: 1,
        dispatchId: `dsp_${randomUUID5()}`,
        harness: adapter || null,
        adapter: adapterInfo ? { id: adapterInfo.id, source: adapterInfo.source } : null,
        model,
        taskId: task.id,
        taskTitle: task.title,
        taskDescription: task.description || "",
        taskReadmePath: join22(ledgerDir, "tasks", task.id, "README.md"),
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
        ...getDirectiveDispatchState(state, task.id, role),
        wikiCid: state.wiki?.cid || null,
        wikiPath,
        ledgerDir,
        cliPath: join22(skillRoot, "bin", "silvermoon.mjs"),
        workerProtocolPath: join22(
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
        ...task.latestReopen?.stageId === stage.stageId && {
          latestReopen: task.latestReopen
        }
      };
    };
    for (const entry of entries) {
      if (entry.gate) {
        if (entry.gate.reason === "user-approval") {
          const currentProp = stage.proposals.find(
            (p) => p.proposalId === stage.currentProposalId
          );
          pushNeedUser({
            ...entry.gate,
            artifactCid: currentProp?.artifactCid || null,
            deliverablePath: currentProp ? await resolveObject(ledgerDir, currentProp.artifactCid) : null
          });
        } else {
          pushNeedUser(entry.gate);
        }
      } else {
        parallelizable.push(
          await makeDispatchPacket(entry.action, entry.role, entry.model)
        );
      }
    }
  }
  if (parallelizable.length > 0) {
    parallelizable.sort(
      (a, b) => taskPriorityRank(state.tasks.get(a.taskId).priority) - taskPriorityRank(state.tasks.get(b.taskId).priority) || compareTaskIds(a.taskId, b.taskId)
    );
    return {
      kind: "dispatch",
      latestSeq,
      parallelizable,
      needUserItems,
      dependencyBlocks
    };
  }
  return {
    kind: "need-user",
    reason: needUserItems[0]?.reason || "waiting",
    message: needUserItems[0]?.message || "No dispatchable actions available; waiting on dependencies or user action.",
    latestSeq,
    parallelizable: [],
    needUserItems,
    dependencyBlocks
  };
}
function waitForLedgerEvent(ledgerDir, afterSeq, { timeoutMs = 0, signal } = {}) {
  const eventsDir = getEventsDir(ledgerDir);
  return new Promise((resolveWait, rejectWait) => {
    let settled = false;
    let watcher = null;
    let poller = null;
    let timer = null;
    let rotationFailures = 0;
    const finish = (res, error) => {
      if (settled) return;
      settled = true;
      watcher?.close();
      if (poller) clearInterval(poller);
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) rejectWait(error);
      else resolveWait(res);
    };
    const abort = () => finish({ changed: false, latestSeq: afterSeq, cancelled: true });
    const check = (timedOut = false) => {
      try {
        const seq = getLatestSeq(ledgerDir);
        rotationFailures = 0;
        if (seq > afterSeq || timedOut) {
          finish({ changed: seq > afterSeq, latestSeq: seq });
        }
      } catch (error) {
        if (error?.code !== "CONCURRENT_ROTATION" || timedOut || ++rotationFailures >= 4)
          finish(null, error);
      }
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    check();
    if (settled) return;
    try {
      watcher = watch(eventsDir, (_event, filename) => {
        if (typeof filename !== "string" || filename.endsWith(".jsonl"))
          check();
      }).on("error", () => {
        watcher?.close();
        watcher = null;
      });
    } catch {
    }
    poller = setInterval(check, 250);
    if (timeoutMs > 0) {
      timer = setTimeout(() => check(true), timeoutMs);
    }
    check();
  });
}

// src/event-wakeup.mjs
import { watch as watch2 } from "node:fs";
var EVENT_POLL_MS = 250;
function createEventWakeup(path, onWake, watchEvents = watch2) {
  let watcher;
  let timer;
  let hint;
  let closed = false;
  function notify(changed) {
    clearTimeout(timer);
    onWake(changed);
  }
  function signal() {
    if (closed || hint) return;
    hint = setImmediate(() => {
      hint = void 0;
      notify(true);
    });
  }
  function stopWatching() {
    const active = watcher;
    watcher = void 0;
    active?.close();
  }
  try {
    watcher = watchEvents(path, signal);
    watcher.on("error", () => {
      stopWatching();
      signal();
    });
  } catch {
    stopWatching();
  }
  return {
    poll(delay = EVENT_POLL_MS) {
      clearTimeout(timer);
      if (!closed) timer = setTimeout(() => notify(false), delay);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      clearImmediate(hint);
      stopWatching();
    }
  };
}

// src/task-focus.mjs
function parseTaskFocus(flags) {
  const workspace = getStrictOptionalString(flags, "workspace")?.trim();
  if (workspace?.includes("\0")) {
    throw new Error("Flag --workspace cannot contain a NUL character.");
  }
  const tag = getStrictOptionalString(flags, "tag");
  return {
    workspace: workspace ? normalizeResourceLockKey(workspace) : null,
    tag: tag === void 0 ? null : normalizeTaskTag(tag)
  };
}
function parsePriorityTaskFocus(flags) {
  const priority = getStrictOptionalString(flags, "priority", {
    allowEmpty: true
  });
  return {
    ...parseTaskFocus(flags),
    priority: priority === void 0 ? null : validateTaskPriority(priority)
  };
}
function matchesTaskFocus(task, focus) {
  return (!focus.priority || task.priority === focus.priority) && (!focus.tag || task.tags.includes(focus.tag)) && (!focus.workspace || (task.workspace?.mode === "dir" || task.workspace?.mode === "git-worktree") && task.workspace.path && normalizeResourceLockKey(task.workspace.path) === focus.workspace);
}
function selectListedTasks(tasks, flags) {
  const focus = parsePriorityTaskFocus(flags);
  const kind = getFlagString(flags, "kind");
  const parent = getFlagString(flags, "parent");
  const status = getFlagString(flags, "status");
  return [...tasks].filter(
    (task) => (!kind || task.kind === kind) && (!parent || task.parentId === parent) && (!status || task.status === status) && (!flags.incomplete || !isTerminalStatus(task.status)) && matchesTaskFocus(task, focus)
  ).sort((a, b) => compareTaskIds(a.id, b.id));
}

// src/wait-event.mjs
var WAIT_REASONS = [
  "need-user",
  "task-change",
  "task-terminal",
  "runner-stopped"
];
function project(raw, { focus, taskId: taskId2, adapter }, selected) {
  const tasks = /* @__PURE__ */ new Map();
  const terminal = /* @__PURE__ */ new Set();
  for (const task of raw.tasks.values()) {
    if (selected.has("task-terminal") && isTerminalStatus(task.status)) {
      terminal.add(task.id);
    }
    if (taskId2 && task.id !== taskId2 || !matchesTaskFocus(task, focus)) {
      continue;
    }
    const stages = (task.tower?.stages ?? []).map((stage, i) => ({
      stageId: stage.stageId,
      status: deriveStageStatus(task, i),
      proposal: stage.currentProposalId,
      consensus: stage.currentConsensusId,
      contract: stage.contractRevision,
      policy: stage.approvalPolicyRevision,
      decisions: [
        ...new Set(
          stage.reviews.filter((r) => r.proposalId === stage.currentProposalId).map((r) => JSON.stringify([r.approver, r.decision]))
        )
      ].sort()
    }));
    const current = stages.find(
      (s) => s.status !== "skipped" && s.status !== "approved"
    );
    tasks.set(task.id, {
      status: task.status,
      stageId: current?.stageId ?? null,
      stageStatus: current?.status ?? null,
      progress: selected.has("task-change") ? JSON.stringify([stages, task.latestReopen?.seq]) : null
    });
  }
  const gates = /* @__PURE__ */ new Map();
  if (selected.has("need-user") && tasks.size) {
    for (const gate of projectTaskGates(raw, adapter)) {
      const {
        taskId: taskId3,
        reason,
        stageId,
        proposalId: proposalId2,
        role,
        harness,
        backlogChildIds,
        rejectionCount,
        action,
        blockSeq,
        targetStageId,
        message: message2,
        nextStep,
        attempts,
        threshold,
        lastOutcome
      } = gate;
      if (!tasks.has(taskId3)) continue;
      const key = JSON.stringify([
        taskId3,
        reason,
        stageId,
        proposalId2,
        role,
        harness,
        backlogChildIds?.sort(compareTaskIds),
        rejectionCount,
        action,
        blockSeq
      ]);
      gates.set(key, {
        taskId: taskId3,
        reason,
        stageId,
        proposalId: proposalId2,
        role,
        harness,
        ...backlogChildIds && { backlogChildCount: backlogChildIds.length },
        ...rejectionCount !== void 0 && { rejectionCount },
        ...blockSeq !== void 0 && {
          action,
          blockSeq,
          targetStageId,
          message: message2,
          nextStep
        },
        ...attempts !== void 0 && { attempts, threshold, lastOutcome }
      });
    }
  }
  return { tasks, terminal, gates };
}
function updateTaskMatches(previous, next, selected, matches, seq) {
  if (!selected.has("task-change") && !selected.has("task-terminal")) return;
  for (const id of /* @__PURE__ */ new Set([...previous.tasks.keys(), ...next.tasks.keys()])) {
    const before = previous.tasks.get(id);
    const after = next.tasks.get(id);
    const changes = [];
    if (selected.has("task-change")) {
      if (!before) changes.push("entered");
      else if (!after) changes.push("left");
      else {
        if (before.status !== after.status) changes.push("status");
        if (before.progress !== after.progress) changes.push("stage");
      }
    }
    const terminal = after && next.terminal.has(id) && !previous.terminal.has(id);
    if (!terminal && !changes.length) continue;
    const match = getTaskMatch(matches, id);
    if (terminal) {
      match.terminalStatus = after.status;
      match.terminalSeq = seq;
    }
    if (changes.length) {
      match.changes = [.../* @__PURE__ */ new Set([...match.changes, ...changes])];
      match.lastChangeSeq = seq;
    }
  }
}
function getTaskMatch(matches, id) {
  if (!matches.has(id))
    matches.set(id, { id, changes: [], lastChangeSeq: null });
  return matches.get(id);
}
function compareGates(a, b) {
  return compareTaskIds(a.taskId, b.taskId) || a.stageId.localeCompare(b.stageId) || a.reason.localeCompare(b.reason) || (a.role ?? "").localeCompare(b.role ?? "");
}
async function waitForSelection(ledgerDir, options, { sampleRunner = inspectRunner, watchEvents } = {}) {
  const deadline = options.timeoutMs ? performance.now() + options.timeoutMs : Infinity;
  const { check } = guardProjectAccess(ledgerDir);
  const selected = new Set(options.on);
  const observesTasks = ["task-change", "task-terminal", "need-user"].some(
    (reason) => selected.has(reason)
  );
  let raw;
  let previous;
  let armed = false;
  let wakeup;
  let wake;
  function scan() {
    check();
    const events = readEvents(ledgerDir);
    check();
    const latestSeq = events.at(-1)?.seq ?? 0;
    const matches = /* @__PURE__ */ new Map();
    const pendingGates = /* @__PURE__ */ new Set();
    if (!raw) {
      const from9 = options.afterSeq ?? latestSeq;
      if (from9 > latestSeq) {
        throw Object.assign(
          new Error("--after-seq exceeds the current ledger head."),
          {
            code: "INVALID_ARGUMENT"
          }
        );
      }
      raw = reduceEvents(events.slice(0, from9))._raw;
      if (observesTasks) previous = project(raw, options, selected);
      if (options.afterSeq === void 0) {
        for (const key of previous?.gates.keys() ?? []) pendingGates.add(key);
      }
    } else if (latestSeq < raw.latestSeq) {
      throw Object.assign(
        new Error("Ledger head moved backwards while waiting."),
        {
          code: "EVENT_SEQUENCE_ERROR"
        }
      );
    }
    for (let i = raw.latestSeq; i < events.length; i++) {
      const event = events[i];
      applyEventToRawState(raw, event);
      if (!observesTasks) continue;
      const next = project(raw, options, selected);
      updateTaskMatches(previous, next, selected, matches, event.seq);
      for (const key of previous.gates.keys()) {
        if (!next.gates.has(key)) pendingGates.delete(key);
      }
      for (const key of next.gates.keys()) {
        if (!previous.gates.has(key)) pendingGates.add(key);
      }
      previous = next;
    }
    const runner = sampleRunner(ledgerDir, raw.runner);
    check();
    const stopped = selected.has("runner-stopped") && armed && !runner.paused && runner.status === "stopped";
    armed = isConfirmedRunner(runner);
    const gates = [...pendingGates].map((key) => previous.gates.get(key)).sort(compareGates);
    for (const gate of gates) getTaskMatch(matches, gate.taskId);
    const reasons = WAIT_REASONS.filter((reason) => {
      if (reason === "need-user") return gates.length > 0;
      if (reason === "runner-stopped") return stopped;
      return [...matches.values()].some(
        (match) => reason === "task-change" ? match.changes.length : match.terminalSeq !== void 0
      );
    });
    const tasks = [...matches.values()].sort((a, b) => compareTaskIds(a.id, b.id)).map((match) => {
      const task = previous.tasks.get(match.id);
      return task ? {
        ...match,
        inScope: true,
        status: task.status,
        stageId: task.stageId,
        stageStatus: task.stageStatus
      } : { ...match, inScope: false };
    });
    const changed = reasons.length > 0;
    return {
      ok: true,
      changed,
      outcome: changed ? "matched" : "timeout",
      latestSeq,
      reasons,
      tasks,
      gates,
      runner
    };
  }
  try {
    let result = scan();
    if (result.changed) return result;
    wakeup = createEventWakeup(
      getEventsDir(ledgerDir),
      () => wake?.(),
      watchEvents
    );
    while (true) {
      const expired = performance.now() >= deadline;
      result = scan();
      if (result.changed || expired) return result;
      await new Promise((resolve13) => {
        wake = resolve13;
        wakeup.poll(
          Math.min(EVENT_POLL_MS, Math.max(0, deadline - performance.now()))
        );
      });
      wake = void 0;
    }
  } finally {
    wakeup?.close();
  }
}

// src/read-regular-file.mjs
import {
  closeSync as closeSync5,
  constants as constants5,
  fstatSync as fstatSync3,
  lstatSync as lstatSync13,
  openSync as openSync5,
  readFileSync as readFileSync13,
  readSync as readSync3
} from "node:fs";
function readRegularFile(path, { optional = false, limit: limit2 } = {}) {
  const entry = lstatSync13(path, { bigint: true, throwIfNoEntry: !optional });
  if (!entry) return null;
  if (!entry.isFile()) throw new Error("Expected a regular file.");
  const fd = openSync5(
    path,
    constants5.O_RDONLY | (constants5.O_NOFOLLOW ?? 0) | (constants5.O_NONBLOCK ?? 0)
  );
  try {
    const opened = fstatSync3(fd, { bigint: true });
    const current = lstatSync13(path, { bigint: true });
    if (!opened.isFile() || !current.isFile() || opened.dev !== entry.dev || opened.ino !== entry.ino || opened.dev !== current.dev || opened.ino !== current.ino) {
      throw new Error("File changed during open.");
    }
    if (limit2 === void 0) return readFileSync13(fd);
    if (opened.size > limit2) throw new Error("File is too large.");
    const bytes = Buffer.alloc(limit2 + 1);
    let length6 = 0;
    while (length6 < bytes.length) {
      const count = readSync3(fd, bytes, length6, bytes.length - length6, null);
      if (!count) return bytes.subarray(0, length6);
      length6 += count;
    }
    throw new Error("File is too large.");
  } finally {
    closeSync5(fd);
  }
}

// src/status-server.mjs
import { createHash as createHash5, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { isIP, SocketAddress } from "node:net";

// src/status-projects.mjs
import { randomUUID as randomUUID6 } from "node:crypto";
import { lstatSync as lstatSync14, readdirSync as readdirSync9, realpathSync as realpathSync8 } from "node:fs";
import { basename as basename7, dirname as dirname10, join as join23, relative as relative4 } from "node:path";

// src/status-view.mjs
import { createHash as createHash4 } from "node:crypto";
var RECENT_EVENTS = 20;
var HISTORY_WINDOW = 1e3;
function identifier(value, pattern) {
  if (typeof value === "string" && pattern.exec(value)?.[0] === value)
    return value;
  throw new Error("Invalid public identifier.");
}
function taskId(value) {
  return identifier(value, /^[1-9][0-9]*$/);
}
function display(value) {
  if (typeof value !== "string") throw new Error("Invalid display metadata.");
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, " ");
  return /[a-z]:[\\/]|\\\\|\/\/|(?:^|[\s\p{Ps}\p{Pi}\p{Pf}"'`=:：,，;；、<>!?！？。])\/[^\s/]|(?:^|\W)(?:bearer\s+\S|gh[pousr]_[a-z0-9]{10,}|github_pat_[a-z0-9_]{10,})|(?:authorization|owner[-_ ]?token|(?:api[-_ ]?)?(?:key|token)|password|secret)\s*[:=]\s*\S/iu.test(
    text
  ) ? "[redacted]" : text;
}
function affectedTasks(raw, id, createdParent) {
  const task = raw.tasks.get(id) ?? createdParent;
  return [
    id,
    ...task ? [...blockingAncestors(raw, task)].map((parent) => parent.id) : []
  ];
}
function eventTarget(raw, type, payload) {
  switch (type) {
    case "task.created":
      return [taskId(String(payload.id)), null];
    case "task.priority.set":
    case "task.tags.updated":
    case "task.dependencies.updated":
    case "task.tower.set":
    case "task.workspace.set":
    case "task.activated":
    case "task.deactivated":
    case "task.closed":
    case "task.tower.configured":
      return [taskId(String(payload.taskId)), null];
    case "task.stage.inserted":
      return [
        taskId(String(payload.taskId)),
        identifier(payload.stage?.id, STAGE_ID_RE)
      ];
    case "task.stage.approvers.set":
    case "task.stage.updated":
    case "task.stage.reopened":
    case "stage.dispatch.failed":
    case "stage.blocked":
    case "stage.proposed":
    case "stage.approved":
    case "stage.rejected":
      return [
        taskId(String(payload.taskId)),
        identifier(payload.stageId, STAGE_ID_RE)
      ];
    case "directive.added":
      if (payload.scope !== "project")
        return [taskId(String(payload.taskId)), null];
      break;
    case "directive.retired": {
      const directive = raw.directives.get(payload.id);
      if (directive?.scope === "task") return [taskId(directive.taskId), null];
      break;
    }
  }
  return [null, null];
}
function parseEventTime(value) {
  if (typeof value !== "string") return NaN;
  const match = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.exec(
    value
  );
  if (!match || match[0] !== value) return NaN;
  const [, date] = match;
  const midnight = /* @__PURE__ */ new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(midnight.getTime()) || !midnight.toISOString().startsWith(`${date}T`))
    return NaN;
  return Date.parse(value);
}
function replayStatusEvents(events, previousSeq = 0) {
  const raw = createEmptyRawState();
  const completed = /* @__PURE__ */ new Map();
  const hash = createHash4("sha256");
  let previousDigest = null;
  const summaries = events.map((event) => {
    const { seq, type, actor, payload = {} } = event;
    const tsMs = parseEventTime(event.ts);
    if (!Number.isSafeInteger(seq) || seq !== raw.latestSeq + 1 || !Number.isFinite(tsMs)) {
      throw new Error("Invalid event sequence or timestamp.");
    }
    const ts = new Date(tsMs).toISOString();
    const [id, stageId] = eventTarget(raw, type, payload);
    const publicActor = typeof actor === "string" && ROLE_ID_RE.exec(actor)?.[0] === actor && (RESERVED_ROLE_IDS.has(actor) || raw.roles.has(actor)) ? actor : null;
    const createdParent = type === "task.created" && payload.parentId ? {
      id,
      parentId: taskId(String(payload.parentId)),
      blocksParent: payload.blocksParent !== false
    } : null;
    const before = id === null ? [] : affectedTasks(raw, id, createdParent);
    applyEventToRawState(raw, event);
    if (id !== null) {
      for (const affectedId of /* @__PURE__ */ new Set([
        ...before,
        ...affectedTasks(raw, id)
      ])) {
        if (raw.tasks.get(affectedId)?.status === "completed") {
          if (!completed.has(affectedId))
            completed.set(affectedId, { completedAt: ts, completedSeq: seq });
        } else {
          completed.delete(affectedId);
        }
      }
    }
    hash.update(JSON.stringify(event)).update("\n");
    if (seq === previousSeq) previousDigest = hash.copy().digest("hex");
    return { seq, ts, type, actor: publicActor, taskId: id, stageId };
  });
  return {
    raw,
    completed,
    summaries,
    previousDigest,
    digest: hash.digest("hex")
  };
}
function proposalId(value) {
  if (value === null) return null;
  if (Number.isSafeInteger(value) && value > 0) return value;
  throw new Error("Invalid proposal identifier.");
}
function projectStatusTasks(raw, completed) {
  const tasks = [...raw.tasks.values()].map((task) => {
    const { id, title, kind, status, tags, parentId, dependsOn, tower } = task;
    const completion = completed.get(id);
    const stages = (tower?.stages ?? []).map((stage, index) => {
      const stageStatus = deriveStageStatus(task, index);
      return {
        stageId: identifier(stage.stageId, STAGE_ID_RE),
        label: stage.label == null ? null : display(stage.label),
        status: stageStatus,
        skipped: stage.skipped,
        proposer: identifier(stage.proposer, ROLE_ID_RE),
        approvers: stage.approvers.map((role) => identifier(role, ROLE_ID_RE)),
        currentProposalId: status === "closed" || !["approved", "proposed"].includes(stageStatus) ? null : proposalId(stage.currentProposalId)
      };
    });
    return {
      id: taskId(id),
      title: display(title),
      kind: display(kind),
      status,
      priority: task.priority,
      tags,
      parentId: parentId === null ? null : taskId(parentId),
      dependsOn: dependsOn.map(taskId),
      completedAt: completion?.completedAt ?? null,
      completedSeq: completion?.completedSeq ?? null,
      currentStageId: status === "active" && tower ? stages[currentStageIndex(task)]?.stageId ?? null : null,
      stages
    };
  });
  tasks.sort((a, b) => {
    if (a.status !== b.status) {
      if (a.status === "completed") return 1;
      if (b.status === "completed") return -1;
    }
    if (a.completedAt && b.completedAt) {
      if (a.completedAt !== b.completedAt)
        return a.completedAt < b.completedAt ? 1 : -1;
      if (a.completedSeq !== b.completedSeq)
        return b.completedSeq - a.completedSeq;
    }
    return compareTaskIds(a.id, b.id);
  });
  return {
    tasks,
    tags: [...new Set(tasks.flatMap((task) => task.tags))].sort()
  };
}
var gateMessages = /* @__PURE__ */ new Map([
  ["user-approval", "\u7B49\u5F85\u7528\u6237\u5BA1\u6279"],
  ["worker-blocked", "\u5DE5\u4F5C\u89D2\u8272\u62A5\u544A\u963B\u585E"],
  ["dispatch-stalled", "\u6D3E\u53D1\u505C\u6EDE"],
  ["child-awaiting-activation", "\u7B49\u5F85\u6FC0\u6D3B\u5B50\u4EFB\u52A1"],
  ["missing-role-model", "\u7F3A\u5C11\u89D2\u8272\u6A21\u578B\u7ED1\u5B9A"],
  ["max-rejections", "\u62D2\u7EDD\u6B21\u6570\u8FBE\u5230\u4E0A\u9650"],
  ["no-active-tasks", "\u7B49\u5F85\u6FC0\u6D3B\u4EFB\u52A1"]
]);
function projectStatusGates(raw, adapter) {
  const items = /* @__PURE__ */ new Map();
  function add({
    reason,
    taskId: task,
    stageId,
    proposalId: proposal,
    role,
    blockSeq
  }) {
    const message2 = gateMessages.get(reason);
    if (!message2) throw new Error("Unregistered status gate.");
    const fields = {
      taskId: task == null ? null : taskId(task),
      stageId: stageId == null ? null : identifier(stageId, STAGE_ID_RE),
      proposalId: proposalId(proposal ?? null),
      role: role == null ? null : identifier(role, ROLE_ID_RE)
    };
    const id = JSON.stringify([
      reason,
      fields.taskId,
      fields.stageId,
      fields.proposalId,
      fields.role,
      proposalId(blockSeq ?? null),
      reason === "missing-role-model" ? adapter : null
    ]);
    items.set(id, { id, reason, message: message2, ...fields });
  }
  for (const item of projectTaskGates(raw, adapter)) add(item);
  if (!raw.runner.paused) {
    const tasks = [...raw.tasks.values()];
    if (tasks.some((task) => task.status === "backlog") && !tasks.some((task) => task.status === "active"))
      add({ reason: "no-active-tasks" });
  }
  const gateScope = {
    adapter,
    modelChecks: adapter === null ? "unknown" : "evaluated"
  };
  const needUserItems = [...items.keys()].sort().map((key) => items.get(key));
  return { gateScope, needUserItems };
}
function pageStatusEvents({ latestSeq, historyId, history }, query) {
  const { afterSeq, limit: limit2, historyId: expected } = query;
  const firstAvailableSeq = Math.max(1, latestSeq - HISTORY_WINDOW + 1);
  if (expected !== void 0 && expected !== historyId || afterSeq > latestSeq)
    return { status: 409, code: "HISTORY_RESET" };
  if (afterSeq !== void 0 && afterSeq < firstAvailableSeq - 1)
    return { status: 410, code: "HISTORY_EXPIRED" };
  const start = afterSeq === void 0 ? null : afterSeq + 1 - firstAvailableSeq;
  const events = start === null ? history.slice(-limit2) : history.slice(start, start + limit2);
  const nextAfterSeq = events.at(-1)?.seq ?? afterSeq ?? 0;
  return {
    status: 200,
    page: {
      historyId,
      latestSeq,
      firstAvailableSeq,
      events,
      nextAfterSeq,
      hasMore: nextAfterSeq < latestSeq
    }
  };
}

// src/status-projects.mjs
var MAX_UNOBSERVED_PROJECTS = 128;
function directoryIdentity(path) {
  const stat = lstatSync14(path, { bigint: true, throwIfNoEntry: false });
  if (!stat?.isDirectory() || relative4(path, realpathSync8(path))) return null;
  return `${stat.dev}:${stat.ino}`;
}
function discoverRoot(projectsDir) {
  let parent;
  try {
    parent = realpathSync8(dirname10(projectsDir));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const path = join23(parent, basename7(projectsDir));
  const identity7 = directoryIdentity(path);
  if (!identity7) {
    if (!lstatSync14(path, { throwIfNoEntry: false })) return null;
    throw new Error("Invalid projects directory.");
  }
  const names = readdirSync9(path);
  if (directoryIdentity(path) !== identity7) {
    throw new Error("Projects directory changed during discovery.");
  }
  return { path, identity: identity7, names, configuredParent: dirname10(projectsDir) };
}
function candidate(root, slug) {
  const path = join23(root.path, slug);
  const ledgerIdentity2 = directoryIdentity(path);
  if (!ledgerIdentity2) return null;
  const eventsDir = getEventsDir(path);
  const eventsIdentity = directoryIdentity(eventsDir);
  if (!eventsIdentity) return null;
  return {
    slug,
    path,
    eventsDir,
    configuredParent: root.configuredParent,
    identity: `${root.identity}/${ledgerIdentity2}/${eventsIdentity}`,
    restoring: Boolean(
      lstatSync14(join23(path, RESTORE_MARKER), { throwIfNoEntry: false })
    )
  };
}
function discoverProjects(projectsDir) {
  const root = discoverRoot(projectsDir);
  const projects = /* @__PURE__ */ new Map();
  for (const slug of root?.names.sort() ?? []) {
    try {
      assertArchiveSlug(slug);
    } catch {
      continue;
    }
    try {
      const project2 = candidate(root, slug);
      if (project2) projects.set(slug, project2);
    } catch {
      projects.set(slug, null);
    }
  }
  return projects;
}
function findStatusProject(projectsDir, slug) {
  const root = discoverRoot(projectsDir);
  return root?.names.includes(slug) ? candidate(root, slug) : null;
}
function readCompleteSegment(path, current) {
  const bytes = readRegularFile(path, { optional: current });
  if (!bytes?.length) return [];
  const end = bytes.lastIndexOf(10) + 1;
  if (!current && end !== bytes.length)
    throw new Error("Incomplete sealed segment.");
  return parseJsonl(decodeStrictUtf8(bytes.subarray(0, end)), path);
}
function fingerprint({ path, eventsDir }) {
  return JSON.stringify(
    [
      eventsDir,
      getCurrentSegmentPath(path),
      join23(path, PROJECT_IDENTITY_FILE),
      ...listSealedSegments(path).map((segment) => segment.path)
    ].map((file) => {
      const stat = lstatSync14(file, { bigint: true, throwIfNoEntry: false });
      return [
        basename7(file),
        stat && `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
      ];
    })
  );
}
function runnerAdapter({ status, diagnostic, adapter }) {
  return status === "running" && diagnostic === null && typeof adapter === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(adapter)?.[0] === adapter ? adapter : null;
}
function sampleStatusProject(project2, previous, { dirty, afterSeq, sampleRunner }) {
  const { path, slug, identity: identity7 } = project2;
  function checkIdentity() {
    const rootPath = dirname10(path);
    const rootIdentity = directoryIdentity(rootPath);
    if (relative4(dirname10(rootPath), realpathSync8(project2.configuredParent)) || !rootIdentity || candidate({ path: rootPath, identity: rootIdentity }, slug)?.identity !== identity7) {
      throw new Error("Project directory changed while sampling.");
    }
  }
  checkIdentity();
  const { check } = guardProjectAccess(path);
  const before = fingerprint(project2);
  let entry = previous;
  let observation;
  let delta;
  if (entry && !dirty && entry.fingerprint === before && (afterSeq === void 0 || afterSeq >= entry.latestSeq - HISTORY_WINDOW)) {
    observation = sampleRunner(path, entry.pauseState);
    if (entry.gateScope.adapter !== runnerAdapter(observation))
      observation = void 0;
  }
  if (!observation) {
    const events = readEvents(path, { readSegment: readCompleteSegment });
    const { raw, completed, summaries, previousDigest, digest: digest4 } = replayStatusEvents(events, previous?.latestSeq);
    let state = raw;
    const bytes = readRegularFile(join23(path, PROJECT_IDENTITY_FILE), {
      optional: true,
      limit: 4096
    });
    if (bytes)
      state = validateProjectIdentity(
        slug,
        state,
        JSON.parse(decodeStrictUtf8(bytes))
      );
    if (state.project?.slug !== slug)
      throw new Error("Invalid project identity.");
    if (previous && state.latestSeq < previous.latestSeq)
      throw new Error("Ledger head moved backwards.");
    const pauseState = { paused: state.runner.paused };
    observation = sampleRunner(path, pauseState);
    const gates = projectStatusGates(raw, runnerAdapter(observation));
    entry = {
      ...projectStatusTasks(raw, completed),
      ...gates,
      gateKey: JSON.stringify(gates),
      identity: identity7,
      latestSeq: state.latestSeq,
      pauseState,
      digest: digest4,
      historyId: previous && previous.digest === previousDigest ? previous.historyId : randomUUID6(),
      history: summaries.slice(-HISTORY_WINDOW),
      fingerprint: before === fingerprint(project2) ? before : null
    };
    if (afterSeq !== void 0) delta = summaries.slice(afterSeq);
  }
  const { status, running, paused, diagnostic, pid, startedAt } = observation;
  check();
  checkIdentity();
  return {
    entry,
    delta: delta ?? (afterSeq === void 0 ? [] : entry.history.slice(
      Math.max(0, afterSeq - (entry.latestSeq - entry.history.length))
    )),
    runner: { status, running, paused, diagnostic },
    runnerKey: JSON.stringify([
      status,
      running,
      paused,
      diagnostic,
      pid,
      startedAt,
      entry.gateScope.adapter
    ])
  };
}
function createStatusProjects(projectsDir, sampleRunner = inspectRunner) {
  const entries = /* @__PURE__ */ new Map();
  const pinned = /* @__PURE__ */ new Set();
  function trim() {
    let unpinned = entries.size;
    for (const slug of pinned) if (entries.has(slug)) unpinned--;
    if (unpinned <= MAX_UNOBSERVED_PROJECTS) return;
    for (const slug of entries.keys()) {
      if (pinned.has(slug)) continue;
      entries.delete(slug);
      if (--unpinned <= MAX_UNOBSERVED_PROJECTS) break;
    }
  }
  function forgetChanged(slug, project2) {
    if (project2 === void 0 || project2 && entries.get(slug)?.identity !== project2.identity)
      entries.delete(slug);
  }
  return {
    discover() {
      const projects = discoverProjects(projectsDir);
      for (const slug of entries.keys())
        forgetChanged(slug, projects.get(slug));
      return projects;
    },
    find(slug) {
      const project2 = findStatusProject(projectsDir, slug);
      forgetChanged(slug, project2 ?? void 0);
      return project2;
    },
    sample(project2, { dirty = false, afterSeq } = {}) {
      const previous = entries.get(project2.slug);
      const sampled = sampleStatusProject(
        project2,
        previous?.identity === project2.identity ? previous : null,
        { dirty, afterSeq, sampleRunner }
      );
      entries.delete(project2.slug);
      entries.set(project2.slug, sampled.entry);
      trim();
      return sampled;
    },
    pin(slug) {
      pinned.add(slug);
    },
    unpin(slug) {
      pinned.delete(slug);
      trim();
    }
  };
}

// src/status-hub.mjs
function createStatusHub(projectsSource, { watchEvents, discoveryMs = 2e3, heartbeatMs = 15e3 } = {}) {
  const subscribers = /* @__PURE__ */ new Set();
  const observers = /* @__PURE__ */ new Map();
  let discoveryTimer;
  let heartbeat;
  let available = true;
  function broadcast(frame) {
    for (const subscriber of subscribers) subscriber.send(frame);
  }
  function emit(type, payload) {
    broadcast(`event: ${type}
data: ${JSON.stringify(payload)}

`);
  }
  function projectEvent(slug, state) {
    emit("project", { slug, state });
  }
  function stop() {
    clearInterval(discoveryTimer);
    clearInterval(heartbeat);
    for (const [slug, observer] of observers) {
      observer.wakeup?.close();
      projectsSource.unpin(slug);
    }
    observers.clear();
    available = true;
  }
  function remove(subscriber) {
    if (subscribers.delete(subscriber) && subscribers.size === 0) stop();
  }
  function add(project2, announce, baselineNotices) {
    const { slug, eventsDir } = project2;
    const observer = {
      project: project2,
      wakeup: null,
      previous: null,
      unavailable: false
    };
    observers.set(slug, observer);
    projectsSource.pin(slug);
    function unavailable(initial) {
      if (observer.unavailable) return;
      observer.unavailable = true;
      if (initial && baselineNotices) baselineNotices.push(slug);
      else projectEvent(slug, "unavailable");
    }
    observer.unavailableNotice = unavailable;
    function scan(dirty, initial = false) {
      if (observer.discoveryFailed) return;
      let next;
      const previous = observer.previous;
      try {
        next = projectsSource.sample(project2, {
          dirty: dirty || observer.unavailable,
          afterSeq: previous?.latestSeq
        });
      } catch {
        unavailable(initial);
        return;
      }
      const { entry, delta, runnerKey, runner } = next;
      const { historyId, latestSeq, gateKey } = entry;
      observer.previous = { historyId, latestSeq, runnerKey, gateKey };
      if (previous && previous.historyId !== historyId) {
        observer.unavailable = false;
        projectEvent(slug, "removed");
        projectEvent(slug, "added");
        return;
      }
      if (observer.unavailable) {
        observer.unavailable = false;
        projectEvent(slug, "recovered");
      }
      if (!previous) return;
      for (const event of delta) {
        if (!subscribers.size) break;
        emit("ledger", { slug, seq: event.seq, historyId, event });
      }
      if (previous.runnerKey !== runnerKey) {
        emit("runner", { slug, latestSeq, runner });
      }
      if (previous.gateKey !== gateKey)
        emit("gates", { slug, historyId, latestSeq });
    }
    if (announce) projectEvent(slug, "added");
    if (!subscribers.size) return;
    scan(true, true);
    if (!subscribers.size) return;
    observer.wakeup = createEventWakeup(
      eventsDir,
      (dirty) => {
        if (observers.get(slug) !== observer) return;
        scan(dirty);
        observer.wakeup.poll();
      },
      watchEvents
    );
    observer.wakeup.poll(0);
  }
  function discover(baselineNotices) {
    let projects;
    try {
      projects = projectsSource.discover();
    } catch {
      if (available) {
        available = false;
        if (!baselineNotices) emit("discovery", { available });
      }
      return;
    }
    if (!available) {
      available = true;
      emit("discovery", { available });
    }
    for (const [slug, observer] of observers) {
      const candidate2 = projects.get(slug);
      if (!projects.has(slug) || candidate2 && candidate2.identity !== observer.project.identity) {
        observer.wakeup?.close();
        observers.delete(slug);
        projectsSource.unpin(slug);
        projectEvent(slug, "removed");
      } else {
        observer.discoveryFailed = candidate2 === null;
        if (observer.discoveryFailed) observer.unavailableNotice();
      }
    }
    for (const [slug, project2] of projects) {
      if (!subscribers.size) break;
      if (project2 && !project2.restoring && !observers.has(slug)) {
        add(project2, !baselineNotices, baselineNotices);
      }
    }
  }
  return {
    get size() {
      return subscribers.size;
    },
    subscribe(subscriber) {
      subscribers.add(subscriber);
      if (subscribers.size === 1) {
        const baselineNotices = [];
        discover(baselineNotices);
        discoveryTimer = setInterval(discover, discoveryMs);
        heartbeat = setInterval(
          () => broadcast(": keepalive\n\n"),
          heartbeatMs
        );
        subscriber.send(": ready\n\n");
        if (!available) emit("discovery", { available });
        for (const slug of baselineNotices) projectEvent(slug, "unavailable");
      } else {
        subscriber.send(": ready\n\n");
      }
    },
    remove,
    close() {
      for (const subscriber of subscribers) subscriber.end();
      subscribers.clear();
      stop();
    }
  };
}

// src/status-server.mjs
var MAX_TOKEN_BYTES = 4096;
var bearerToken = /^[A-Za-z0-9._~+/-]+=*$/;
var responseHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};
function validBearerToken(token) {
  return token.length <= MAX_TOKEN_BYTES && bearerToken.exec(token)?.[0] === token;
}
function digestToken(token) {
  return createHash5("sha256").update(token).digest();
}
function isAuthorized(request, tokenDigest) {
  if (!tokenDigest) return true;
  const headers = request.headersDistinct.authorization;
  if (headers?.length !== 1 || headers[0].length > MAX_TOKEN_BYTES + 32)
    return false;
  const token = /^Bearer +(\S+)$/i.exec(headers[0])?.[1];
  return token !== void 0 && validBearerToken(token) && timingSafeEqual(tokenDigest, digestToken(token));
}
function normalizeIp(ip) {
  return new SocketAddress({
    address: ip,
    family: isIP(ip) === 6 ? "ipv6" : "ipv4"
  }).address;
}
function isLoopback(ip) {
  return isIP(ip) === 6 ? normalizeIp(ip) === "::1" : ip.startsWith("127.");
}
function authority(value, local, port) {
  const match = /^(\[[0-9a-f:.]+\]|localhost|[0-9.]+)(?::([0-9]+))?$/i.exec(
    value ?? ""
  );
  if (!match || Number(match[2] ?? 80) !== port) return null;
  const name6 = match[1].toLowerCase();
  if (name6 === "localhost") return isLoopback(local) ? name6 : null;
  const ip = name6.startsWith("[") ? name6.slice(1, -1) : name6;
  if (!isIP(ip) || normalizeIp(ip) !== normalizeIp(local)) return null;
  return normalizeIp(ip);
}
function sameOrigin(request) {
  const { localAddress, localPort } = request.socket;
  const { host, origin } = request.headersDistinct;
  if (!localAddress || host?.length !== 1) return false;
  const target = authority(host[0], localAddress, localPort);
  if (!target || origin?.length > 1) return false;
  if (!origin) return true;
  const source = /^http:\/\/([^/]+)$/.exec(origin[0])?.[1];
  return authority(source, localAddress, localPort) === target;
}
function json(response, status, value, headers) {
  response.writeHead(status, {
    ...responseHeaders,
    "Content-Type": "application/json; charset=utf-8",
    ...headers
  });
  response.end(JSON.stringify(value));
}
function fail(response, status, code6, headers) {
  json(response, status, { ok: false, error: { code: code6 } }, headers);
}
function historyQuery(raw) {
  const query = {};
  if (raw !== void 0) {
    const seen = /* @__PURE__ */ new Set();
    for (const part of raw.split("&")) {
      const separator = part.indexOf("=");
      if (separator <= 0) return null;
      const key = decodeURIComponent(part.slice(0, separator));
      const value = decodeURIComponent(part.slice(separator + 1));
      if (seen.has(key)) return null;
      seen.add(key);
      if (key === "historyId") {
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.exec(
          value
        )?.[0] !== value)
          return null;
        query.historyId = value;
      } else if (key === "afterSeq" || key === "limit") {
        if (/^(?:0|[1-9][0-9]*)$/.exec(value)?.[0] !== value) return null;
        const n = Number(value);
        if (!Number.isSafeInteger(n) || key === "limit" && (n < 1 || n > 100))
          return null;
        query[key] = n;
      } else return null;
    }
    if (query.historyId !== void 0 && query.afterSeq === void 0)
      return null;
  }
  query.limit ??= RECENT_EVENTS;
  return query;
}
function route(rawTarget) {
  if (!rawTarget || !/^[!-~]+$/.test(rawTarget) || /[#\\]/.test(rawTarget))
    return null;
  const separator = rawTarget.indexOf("?");
  const target = separator < 0 ? rawTarget : rawTarget.slice(0, separator);
  const rawQuery = separator < 0 ? void 0 : rawTarget.slice(separator + 1);
  if (!target.startsWith("/") || target.includes("//") || target !== "/" && target.endsWith("/") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(target))
    return null;
  if (rawQuery === void 0) {
    if (target === "/api/health") return { name: "health" };
    if (target === "/api/projects") return { name: "projects" };
    if (target === "/api/events") return { name: "events" };
  }
  if (target.startsWith("/api/projects/")) {
    const match = /^\/api\/projects\/([^/]+)\/(status|events)$/.exec(target);
    if (!match)
      return rawQuery === void 0 && /^\/api\/projects\/[^/%]+\/[^/%]+$/.test(target) ? { name: "unknown" } : null;
    try {
      const slug = assertArchiveSlug(decodeURIComponent(match[1]));
      if (match[2] === "status")
        return rawQuery === void 0 ? { name: "status", slug } : null;
      const query = historyQuery(rawQuery);
      return query && { name: "history", slug, query };
    } catch {
      return null;
    }
  }
  return rawQuery !== void 0 || target.includes("%") ? null : { name: "unknown" };
}
async function startStatusServer({
  host = "127.0.0.1",
  port = 8787,
  tokenDigest,
  projectsDir,
  observers,
  onError
}) {
  const projectsSource = createStatusProjects(
    projectsDir,
    observers?.sampleRunner
  );
  const hub = createStatusHub(projectsSource, observers);
  const sockets = /* @__PURE__ */ new Set();
  const streaming = /* @__PURE__ */ new Set();
  let closing;
  function subscribe(request, response) {
    if (hub.size >= 64) return fail(response, 503, "BUSY");
    const socket = request.socket;
    const subscriber = {
      send(frame) {
        try {
          if (response.write(frame)) return;
        } catch {
        }
        unsubscribe();
        response.destroy();
      },
      end() {
        unsubscribe();
        response.end();
      }
    };
    function unsubscribe() {
      hub.remove(subscriber);
      request.off("aborted", unsubscribe);
    }
    response.once("close", unsubscribe);
    response.once("error", unsubscribe);
    request.once("aborted", unsubscribe);
    streaming.add(socket);
    response.writeHead(200, {
      ...responseHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      Connection: "close"
    });
    hub.subscribe(subscriber);
  }
  function handle(request, response) {
    if (streaming.has(request.socket)) return request.socket.destroy();
    response.once("error", () => response.destroy());
    const headers = request.headersDistinct;
    const invalidFraming = request.httpVersion !== "1.1" || headers.expect || headers["transfer-encoding"] || headers["content-length"] && (headers["content-length"].length !== 1 || headers["content-length"][0] !== "0");
    const closeHeaders = invalidFraming ? { Connection: "close" } : void 0;
    if (!isAuthorized(request, tokenDigest)) {
      return fail(response, 401, "UNAUTHORIZED", {
        ...closeHeaders,
        "WWW-Authenticate": "Bearer"
      });
    }
    if (!sameOrigin(request))
      return fail(response, 403, "FORBIDDEN", closeHeaders);
    if (invalidFraming)
      return fail(response, 400, "INVALID_REQUEST", closeHeaders);
    if (request.method !== "GET") {
      return fail(response, 405, "METHOD_NOT_ALLOWED", { Allow: "GET" });
    }
    if (closing) return fail(response, 503, "BUSY", { Connection: "close" });
    const target = route(request.url);
    if (!target) return fail(response, 400, "INVALID_REQUEST");
    switch (target.name) {
      case "health":
        return json(response, 200, {
          ok: true,
          service: "silvermoon",
          protocolVersion: 2
        });
      case "events":
        return subscribe(request, response);
      case "projects": {
        let projects;
        try {
          projects = [...projectsSource.discover()].filter(([, project2]) => !project2?.restoring).map(([slug]) => ({ slug }));
        } catch {
          return fail(response, 503, "DISCOVERY_UNAVAILABLE");
        }
        return json(response, 200, { ok: true, projects });
      }
      case "status":
      case "history": {
        const { slug } = target;
        let status;
        try {
          const project2 = projectsSource.find(slug);
          if (project2) status = projectsSource.sample(project2);
        } catch {
          return fail(response, 503, "PROJECT_UNAVAILABLE");
        }
        if (!status) return fail(response, 404, "NOT_FOUND");
        const { entry, runner } = status;
        if (target.name === "history") {
          const result = pageStatusEvents(entry, target.query);
          return result.page ? json(response, 200, { ok: true, slug, ...result.page }) : fail(response, result.status, result.code);
        }
        const {
          historyId,
          latestSeq,
          gateScope,
          tasks,
          tags,
          needUserItems,
          history
        } = entry;
        return json(response, 200, {
          ok: true,
          slug,
          historyId,
          latestSeq,
          runner,
          gateScope,
          tasks,
          tags,
          needUserItems,
          recentEvents: history.slice(-RECENT_EVENTS)
        });
      }
      default:
        return fail(response, 404, "NOT_FOUND");
    }
  }
  function requestHandler(request, response) {
    try {
      handle(request, response);
    } catch {
      if (response.headersSent) response.destroy();
      else fail(response, 500, "INTERNAL_ERROR");
    }
  }
  const server = createServer(
    {
      maxHeaderSize: 8192,
      headersTimeout: 1e4,
      requestTimeout: 1e4,
      connectionsCheckingInterval: 1e3
    },
    requestHandler
  );
  server.on("checkContinue", requestHandler);
  server.on("checkExpectation", requestHandler);
  server.on("upgrade", (_request, socket) => socket.destroy());
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => {
      sockets.delete(socket);
      streaming.delete(socket);
    });
  });
  await new Promise((resolve13, reject) => {
    server.once("error", reject);
    server.listen({ host, port, ipv6Only: isIP(host) === 6 }, () => {
      server.off("error", reject);
      resolve13();
    });
  });
  server.on("error", () => {
    onError?.();
    void close();
  });
  function close() {
    closing ??= new Promise((resolve13) => {
      const deadline = setTimeout(() => {
        for (const socket of sockets) socket.destroy();
      }, 5e3);
      server.close(() => {
        clearTimeout(deadline);
        resolve13();
      });
      hub.close();
      server.closeIdleConnections();
    });
    return closing;
  }
  return { address: server.address(), close };
}
export {
  BUILTIN_ADAPTER_NAMES,
  CURRENT_SEGMENT_FILENAME,
  DEFAULT_SEGMENT_SIZE,
  DEFAULT_TASK_PRIORITY,
  DISPATCH_FAILURE_THRESHOLD,
  EVENTS_DIRNAME,
  EVENT_SCHEMA_VERSION,
  KNOWN_EVENT_TYPES,
  LEDGER_LOCK_FILENAME,
  MAX_TOKEN_BYTES,
  OBJECTS_DIRNAME,
  PROJECT_IDENTITY_FILE,
  RESERVED_DELIVERABLE_NAMES,
  RESERVED_ROLE_IDS,
  ROLE_ID_RE,
  ROLE_SKILL_DIAGNOSTIC_PREFIX,
  RUNNER_LOCK_FILENAME,
  SAFE_DELIVERABLE_RE,
  SNAPSHOTS_DIRNAME,
  SNAPSHOT_SCHEMA_VERSION,
  SOUL_FILENAME,
  STAGE_ID_RE,
  TASK_PRIORITIES,
  TEXT_INPUT_SPECS,
  WAIT_REASONS,
  WORKSPACE_MODES,
  activateTask,
  addDirective,
  applyEventToRawState,
  applyEventsToRawState,
  applyProjectIdentity,
  approveStage,
  archiveProject,
  assertDependencyTargets,
  assertDisjoint,
  assertLedgerInitialized,
  assertMasterTaskPriority,
  assertSafeCid,
  assertStorage,
  assertTaskNotClosed,
  assertWorktreeIdle,
  atomicWriteFile,
  atomicWriteSync,
  blockStage,
  blockingAncestors,
  cleanupDraftDir,
  cleanupResidualTempFiles,
  clearActiveDispatch,
  clearWorktreeInUse,
  closeTask,
  commitContextFromDraft,
  compareTaskIds,
  composeDispatchPrompt,
  computeBytesCid,
  computeDirectoryCid,
  computeFileCid,
  computeNextAction,
  computeUnifiedDiff,
  configureTower,
  containsPath,
  copyDirSync,
  countTaskTags,
  createEmptyRawState,
  createTask,
  currentStageIndex,
  currentWorkerAction,
  deactivateTask,
  decodeStrictUtf8,
  defineRole,
  defineTemplate,
  deriveStageStatus,
  deserializeRawState,
  detectJointDependencyCycle,
  digestToken,
  ensureValidBundle,
  ensureValidStageBundle,
  exportPreset,
  extractAssetReferences,
  formatDoctorHuman,
  formatRoleSkillIssue,
  formatRunnerStatus,
  getBlockingChildren,
  getContextFilePath,
  getCurrentSegmentPath,
  getDefaultProjectsDir,
  getDirectiveDispatchState,
  getEffectiveWaitStageIndex,
  getEventsDir,
  getFlagBool,
  getFlagInt,
  getFlagString,
  getIncompleteDependencies,
  getLatestSeq,
  getLedgerLockPath,
  getMaxRelevantDirectiveSeq,
  getNearestActiveUpstreamConsensusId,
  getObjectsDir,
  getPendingDirectives,
  getRetirableDirective,
  getRunnerConcurrencyFlag,
  getSilvermoonHome,
  getSnapshotPath,
  getSnapshotsDir,
  getStrictOptionalString,
  getTaskBranchName,
  getTaskWorktreeMetaPath,
  getTaskWorktreePath,
  getUserConfigPath,
  getUserSoulPath,
  git,
  gitText,
  guardProjectAccess,
  handleCliError,
  importPreset,
  initContextInDraft,
  initProject,
  insertStage,
  inspectRunner,
  inspectStoragePath,
  integrationRef,
  isCanonicalTaskId,
  isConfirmedRunner,
  isLedgerInitialized,
  isLoopback,
  isStageConsensusValid,
  isTerminalStatus,
  listAvailablePresets,
  listSealedSegments,
  listSnapshots,
  loadLedgerState,
  markWorktreeInUse,
  matchesTaskFocus,
  matchingRegistration,
  mismatch,
  normalizeAttachmentPath,
  normalizeResourceLockKey,
  normalizeStageSpec,
  normalizeStoragePath,
  normalizeTaskTag,
  normalizeTaskTags,
  normalizeTowerSpec,
  normalizeWorkspaceSpec,
  padSeq,
  parseArgs,
  parseFrontmatter,
  parseInteractionExpectedCid,
  parseJsonl,
  parseJsonlFile,
  parsePriorityTaskFocus,
  parseRoleSkillIssue,
  parseTaskFocus,
  parseTaskResolution,
  pauseRunner,
  planTextInputs,
  preferencesError,
  prepareDraftDir,
  prepareInteractionDocumentUpdate,
  preparePreferencesUpdate,
  prepareWikiDraft,
  printOutput,
  projectTaskGates,
  proposeStage,
  pruneTaskWorktree,
  readContextNote,
  readEvents,
  readEventsAfter,
  readLatestSnapshot,
  readRegularFile,
  readRepeatableOptions,
  readTextInputs,
  readUserConfig,
  readUserSoulFile,
  readWorktreeRecord,
  recommendModel,
  reduceEvents,
  registerActiveDispatch,
  rejectStage,
  reopenStage,
  repository,
  requireEditableDependencyTask,
  requireLedger,
  resolveAdapter,
  resolveBoundModel,
  resolveFlockPath,
  resolveLedgerDir,
  resolveObject,
  resolvePreferences,
  resolveSegmentSize,
  resolveSkillRoot,
  resolveSoul,
  resolveStorage,
  resolveWorkspaceRuntime,
  restoreProject,
  resumeRunner,
  retireDirective,
  retireRole,
  runDoctor,
  samePath,
  scaffoldProjectBundle,
  scaffoldStageBundle,
  scaffoldTaskBundle,
  selectListedTasks,
  serializeRawState,
  setPreferences,
  setRoleModel,
  setRunnerConcurrency,
  setSoul,
  setStageApprovers,
  setTaskDeps,
  setTaskPriority,
  setTower,
  setWorkspace,
  settleWorkerDispatch,
  showInteractionDocument,
  slugifyProjectName,
  splitFrontmatter,
  stageReopenInfo,
  startStatusServer,
  storageError,
  storagePathIssues,
  storeObject,
  syncRoleModels,
  syncWorkingView,
  tagTask,
  taskPriorityRank,
  transact,
  updateStage,
  updateWiki,
  validBearerToken,
  validateBlockTarget,
  validateDeliverableName,
  validateProjectIdentity,
  validateRoleId,
  validateStageId,
  validateStageReason,
  validateTaskPriority,
  validateTaskPriorityChange,
  validateTowerSpec,
  verifyWorktree,
  waitForLedgerEvent,
  waitForSelection,
  withExclusiveLock,
  withOsMutex,
  withProjectWriter,
  withRepositoryLock,
  workspaceError,
  worktreeContext,
  worktreeList,
  writeBundleManifest,
  writeSnapshot,
  writeWorkspaceRecord
};
