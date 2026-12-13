const config = require('../constants/companion.json');
const URL_ERROR = 'Use an HTTPS companion address. HTTP is allowed only on this computer.';
function companionURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error(URL_ERROR); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!['https:', 'http:'].includes(url.protocol) || (url.protocol === 'http:' && !loopback) || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) throw new Error(URL_ERROR);
  return new URL(config.rootPath, url).href;
}
const RUN_ROUTE = /^\/runs\/[a-f\d-]+(?:\/approvals\/[a-f\d-]+)?$/;
const PAIR_ROUTE = /^\/pair\/[a-f\d-]+$/;
const SESSION_ID = '[A-Za-z0-9][A-Za-z0-9_-]{0,63}';
const SESSION_DETAIL_ROUTE = new RegExp(`^/sessions/${SESSION_ID}$`);
const SESSION_EVENTS_ROUTE = new RegExp(`^/sessions/${SESSION_ID}/events$`);
const SESSION_MESSAGES_ROUTE = new RegExp(`^/sessions/${SESSION_ID}/messages$`);
const SESSION_STOP_ROUTE = new RegExp(`^/sessions/${SESSION_ID}/stop$`);
const SESSION_APPROVAL_ROUTE = new RegExp(`^/sessions/${SESSION_ID}/approvals/[a-f\\d-]{36}$`);
function companionTarget(value, method) {
  const url = new URL(value), root = companionURL(url.origin), path = url.pathname.slice(config.rootPath.length);
  if (!url.href.startsWith(root) || url.search && !/^\?after=\d+$/.test(url.search) || url.hash || url.username || url.password || !(['GET', 'POST', 'DELETE'].includes(method))) throw new Error(URL_ERROR);
  if (!(path === '/capabilities' && method === 'GET'
    || path === '/push' && method === 'GET'
    || path === '/push/register' && ['POST', 'DELETE'].includes(method)
    || path === '/sessions' && method === 'GET'
    || SESSION_DETAIL_ROUTE.test(path) && method === 'GET'
    || SESSION_EVENTS_ROUTE.test(path) && ['GET', 'DELETE'].includes(method)
    || SESSION_MESSAGES_ROUTE.test(path) && method === 'POST'
    || SESSION_STOP_ROUTE.test(path) && method === 'POST'
    || SESSION_APPROVAL_ROUTE.test(path) && method === 'POST'
    || path === '/runs' && method === 'POST'
    || path === '/pair' && method === 'POST'
    || path === '/pair/revoke' && method === 'POST'
    || path === '/calls/current' && method === 'GET'
    || path === '/calls/frame' && method === 'GET'
    || path === '/calls/reasons' && method === 'GET'
    || path === '/calls/cameras' && method === 'GET'
    || path === '/calls/signal' && ['GET', 'POST'].includes(method)
    || ['/calls/accept', '/calls/decline', '/calls/end', '/calls/source', '/calls/see', '/calls/act', '/calls/device'].includes(path) && method === 'POST'
    || PAIR_ROUTE.test(path) && method === 'GET'
    || RUN_ROUTE.test(path) && (path.includes('/approvals/') ? method === 'POST' : ['GET', 'DELETE'].includes(method)))) throw new Error(URL_ERROR);
  return url;
}
module.exports = { companionURL, companionTarget, URL_ERROR };
