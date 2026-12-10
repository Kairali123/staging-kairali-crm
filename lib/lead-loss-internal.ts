/**
 * Process-local marker for trusted server-side calls to /api/lead-loss
 * (e.g., scheduled email triggers and authenticated preview routes).
 * External HTTP requests can never appear in this WeakSet.
 */
const internalLeadLossRequests = new WeakSet<Request>()

export function createInternalLeadLossRequest(url: string): Request {
  const req = new Request(url)
  internalLeadLossRequests.add(req)
  return req
}

export function isInternalLeadLossRequest(req: Request): boolean {
  return internalLeadLossRequests.has(req)
}
