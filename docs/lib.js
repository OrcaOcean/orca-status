export const HISTORY_DAYS = 90

export const SERVICES = [
  {
    id: 'app',
    name: 'Web app',
    description: 'Opening Orca in your browser',
    urls: {
      production: 'https://app.withorca.com',
    },
  },
  {
    id: 'api',
    name: 'Server',
    description: 'Signing in, saving and sharing your data',
    urls: {
      production: 'https://api.withorca.com',
    },
  },
  {
    id: 'email',
    name: 'Email import',
    description: 'Sending files to Orca by email',
    urls: {
      production: 'https://imap.withorca.com',
    },
  },
]

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const probeOnce = async (baseUrl, timeoutMs) => {
  const startedAt = performance.now()
  try {
    const response = await fetch(`${baseUrl}/version.json`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const version = await response.json()
    return { ok: true, ms: Math.round(performance.now() - startedAt), version }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

// A single failed request is usually a network blip, so a service only counts as down after every attempt failed.
export const probe = async (baseUrl, { attempts = 2, retryDelayMs = 2000, timeoutMs = 10000 } = {}) => {
  let result = await probeOnce(baseUrl, timeoutMs)
  for (let attempt = 1; attempt < attempts && !result.ok; attempt++) {
    await wait(retryDelayMs)
    result = await probeOnce(baseUrl, timeoutMs)
  }
  return result
}

export const dayKey = (date) => date.toISOString().slice(0, 10)

export const lastDayKeys = (count, now = new Date()) =>
  Array.from({ length: count }, (_, index) => {
    const day = new Date(now)
    day.setUTCDate(day.getUTCDate() - (count - 1 - index))
    return dayKey(day)
  })

// A day entry is [checks, failedChecks, checksFailedDuringMaintenance]. Days recorded before maintenance was
// supported have no third value.
export const dayStatus = (entry) => {
  if (!entry || entry[0] === 0) {
    return 'none'
  }
  const [checks, failed, maintenance = 0] = entry
  if (failed > 0) {
    return failed / (checks - maintenance) <= 0.05 ? 'minor' : 'major'
  }
  return maintenance > 0 ? 'maintenance' : 'ok'
}

const SERVICE_IDS = SERVICES.map((service) => service.id)
const ZONED_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/

const parseTime = (value, name) => {
  if (typeof value !== 'string' || !ZONED_TIME.test(value) || Number.isNaN(new Date(value).getTime())) {
    throw new Error(`${name} must be a time with its offset, such as "2026-12-10T19:00:00+01:00", not ${JSON.stringify(value)}`)
  }
  return new Date(value)
}

// Throws on the first invalid window, so a mistake in maintenance.json fails its check instead of hiding the window.
export const parseMaintenance = (windows) => {
  if (!Array.isArray(windows)) {
    throw new Error('maintenance.json must contain a list')
  }
  return windows.map((window, index) => {
    const name = `Maintenance ${index + 1}`
    const start = parseTime(window?.start, `${name}: start`)
    const end = parseTime(window?.end, `${name}: end`)
    if (end <= start) {
      throw new Error(`${name}: end must be after start`)
    }
    const services = window.services ?? SERVICE_IDS
    if (!Array.isArray(services) || services.length === 0 || services.some((id) => !SERVICE_IDS.includes(id))) {
      throw new Error(`${name}: services must list some of ${SERVICE_IDS.join(', ')}, or be left out for all of them`)
    }
    if (typeof window.description !== 'string' || window.description.trim() === '') {
      throw new Error(`${name}: description must say what changes for the users`)
    }
    return { start, end, services, description: window.description }
  })
}

export const maintenanceOf = (windows, serviceId, at) =>
  windows.find((window) => window.services.includes(serviceId) && window.start <= at && at < window.end)

export const browserReleaseKey = (name, version) => `${name} ${version}`
