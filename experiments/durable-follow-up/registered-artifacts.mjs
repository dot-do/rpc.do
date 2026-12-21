import { isDeepStrictEqual } from 'node:util'

// Local fixture admission only. Registration belongs to the receiver and is
// never exposed on RPC. This is not authentication, signing, or proof of origin.
export function createRegisteredArtifacts(registrations) {
  const authorized = new Map()
  for (const { owner, profile, artifact, run } of registrations) {
    if (authorized.has(owner) || artifact?.format !== profile || typeof run !== 'function') {
      throw Error('invalid artifact registration')
    }
    authorized.set(owner, { profile, artifact: structuredClone(artifact), run })
  }
  return {
    run(owner, profile, submitted) {
      const registration = authorized.get(owner)
      if (!registration || registration.profile !== profile) throw Error('unregistered artifact owner or profile')
      if (!isDeepStrictEqual(submitted, registration.artifact)) throw Error('artifact differs from receiver registration')
      return registration.run(structuredClone(registration.artifact))
    },
  }
}
