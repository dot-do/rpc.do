// OrdinaryGet already has a resolved own/inherited descriptor. Missing
// accessor and data slots return their values without a callable invocation.
export function readResolvedOwnedDescriptor(descriptor, receiver, key, invokeGetter) {
  return descriptor?.kind==='accessor' ?
    descriptor.getter ? invokeGetter(descriptor.holder,receiver,String(key),descriptor.getter) : undefined : descriptor?.value
}
