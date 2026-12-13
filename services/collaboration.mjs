/* Optional trusted-service collaboration boundary. Not a network endpoint. */
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA = /^[a-f0-9]{64}$/;
const roles = new Set(['viewer', 'contributor', 'reviewer', 'administrator']);
const writers = new Set(['contributor', 'administrator']);
const validId = value => typeof value === 'string' && ID.test(value);
const validSha = value => typeof value === 'string' && SHA.test(value);
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
const deny = () => fail('ACCESS_DENIED', 'Project access denied');
const copy = value => structuredClone(value);

export function createCollaborationService({enabled = false, authenticate, projects = []} = {}) {
  if (enabled === false) return null;
  if (enabled !== true || typeof authenticate !== 'function' || !Array.isArray(projects))
    throw Error('Explicit collaboration configuration required');
  const registry = new Map(), stores = new Set();
  for (const {id, store, members} of projects) {
    if (!validId(id) || registry.has(id) || stores.has(store) ||
        typeof store?.read !== 'function' || typeof store?.save !== 'function' ||
        !Array.isArray(members)) throw Error('Invalid collaboration project configuration');
    const membership = new Map();
    for (const {subject, role} of members) {
      if (!validId(subject) || !roles.has(role) || membership.has(subject))
        throw Error('Invalid collaboration membership');
      membership.set(subject, role);
    }
    if (![...membership.values()].includes('administrator')) throw Error('Project administrator required');
    stores.add(store);
    registry.set(id, {store, membership, tail: Promise.resolve()});
  }

  // Every operation reauthenticates and resolves membership inside the same
  // project queue as revocation and saves. No client-supplied actor or role.
  function run(credential, id, allowed, operation) {
    const project = registry.get(id);
    if (!project) return Promise.reject(Object.assign(new Error('Project access denied'), {code:'ACCESS_DENIED'}));
    const result = project.tail.then(async () => {
      let subject;
      try { subject = await authenticate(credential); } catch { deny(); }
      if (!validId(subject)) deny();
      const role = project.membership.get(subject);
      if (!role || (allowed && !allowed.has(role))) deny();
      return operation(project, subject);
    });
    project.tail = result.catch(() => {});
    return result;
  }

  async function current(project) {
    const result = await project.store.read();
    if (result?.state !== 'VALID' || !validSha(result.sha256) || !result.project)
      fail('PROJECT_UNAVAILABLE', 'Shared project requires a valid stored revision');
    return {sha256:result.sha256, project:copy(result.project)};
  }

  return Object.freeze({
    read: (credential, id) => run(credential, id, null, current),
    commit: (credential, id, {expectedSha256, text} = {}) =>
      run(credential, id, writers, async (project, subject) => {
        if (!validSha(expectedSha256) || typeof text !== 'string')
          fail('INVALID_INPUT', 'Explicit base revision and project text required');
        const before = await current(project);
        if (before.sha256 !== expectedSha256)
          fail('CONFLICT', 'Reload the project and explicitly resolve the conflict');
        let saved;
        try { saved = await project.store.save(text, expectedSha256); }
        catch (error) {
          if (error?.message?.startsWith('Stale project revision:'))
            fail('CONFLICT', 'Reload the project and explicitly resolve the conflict');
          throw error;
        }
        if (saved?.state !== 'VALID' || !validSha(saved.sha256) || !saved.project)
          fail('PROJECT_UNAVAILABLE', 'Store did not confirm a valid revision');
        // Attribution is a receipt only; it is not a durable audit record.
        return {subject, previousSha256:before.sha256, sha256:saved.sha256,
          changed:saved.changed === true, project:copy(saved.project), durability:saved.durability ?? null};
      }),
    revoke: (credential, id, subjectToRevoke) =>
      run(credential, id, new Set(['administrator']), async (project, subject) => {
        if (!validId(subjectToRevoke) || subjectToRevoke === subject)
          fail('INVALID_INPUT', 'Administrator cannot revoke their own membership');
        return {revoked:project.membership.delete(subjectToRevoke)};
      })
  });
}
