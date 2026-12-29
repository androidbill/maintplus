import { describe, expect, it } from 'vitest'
import { changePassword } from '../src/lib/password'

const fail = (code: string) => Object.assign(new Error(code), { code })
const wait = async () => {}

/** A fake sign-in service whose next few updates time out. */
function service({ timeouts = 0, savesAnyway = false } = {}) {
  let stored = 'temp-pass'
  let updates = 0
  return {
    get stored() { return stored },
    get updates() { return updates },
    steps: {
      wait,
      verify: async (p: string) => { if (p !== stored) throw fail('auth/wrong-password') },
      update: async (p: string) => {
        updates++
        if (timeouts-- > 0) {
          if (savesAnyway) stored = p
          throw fail('auth/internal-error')
        }
        stored = p
      },
    },
  }
}

describe('changing a password', () => {
  it('retries a timeout', async () => {
    const s = service({ timeouts: 2 })
    await changePassword('temp-pass', 'new-pass', s.steps)
    expect(s.stored).toBe('new-pass')
    expect(s.updates).toBe(3)
  })
  it('notices a change that was saved despite the error', async () => {
    const s = service({ timeouts: 3, savesAnyway: true })
    await changePassword('temp-pass', 'new-pass', s.steps)
    await changePassword('temp-pass', 'new-pass', s.steps)
  })
  it('still reports a real failure or a wrong password', async () => {
    await expect(changePassword('temp-pass', 'new-pass', service({ timeouts: 9 }).steps)).rejects.toThrow('internal-error')
    await expect(changePassword('guess', 'new-pass', service().steps)).rejects.toThrow('wrong-password')
  })
})
