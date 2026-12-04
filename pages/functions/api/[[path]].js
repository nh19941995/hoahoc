import { api } from '../../../backend/worker.mjs';

// Pages and the existing Worker share the same authentication and D1 backups.
export function onRequest({ request, env }) {
  return api(request, env);
}
