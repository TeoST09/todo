import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createApp } from '@/app'
import { loadAppConfig } from '@/config/env'
import { closePool } from '@/db/pool'
import { attachSocketServer } from '@/realtime/socketServer'

const startServer = (): void => {
  const config = loadAppConfig()
  const uploadAbsoluteDir = path.resolve(process.cwd(), config.uploadDir)
  fs.mkdirSync(uploadAbsoluteDir, { recursive: true })

  const app = createApp(config)
  const httpServer = http.createServer(app)
  const realtimeHub = attachSocketServer(httpServer, { config })

  httpServer.listen(config.port, () => {
    console.info(`[server] Servicio activo en puerto ${config.port} (${config.appEnv})`)
  })

  const gracefulShutdown = async (): Promise<void> => {
    await realtimeHub.close()
    httpServer.close(async () => {
      await closePool()
      process.exit(0)
    })
  }

  process.on('SIGINT', () => {
    void gracefulShutdown()
  })

  process.on('SIGTERM', () => {
    void gracefulShutdown()
  })
}

startServer()
