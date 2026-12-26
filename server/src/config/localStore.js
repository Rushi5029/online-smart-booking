import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../.local-db');

const isPlainObject = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);

const clone = (val) => {
  if (val instanceof Date) return new Date(val.getTime());
  if (Array.isArray(val)) return val.map(clone);
  if (isPlainObject(val)) {
    const out = {};
    for (const [k, v] of Object.entries(val)) out[k] = clone(v);
    return out;
  }
  return val;
};

const toComparable = (v) => {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return v;
};

const valuesEqual = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  const ca = toComparable(a);
  const cb = toComparable(b);
  if (ca === cb) return true;
  return String(a) === String(b);
};

// Extract value(s) for dot-notation paths including arrays of subdocuments (e.g. 'stops.code')
const getPathValues = (obj, pathStr) => {
  const parts = pathStr.split('.');
  let current = [obj];
  for (const part of parts) {
    const next = [];
    for (const item of current) {
      if (item == null) continue;
      if (Array.isArray(item)) {
        for (const el of item) {
          if (el != null && el[part] !== undefined) next.push(el[part]);
        }
      } else if (item[part] !== undefined) {
        next.push(item[part]);
      }
    }
    current = next;
  }
  // Flatten one level if leaf is array of primitives
  const flat = [];
  for (const c of current) {
    if (Array.isArray(c)) flat.push(...c);
    else flat.push(c);
  }
  return flat;
};

const matchesCondition = (actualValues, expected) => {
  if (isPlainObject(expected)) {
    for (const [op, opVal] of Object.entries(expected)) {
      if (op === '$in') {
        const list = Array.isArray(opVal) ? opVal : [];
        if (!actualValues.some((v) => list.some((lv) => valuesEqual(v, lv)))) return false;
      } else if (op === '$ne') {
        if (actualValues.length === 0) {
          if (opVal === null || opVal === undefined) return false;
        } else if (actualValues.some((v) => valuesEqual(v, opVal))) {
          return false;
        }
      } else if (op === '$gt' || op === '$gte' || op === '$lt' || op === '$lte') {
        const target = toComparable(opVal);
        const ok = actualValues.some((v) => {
          if (v == null) return false;
          const cv = toComparable(v);
          if (op === '$gt') return cv > target;
          if (op === '$gte') return cv >= target;
          if (op === '$lt') return cv < target;
          return cv <= target;
        });
        if (!ok) return false;
      } else {
        // Nested plain object equality
        if (!actualValues.some((v) => valuesEqual(v, expected))) return false;
      }
    }
    return true;
  }

  if (expected === null) {
    return actualValues.length === 0 || actualValues.every((v) => v === null || v === undefined);
  }
  return actualValues.some((v) => valuesEqual(v, expected));
};

const matchesFilter = (doc, filter = {}) => {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$or') {
      if (!Array.isArray(val) || !val.some((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === '$and') {
      if (!Array.isArray(val) || !val.every((sub) => matchesFilter(doc, sub))) return false;
    } else {
      const actuals = getPathValues(doc, key);
      if (!matchesCondition(actuals, val)) return false;
    }
  }
  return true;
};

const applyUpdate = (doc, update = {}, isInsert = false) => {
  const hasOps = Object.keys(update).some((k) => k.startsWith('$'));
  if (!hasOps) {
    Object.assign(doc, clone(update));
    return doc;
  }
  if (isInsert && update.$setOnInsert) {
    Object.assign(doc, clone(update.$setOnInsert));
  }
  if (update.$set) {
    Object.assign(doc, clone(update.$set));
  }
  return doc;
};

const applySelect = (doc, selectStr) => {
  if (!selectStr || !doc) return doc;
  const tokens = String(selectStr).trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return doc;
  const isExclusion = tokens.every((t) => t.startsWith('-'));
  if (isExclusion) {
    const out = clone(doc);
    for (const t of tokens) delete out[t.slice(1)];
    return out;
  }
  const out = { _id: doc._id };
  for (const t of tokens) {
    const clean = t.replace(/^\+/, '');
    if (doc[clean] !== undefined) out[clean] = clone(doc[clean]);
  }
  return out;
};

const hydrateDates = (obj) => {
  if (Array.isArray(obj)) return obj.map(hydrateDates);
  if (isPlainObject(obj)) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)) {
        out[k] = new Date(v);
      } else {
        out[k] = hydrateDates(v);
      }
    }
    return out;
  }
  return obj;
};

class LocalQuery {
  constructor(executor) {
    this._executor = executor;
    this._select = null;
    this._sort = null;
    this._lean = false;
  }

  select(s) {
    this._select = s;
    return this;
  }

  sort(s) {
    this._sort = s;
    return this;
  }

  lean() {
    this._lean = true;
    return this;
  }

  async exec() {
    return this._executor({ select: this._select, sort: this._sort, lean: this._lean });
  }

  then(resolve, reject) {
    return this.exec().then(resolve, reject);
  }

  catch(reject) {
    return this.exec().catch(reject);
  }
}

class LocalCollection {
  constructor(name, defaults = {}, methods = {}) {
    this.name = name;
    this.defaults = defaults;
    this.methods = methods;
    this.filePath = path.join(DATA_DIR, `${name}.json`);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(this.filePath)) {
      try {
        this.docs = hydrateDates(JSON.parse(fs.readFileSync(this.filePath, 'utf8')));
      } catch {
        this.docs = [];
      }
    } else {
      this.docs = [];
      this._persist();
    }
  }

  _persist() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.docs, null, 2), 'utf8');
  }

  _wrapDoc(raw, isLean, selectStr) {
    if (!raw) return null;
    const base = applySelect(clone(raw), selectStr);
    if (isLean) return base;

    const collection = this;
    const doc = base;

    Object.defineProperty(doc, 'save', {
      enumerable: false,
      value: async function () {
        const idx = collection.docs.findIndex((d) => String(d._id) === String(raw._id));
        const now = new Date();
        const updated = { ...clone(doc), updatedAt: now };
        if (idx >= 0) collection.docs[idx] = updated;
        else collection.docs.push(updated);
        collection._persist();
        return doc;
      },
    });

    for (const [mName, fn] of Object.entries(this.methods)) {
      Object.defineProperty(doc, mName, {
        enumerable: false,
        value: fn.bind(doc),
      });
    }
    return doc;
  }

  _makeDoc(input) {
    const now = new Date();
    const doc = {
      _id: input._id || crypto.randomBytes(12).toString('hex'),
      ...clone(this.defaults),
      ...clone(input),
      createdAt: input.createdAt || now,
      updatedAt: now,
    };
    return doc;
  }

  find(filter = {}) {
    return new LocalQuery(({ select, sort, lean }) => {
      let list = this.docs.filter((d) => matchesFilter(d, filter));
      if (sort && isPlainObject(sort)) {
        const entries = Object.entries(sort);
        list = [...list].sort((a, b) => {
          for (const [field, dir] of entries) {
            const va = toComparable(a[field] ?? '');
            const vb = toComparable(b[field] ?? '');
            if (va < vb) return dir >= 0 ? -1 : 1;
            if (va > vb) return dir >= 0 ? 1 : -1;
          }
          return 0;
        });
      }
      return list.map((d) => this._wrapDoc(d, lean, select));
    });
  }

  findOne(filter = {}) {
    return new LocalQuery(({ select, lean }) => {
      const found = this.docs.find((d) => matchesFilter(d, filter)) || null;
      return this._wrapDoc(found, lean, select);
    });
  }

  findById(id) {
    return this.findOne({ _id: String(id) });
  }

  async countDocuments(filter = {}) {
    return this.docs.filter((d) => matchesFilter(d, filter)).length;
  }

  async deleteOne(filter = {}) {
    const idx = this.docs.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) return { acknowledged: true, deletedCount: 0 };
    this.docs.splice(idx, 1);
    this._persist();
    return { acknowledged: true, deletedCount: 1 };
  }

  async create(input) {
    const doc = this._makeDoc(input);
    this.docs.push(doc);
    this._persist();
    return this._wrapDoc(doc, false, null);
  }

  findOneAndUpdate(filter, update, options = {}) {
    return new LocalQuery(({ select, lean }) => {
      const idx = this.docs.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) {
        if (!options.upsert) return null;
        const base = {};
        for (const [k, v] of Object.entries(filter)) {
          if (!k.startsWith('$') && !isPlainObject(v)) base[k] = v;
        }
        const inserted = this._makeDoc(applyUpdate(base, update, true));
        this.docs.push(inserted);
        this._persist();
        return this._wrapDoc(inserted, lean, select);
      }

      const before = clone(this.docs[idx]);
      applyUpdate(this.docs[idx], update, false);
      this.docs[idx].updatedAt = new Date();
      this._persist();
      return this._wrapDoc(options.new ? this.docs[idx] : before, lean, select);
    });
  }

  async updateMany(filter, update) {
    let modifiedCount = 0;
    const now = new Date();
    for (const doc of this.docs) {
      if (matchesFilter(doc, filter)) {
        applyUpdate(doc, update, false);
        doc.updatedAt = now;
        modifiedCount += 1;
      }
    }
    if (modifiedCount > 0) this._persist();
    return { acknowledged: true, modifiedCount };
  }

  async bulkWrite(ops = []) {
    let changed = 0;
    for (const op of ops) {
      if (op.updateOne) {
        const { filter, update, upsert } = op.updateOne;
        const idx = this.docs.findIndex((d) => matchesFilter(d, filter));
        if (idx === -1 && upsert) {
          const base = {};
          for (const [k, v] of Object.entries(filter)) {
            if (!k.startsWith('$') && !isPlainObject(v)) base[k] = v;
          }
          this.docs.push(this._makeDoc(applyUpdate(base, update, true)));
          changed += 1;
        } else if (idx >= 0 && update.$set) {
          applyUpdate(this.docs[idx], update, false);
          this.docs[idx].updatedAt = new Date();
          changed += 1;
        }
      }
    }
    if (changed > 0) this._persist();
    return { acknowledged: true, modifiedCount: changed };
  }
}

let usingLocalStore = false;
const storeInstances = new Map();

export const isUsingLocalStore = () => usingLocalStore;
export const enableLocalStore = () => {
  usingLocalStore = true;
};

const getLocalCollection = (name, defaults, methods) => {
  if (!storeInstances.has(name)) {
    storeInstances.set(name, new LocalCollection(name, defaults, methods));
  }
  return storeInstances.get(name);
};

// Returns a transparent proxy: delegates to Mongoose when MongoDB is connected,
// or to LocalCollection when local dev fallback is active.
export const createDualModel = (name, mongooseModel, defaults = {}, methods = {}) => {
  return new Proxy(mongooseModel, {
    get(target, prop) {
      if (usingLocalStore) {
        const col = getLocalCollection(name, defaults, methods);
        if (prop in col) {
          const val = col[prop];
          return typeof val === 'function' ? val.bind(col) : val;
        }
      }
      const val = target[prop];
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
};
