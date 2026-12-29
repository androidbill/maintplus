// Firebase's sign-in service sometimes times out (auth/internal-error: DB_TIMEOUT).
// Retry, and allow for the change having been saved even though the reply was an error.

export interface PasswordSteps {
  /** Proves the person knows this password. */
  verify: (password: string) => Promise<unknown>
  update: (password: string) => Promise<unknown>
  wait?: (ms: number) => Promise<unknown>
}

const TEMPORARY = ['auth/internal-error', 'auth/network-request-failed']
const temporary = (error: unknown) => TEMPORARY.includes((error as { code?: string }).code ?? '')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function retry(action: () => Promise<unknown>, wait: (ms: number) => Promise<unknown>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action()
    } catch (error) {
      if (attempt === 3 || !temporary(error)) throw error
      await wait(attempt * 1500)
    }
  }
}

export async function changePassword(current: string, next: string, { verify, update, wait = sleep }: PasswordSteps) {
  // Did an earlier attempt already save the new password?
  const alreadyChanged = () => verify(next).then(() => true, () => false)
  try {
    await retry(() => verify(current), wait)
  } catch (error) {
    if (await alreadyChanged()) return
    throw error
  }
  try {
    await retry(() => update(next), wait)
  } catch (error) {
    if (await alreadyChanged()) return
    throw error
  }
}
