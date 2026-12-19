/** Cordis host plugin for dsh-usage-query. */

import z from '@deepseek-ai/schemastery'

import { API_PREFIX, PACKAGE_NAME } from './config.js'
import { createQuotaPulse, createRequestHandler } from './service.js'

export const name = 'usage-query'
export const inject = ['webServer']

/**
 * A volatile, unprojected root: settings writes update the live config reference
 * without remounting the HTTP routes, and hand-edited/unknown fields survive.
 * Validation lives in the settings API and in the lenient read normalizer.
 */
export const Config = z.any().volatile()

export function apply(ctx, config) {
  const service = createQuotaPulse(ctx, { config })
  const handler = createRequestHandler(service)
  ctx.effect(() => {
    const removeRoute = ctx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      auth: 'required',
      handler,
    })
    return () => {
      removeRoute()
      service.dispose()
    }
  }, `${PACKAGE_NAME}: authenticated usage API`)
}
