import { binding } from '../../src/index.ts'
import { contacts, type Directory } from './values.ts'

const calls: string[] = []
const directory: Directory = {
  snapshot: {
    registrar(host) {
      calls.push(host)
      return host === 'orbit.test' ? 'Mission Control Domains' : null
    },
  },
}

const read = contacts(binding(directory))
const customer = read({ email: 'comet@Orbit.test' })
const teammate = read({ email: 'nova@orbit.test' })
const raw = await customer.email

console.log('Flight manifest', JSON.stringify(customer))
console.log(`Email → ${customer.email} → ${customer.email.domain} · ${calls.length} calls`)
console.log('Strict equality with source string · wrapper', Object.is(customer.email, raw), '· awaited', raw === 'comet@Orbit.test')
const [first, second] = await Promise.all([customer.email.domain.registrar, teammate.email.domain.registrar])
console.log('Two crew members →', first, '/', second, '· calls', JSON.stringify(calls))
console.log('Again →', await customer.email.domain.registrar, '· calls', JSON.stringify(calls))
console.log('Unknown host →', await read({ email: 'probe@void.test' }).email.domain.registrar, '· calls', JSON.stringify(calls))
