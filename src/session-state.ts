import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { WscSessionState } from './gateway.ts'

export class SessionStateUnavailable extends Error {}

/** Read durable request evidence separately from process-local warm state. */
export async function readWscSessionState(
  services: { get(name: string): unknown },
  warmNamesFor: (agent: Agent) => readonly string[],
  sessionId: string,
  signal: AbortSignal,
): Promise<WscSessionState | undefined> {
  const query = services.get('sessionQuery') as {
    inspectSession<T>(id: SessionId, read: (session: Session) => T, signal?: AbortSignal): Promise<T>
  } | undefined
  if (!query) throw new SessionStateUnavailable('dsh-wsc: session query service is unavailable')
  const id = sessionId as SessionId
  let observed: { directNames: string[]; hasHeader: boolean; asOfSeq: number }
  try {
    observed = await query.inspectSession(id, session => {
      const header = session.requestHeader()
      return { directNames: header?.tools?.map(tool => tool.name) ?? [], hasHeader: header !== undefined, asOfSeq: Number(session.seq) }
    }, signal)
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return undefined
    throw error
  }
  signal.throwIfAborted()
  const agents = services.get('agents') as { get(id: SessionId): Agent | undefined } | undefined
  const live = agents?.get(id)
  return {
    sessionId,
    request: { status: observed.hasHeader ? 'observed' : 'not-sent', directNames: observed.directNames, asOfSeq: observed.asOfSeq },
    warm: live === undefined ? { status: 'unavailable', names: [] } : { status: 'observed', names: [...warmNamesFor(live)] },
    sdk: { status: 'unavailable' },
  }
}
