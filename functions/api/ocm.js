/**
 * EletroRota BR — Cloudflare Pages Function (/api/ocm)
 * Proxy seguro para a API do Open Charge Map.
 * Mantém a API Key protegida no servidor via secret env.OCM_API_KEY (RNF-06).
 */
const ALLOWED_ORIGINS = new Set([
  'https://eletrorota-br.pages.dev',
  'https://foxtz-hub.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080'
]);

const ALLOWED_PARAMS = [
  'output',
  'countrycode',
  'latitude',
  'longitude',
  'distance',
  'distanceunit',
  'maxresults',
  'compact',
  'verbose'
];

export async function onRequest(context) {
  const { request, env } = context;
  const origin = request.headers.get('Origin') || '';
  const isAllowedOrigin = ALLOWED_ORIGINS.has(origin);

  const corsHeaders = {
    'Access-Control-Allow-Origin': isAllowedOrigin ? origin : 'https://eletrorota-br.pages.dev',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  if (origin && !isAllowedOrigin) {
    return new Response(JSON.stringify({ error: 'Forbidden Origin' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  if (!env || !env.OCM_API_KEY) {
    return new Response(JSON.stringify({ error: 'OCM_API_KEY não configurada no ambiente.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  const incomingUrl = new URL(request.url);
  const ocmUrl = new URL('https://api.openchargemap.io/v3/poi/');

  for (const param of ALLOWED_PARAMS) {
    const val = incomingUrl.searchParams.get(param);
    if (val !== null) {
      ocmUrl.searchParams.set(param, val);
    }
  }

  ocmUrl.searchParams.set('key', env.OCM_API_KEY);

  try {
    const upstream = await fetch(ocmUrl.toString(), {
      headers: { Accept: 'application/json' }
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300'
      }
    });
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Falha ao consultar Open Charge Map.' }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}
