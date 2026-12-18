export class SessionStateUnavailable extends Error {
}
/** Read durable request evidence separately from process-local warm state. */
export async function readWscSessionState(services, warmNamesFor, sessionId, signal) {
    const query = services.get('sessionQuery');
    if (!query)
        throw new SessionStateUnavailable('dsh-wsc: session query service is unavailable');
    const id = sessionId;
    let observed;
    try {
        observed = await query.inspectSession(id, session => {
            const header = session.requestHeader();
            return { directNames: header?.tools?.map(tool => tool.name) ?? [], hasHeader: header !== undefined, asOfSeq: Number(session.seq) };
        }, signal);
    }
    catch (error) {
        if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND')
            return undefined;
        throw error;
    }
    signal.throwIfAborted();
    const agents = services.get('agents');
    const live = agents?.get(id);
    return {
        sessionId,
        request: { status: observed.hasHeader ? 'observed' : 'not-sent', directNames: observed.directNames, asOfSeq: observed.asOfSeq },
        warm: live === undefined ? { status: 'unavailable', names: [] } : { status: 'observed', names: [...warmNamesFor(live)] },
        sdk: { status: 'unavailable' },
    };
}
//# sourceMappingURL=session-state.js.map