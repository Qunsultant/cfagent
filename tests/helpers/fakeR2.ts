// @vitest-environment node
/**
 * Shared in-memory R2Bucket stand-in (test-only).
 *
 * Extracted from tests/blob_store_1777.test.ts (#1777): one fake
 * bucket, one home — new R2-backed tests import this instead of
 * defining their own. `put`/`get`/`delete`/`list` behave like the
 * real binding closely enough for the BlobStore port: `get` returns
 * an object with `arrayBuffer()` / `text()` plus `httpMetadata` /
 * `customMetadata`, and a missing key reads as null. The returned
 * `objects` map and `puts` log let tests inspect what landed.
 */

interface FakeObject {
  bytes: Uint8Array;
  contentType?: string;
  customMetadata?: Record<string, string>;
}

export function makeFakeR2Bucket() {
  const objects = new Map<string, FakeObject>();
  const puts: Array<{ key: string; options?: unknown }> = [];
  return {
    objects,
    puts,
    async put(key: string, value: Uint8Array | string, options?: Record<string, unknown>) {
      const bytes =
        typeof value === "string" ? new TextEncoder().encode(value) : value;
      objects.set(key, {
        bytes,
        contentType: (options?.httpMetadata as { contentType?: string } | undefined)
          ?.contentType,
        customMetadata: options?.customMetadata as Record<string, string> | undefined,
      });
      puts.push({ key, options });
    },
    async get(key: string) {
      const obj = objects.get(key);
      if (!obj) return null;
      return {
        async arrayBuffer() {
          return obj.bytes.buffer.slice(
            obj.bytes.byteOffset,
            obj.bytes.byteOffset + obj.bytes.byteLength
          ) as ArrayBuffer;
        },
        async text() {
          return new TextDecoder().decode(obj.bytes);
        },
        httpMetadata: obj.contentType ? { contentType: obj.contentType } : {},
        customMetadata: obj.customMetadata ?? {},
      };
    },
    async delete(key: string) {
      objects.delete(key);
    },
    async list(options?: { prefix?: string; cursor?: string; limit?: number }) {
      const keys = [...objects.keys()]
        .filter((k) => !options?.prefix || k.startsWith(options.prefix))
        .sort();
      const start = options?.cursor ? Number(options.cursor) : 0;
      const limit = options?.limit ?? 1000;
      const page = keys.slice(start, start + limit);
      return {
        objects: page.map((key) => ({ key })),
        truncated: start + limit < keys.length,
        cursor: start + limit < keys.length ? String(start + limit) : undefined,
      };
    },
  };
}

export type FakeR2Bucket = ReturnType<typeof makeFakeR2Bucket>;
