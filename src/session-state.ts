import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { WscSessionState } from './gateway.ts'

export class SessionStateUnavailable extends Error {}

/** A Session observation lease from the 0.3 session-query service. */
export interface SessionObservationLike {
  readonly header: { readonly cwd?: unknown; readonly agentPreset?: unknown }
  [Symbol.dispose]?: () => void
}

/** The Session-query surface the skill context needs. */
export interface SessionObservationQuery {
  observeSession?: (id: SessionId, options: { projectionMode?: 'none'; signal?: AbortSignal }) => Promise<SessionObservationLike>
}

/**
 * Read only the skill Session context's header metadata and release the
 * observation lease on every path.
 * @param query - the host session-query service, when mounted.
 * @param sessionId - the requested Session identity.
 * @param signal - caller cancellation.
 * @returns the Session's cwd and Agent Preset, or undefined for a missing Session.
 */
export async function readSkillSessionContext(
  query: SessionObservationQuery | undefined,
  sessionId: string,
  signal: AbortSignal,
): Promise<{ cwd?: string; agentPreset?: string } | undefined> {
  if (query?.observeSession === undefined) return undefined
  try {
    const observation = await query.observeSession(sessionId as SessionId, { projectionMode: 'none', signal })
    try {
      const header = observation.header
      return {
        ...(typeof header.cwd === 'string' ? { cwd: header.cwd } : {}),
        ...(typeof header.agentPreset === 'string' ? { agentPreset: header.agentPreset } : {}),
      }
    } finally {
      observation[Symbol.dispose]?.()
    }
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return undefined
    throw error
  }
}

interface DurableHeaderEvent {
  readonly type: string
  readonly seq: number
  readonly data?: {
    readonly header?: {
      readonly tools?: readonly { readonly name?: unknown }[]
    }
  }
}

interface SessionQueryLike {
  readSession(id: SessionId): Promise<{ readonly events: readonly DurableHeaderEvent[] }>
}

/** Read durable request evidence separately from process-local warm state. */
export async function readWscSessionState(
  services: { get(name: string): unknown },
  warmNamesFor: (agent: Agent) => readonly string[],
  sessionId: string,
  signal: AbortSignal,
): Promise<WscSessionState | undefined> {
  const query = services.get('sessionQuery') as SessionQueryLike | undefined
  if (!query) throw new SessionStateUnavailable('dsh-wsc: session query service is unavailable')
  const id = sessionId as SessionId
  signal.throwIfAborted()
  let snapshot: { readonly events: readonly DurableHeaderEvent[] }
  try {
    snapshot = await query.readSession(id)
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return undefined
    throw error
  }
  signal.throwIfAborted()
  let request: DurableHeaderEvent | undefined
  for (let index = snapshot.events.length - 1; index >= 0; index -= 1) {
    const event = snapshot.events[index]
    if (event?.type === 'request/header') {
      request = event
      break
    }
  }
  const tools = request?.data?.header?.tools ?? []
  const directNames = tools.flatMap(tool => typeof tool.name === 'string' ? [tool.name] : [])
  const last = snapshot.events[snapshot.events.length - 1]
  const asOfSeq = last === undefined ? 0 : last.seq + 1
  const agents = services.get('agents') as { get(id: SessionId): Agent | undefined } | undefined
  const live = agents?.get(id)
  return {
    sessionId,
    request: { status: request === undefined ? 'not-sent' : 'observed', directNames, asOfSeq },
    warm: live === undefined ? { status: 'unavailable', names: [] } : { status: 'observed', names: [...warmNamesFor(live)] },
    sdk: { status: 'unavailable' },
  }
}
