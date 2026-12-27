import { runV1 } from './v1/main.ts'
import { V1StartupError } from './v1/database.ts'
import { createScrubber } from './v1/logs.ts'

const commands = ['serve-v1', 'setup-v1', 'migrate-v1', 'recover-owner-v1', 'invalidate-restored-access-v1'] as const
const command = commands.find(name => name === process.argv[2])
if (!command) {
  console.error('Use one of: ' + commands.join(', ') + '.')
  process.exitCode = 1
} else {
  try {
    await runV1(command, process.env)
  } catch (error) {
    const message = error instanceof V1StartupError ? error.message
      : (error as { code?: string }).code === '28P01' ? 'The database refused Haku’s password. If the secrets folder was replaced, put back your copy of it.'
      : 'Check the Haku v1 configuration and database access.'
    console.error(message)
    // The cause, which the advice above can only guess at. The serving process has it in its own log.
    if (!(error instanceof V1StartupError) && error instanceof Error && command !== 'serve-v1') console.error(createScrubber([])(error.message))
    process.exitCode = 1
  }
}
