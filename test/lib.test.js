import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { describe, it } from 'node:test'
import { dayKey, dayStatus, lastDayKeys, maintenanceOf, parseMaintenance, probe } from '../docs/lib.js'

describe('dayStatus', () => {
  it('has no status for a day without checks', () => {
    assert.equal(dayStatus(undefined), 'none')
    assert.equal(dayStatus([0, 0]), 'none')
  })

  it('is ok when every check passed', () => {
    assert.equal(dayStatus([144, 0]), 'ok')
  })

  it('is a minor disruption up to 5% failed checks, and a major one above', () => {
    assert.equal(dayStatus([100, 5]), 'minor')
    assert.equal(dayStatus([100, 6]), 'major')
  })

  it('leaves checks failed during maintenance out of the failure rate', () => {
    assert.equal(dayStatus([100, 0, 30]), 'maintenance')
    assert.equal(dayStatus([100, 5, 10]), 'major')
  })
})

describe('day keys', () => {
  it('uses the UTC date', () => {
    assert.equal(dayKey(new Date('2026-12-10T23:30:00-02:00')), '2026-12-11')
  })

  it('lists the last days up to today, oldest first', () => {
    assert.deepEqual(lastDayKeys(3, new Date('2026-03-01T10:00:00Z')), ['2026-02-27', '2026-02-28', '2026-03-01'])
  })
})

describe('parseMaintenance', () => {
  it('reads a window for some services', () => {
    const [window] = parseMaintenance([
      { start: '2026-12-12T09:00:00Z', end: '2026-12-12T11:00:00Z', services: ['api'], description: 'Upgrade' },
    ])

    assert.deepEqual(window, {
      start: new Date('2026-12-12T09:00:00Z'),
      end: new Date('2026-12-12T11:00:00Z'),
      services: ['api'],
      description: 'Upgrade',
    })
  })

  it('applies a window without services to all of them', () => {
    const [window] = parseMaintenance([{ start: '2026-12-12T09:00Z', end: '2026-12-12T11:00Z', description: 'Upgrade' }])

    assert.deepEqual(window.services, ['app', 'api'])
  })

  it('rejects a schedule that is not a list', () => {
    assert.throws(() => parseMaintenance({}), /must contain a list/)
  })

  it('rejects a time that is not in UTC', () => {
    assert.throws(
      () => parseMaintenance([{ start: '2026-12-12T10:00:00+01:00', end: '2026-12-12T11:00:00Z', description: 'Upgrade' }]),
      /Maintenance 1: start must be a UTC time/,
    )
  })

  it('rejects a window that ends before it starts', () => {
    assert.throws(
      () => parseMaintenance([{ start: '2026-12-12T11:00:00Z', end: '2026-12-12T09:00:00Z', description: 'Upgrade' }]),
      /end must be after start/,
    )
  })

  it('rejects an unknown or empty list of services', () => {
    const window = { start: '2026-12-12T09:00:00Z', end: '2026-12-12T11:00:00Z', description: 'Upgrade' }

    assert.throws(() => parseMaintenance([{ ...window, services: ['email'] }]), /services must list some of app, api/)
    assert.throws(() => parseMaintenance([{ ...window, services: [] }]), /services must list some of app, api/)
  })

  it('rejects a window without a description', () => {
    assert.throws(
      () => parseMaintenance([{ start: '2026-12-12T09:00:00Z', end: '2026-12-12T11:00:00Z', description: ' ' }]),
      /description must say what changes for the users/,
    )
  })
})

describe('maintenanceOf', () => {
  it('finds the window a service is in, with the end excluded', () => {
    const windows = parseMaintenance([
      { start: '2026-12-12T09:00:00Z', end: '2026-12-12T11:00:00Z', services: ['api'], description: 'Upgrade' },
    ])

    assert.equal(maintenanceOf(windows, 'api', new Date('2026-12-12T09:00:00Z')), windows[0])
    assert.equal(maintenanceOf(windows, 'api', new Date('2026-12-12T11:00:00Z')), undefined)
    assert.equal(maintenanceOf(windows, 'app', new Date('2026-12-12T10:00:00Z')), undefined)
  })
})

describe('probe', () => {
  it("reports a service that answers, with its version", async (t) => {
    const server = createServer((request, response) => {
      response.writeHead(request.url === '/version.json' ? 200 : 404).end('{"workflowId":"release-1"}')
    }).listen(0)
    t.after(() => server.close())
    await once(server, 'listening')

    const result = await probe(`http://localhost:${server.address().port}`)

    assert.equal(result.ok, true)
    assert.deepEqual(result.version, { workflowId: 'release-1' })
  })

  it('reports a service that answers with an error as down', async (t) => {
    const server = createServer((_request, response) => response.writeHead(503).end()).listen(0)
    t.after(() => server.close())
    await once(server, 'listening')

    const result = await probe(`http://localhost:${server.address().port}`, { retryDelayMs: 0 })

    assert.deepEqual(result, { ok: false, reason: 'HTTP 503' })
  })

  it('retries a failed request before reporting the service as down', async (t) => {
    let requests = 0
    const server = createServer((_request, response) => {
      requests++
      response.writeHead(requests === 1 ? 502 : 200).end('{}')
    }).listen(0)
    t.after(() => server.close())
    await once(server, 'listening')

    const result = await probe(`http://localhost:${server.address().port}`, { retryDelayMs: 0 })

    assert.equal(result.ok, true)
    assert.equal(requests, 2)
  })

  it('reports a service that takes too long to answer as down', async (t) => {
    const server = createServer(() => {}).listen(0)
    t.after(() => {
      server.closeAllConnections()
      server.close()
    })
    await once(server, 'listening')

    const result = await probe(`http://localhost:${server.address().port}`, { attempts: 1, timeoutMs: 50 })

    assert.equal(result.ok, false)
  })
})
