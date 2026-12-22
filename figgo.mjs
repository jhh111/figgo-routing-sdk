// Node 22+. Pass the same request ID on retries, including after timeouts.
export async function optimize(plan, requestId, key = process.env.FIGGO_KEY) {
  if (!key || typeof requestId !== 'string' || !/^[\w.:-]{1,96}$/.test(requestId ?? ''))
    throw Error('Supply FIGGO_KEY and request ID');
  const response = await fetch('https://routing.figgoapp.com/api/routing/v1/optimize', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + key,
      'Idempotency-Key': requestId,
    },
    body: JSON.stringify(plan),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw Object.assign(Error(data?.message || 'Routing request failed'), {
      status: response.status,
      retryAfter: response.headers.get('retry-after'),
    });
  }
  return response.json();
}
