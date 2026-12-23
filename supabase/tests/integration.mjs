import { spawnSync } from 'node:child_process'
import { account, connect, browserConfig } from './local.mjs'

const db = await connect()
const credentials = await account(db, 'owner').finally(() => db.end())
const result = spawnSync('playwright', ['test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ...browserConfig,
    MT02_EMAIL: credentials.email,
    MT02_PASSWORD: credentials.password,
  },
})
process.exitCode = result.status ?? 1
