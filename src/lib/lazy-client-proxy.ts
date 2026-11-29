/**
 * Lazily loads an async client without turning `client.model` into a Promise.
 * Model methods and root `$` methods load on invocation, not property access.
 */
export function createLazyClientProxy<T extends object>(load: () => Promise<T>): T {
  let clientPromise: Promise<T> | null = null;
  const modelProxies = new Map<PropertyKey, object>();

  function getClient(): Promise<T> {
    if (!clientPromise) {
      clientPromise = load().catch((error: unknown) => {
        clientPromise = null;
        throw error;
      });
    }
    return clientPromise;
  }

  function method(owner: () => Promise<unknown>, property: PropertyKey) {
    return async (...args: unknown[]) => {
      const target = await owner();
      if ((typeof target !== "object" && typeof target !== "function") || target === null) {
        throw new TypeError("Lazy client target is not an object");
      }
      const member = Reflect.get(target, property) as unknown;
      if (typeof member !== "function") {
        throw new TypeError(`Client member ${String(property)} is not callable`);
      }
      return Reflect.apply(member, target, args) as unknown;
    };
  }

  /**
   * Array-form transactions are not supported by this proxy.
   *
   * Prisma's `prisma.$transaction([...])` needs PrismaPromise values, but
   * every model call here returns a plain Promise — the query has already run
   * by the time the array is assembled, so the writes would silently happen
   * outside the transaction. The callback form hands the caller a real
   * TransactionClient, so it is the only correct shape through this proxy.
   */
  function transaction(...args: unknown[]) {
    const [body] = args;
    if (Array.isArray(body)) {
      return Promise.reject(
        new TypeError(
          "This Prisma client cannot run an array transaction: the queries would run outside it. " +
            "Use prisma.$transaction(async (tx) => { ... }) instead.",
        ),
      );
    }
    return method(getClient, "$transaction")(...args);
  }

  function getModelProxy(property: PropertyKey): object {
    const cached = modelProxies.get(property);
    if (cached) return cached;
    const model = new Proxy({}, {
      get(_target, memberProperty) {
        if (memberProperty === "then") return undefined;
        return method(
          async () => Reflect.get(await getClient(), property) as unknown,
          memberProperty,
        );
      },
    });
    modelProxies.set(property, model);
    return model;
  }

  return new Proxy({} as T, {
    get(_target, property) {
      // Prevent `await proxy` and Node inspection from treating it as thenable.
      if (property === "then") return undefined;
      if (typeof property === "symbol") return undefined;
      if (property === "$transaction") return transaction;
      if (property.startsWith("$")) return method(getClient, property);
      return getModelProxy(property);
    },
  });
}
