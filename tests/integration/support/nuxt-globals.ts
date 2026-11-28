/**
 * The route modules are written for Nitro, where `defineEventHandler` and friends
 * are auto-imported globals. Vitest has no Nitro transform, so the harness
 * installs the same functions from the `h3` package before importing any route.
 * Only the names the routes actually use are installed — anything else would hide
 * an accidental dependency on a Nitro-only global.
 */
import {
  defineEventHandler,
  deleteCookie,
  getCookie,
  getQuery,
  getRouterParam,
  setCookie,
  setResponseHeader,
  setResponseStatus,
} from 'h3'

const globals = globalThis as Record<string, unknown>
globals.defineEventHandler ??= defineEventHandler
globals.getQuery ??= getQuery
globals.getRouterParam ??= getRouterParam
globals.setResponseStatus ??= setResponseStatus
globals.setResponseHeader ??= setResponseHeader
// Cookie helpers are auto-imported in Nitro; the deletion re-auth routes use them.
globals.getCookie ??= getCookie
globals.setCookie ??= setCookie
globals.deleteCookie ??= deleteCookie
