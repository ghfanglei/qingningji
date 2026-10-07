function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryCloudDatabase() {
  const collections = new Map();
  const records = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };

  function query(name, filters = {}, offset = 0, pageSize = Infinity) {
    return {
      where(nextFilters) { return query(name, { ...filters, ...nextFilters }, offset, pageSize); },
      skip(nextOffset) { return query(name, filters, nextOffset, pageSize); },
      limit(nextPageSize) { return query(name, filters, offset, nextPageSize); },
      async get() {
        const data = [...records(name).values()]
          .filter((item) => Object.entries(filters).every(([key, value]) => item[key] === value))
          .slice(offset, offset + pageSize)
          .map(clone);
        return { data };
      },
    };
  }

  function collection(name) {
    return {
      where(filters) { return query(name, filters); },
      doc(id) {
        return {
          async get() { return { data: clone(records(name).get(id)) }; },
          async set({ data }) { records(name).set(id, { ...clone(data), _id: id }); return { stats: { created: 1, updated: 0 } }; },
          async update({ data }) {
            if (Object.hasOwn(data, '_id')) throw new Error('不能更新_id的值');
            const current = records(name).get(id);
            if (!current) return { stats: { updated: 0 } };
            records(name).set(id, { ...current, ...clone(data), _id: id });
            return { stats: { updated: 1 } };
          },
          async remove() { return { stats: { removed: records(name).delete(id) ? 1 : 0 } }; },
        };
      },
    };
  }

  return {
    collection,
    async runTransaction(callback) {
      const snapshot = new Map([...collections].map(([name, items]) => [name, new Map([...items].map(([key, value]) => [key, clone(value)]))]));
      try { return await callback({ collection }); }
      catch (error) {
        collections.clear();
        for (const [name, items] of snapshot) collections.set(name, items);
        throw error;
      }
    },
  };
}
