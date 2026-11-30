// Private source evidence only: this validates recorded coverage, never performs
// discovery or certifies that a human/model actually read the source messages.
const fail = message => { throw Object.assign(new Error(message), {code: 'LIFESTYLE_COVERAGE_INCOMPLETE'}); };
const check = (condition, message) => { if (!condition) fail(message); };
const id = value => typeof value === 'string' && value.trim().length > 0;
const sorted = values => [...values].sort();
const same = (left, right) => JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
function timestamp(value, startedAt, now, label) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  check(Number.isFinite(time) && time >= startedAt && time <= now, `Lifestyle ${label} must be an actual check during this run`);
  return time;
}
function uniqueIds(values, label) {
  check(Array.isArray(values) && values.every(id), `Lifestyle ${label} has invalid identities`);
  check(new Set(values).size === values.length, `Lifestyle ${label} has duplicate identities`);
  return values;
}
function inventoryScope(scope, name, method, startedAt, now, receiptTime) {
  check(scope?.scope === name && scope.complete === true, `Complete the Lifestyle ${name} inventory`);
  const pages = method === 'browser-ui' ? scope.steps : scope.pages;
  check(Array.isArray(pages) && pages.length > 0, `Record the actual Lifestyle ${name} inventory steps, including empty results`);
  const ids = []; let previousCursor = null;
  if (method === 'browser-ui') check(scope.endReached === true, `Reach the end of the Lifestyle ${name} inventory`);
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    check(timestamp(page?.checkedAt, startedAt, now, 'inventory page') <= receiptTime, 'Lifestyle inventory receipt predates a recorded page');
    ids.push(...uniqueIds(page.chatIds, 'inventory page'));
    if (method === 'browser-ui') check(page.step === i + 1, 'Lifestyle browser inventory steps must be consecutive');
    else {
      check(page.requestCursor === previousCursor, 'Lifestyle connector inventory pagination is incomplete');
      check(page.nextCursor === null || id(page.nextCursor), 'Lifestyle connector inventory has an invalid next cursor');
      check(i === pages.length - 1 ? page.nextCursor === null : page.nextCursor !== null, 'Finish every Lifestyle connector inventory page');
      if (page.nextCursor !== null) check(!pages.slice(0, i + 1).some(p => p.requestCursor === page.nextCursor), 'Lifestyle connector inventory repeated a cursor');
      previousCursor = page.nextCursor;
    }
  }
  // Visible UI scroll steps can overlap. Connector pages must not repeat items.
  if (method === 'connector') uniqueIds(ids, 'connector inventory');
  return [...new Set(ids)];
}
export function assertLifestyleCoverage({connections, interests, startedAt, now = Date.now()}) {
  const start = typeof startedAt === 'string' ? Date.parse(startedAt) : NaN;
  check(Number.isFinite(start) && Number.isFinite(now) && start <= now, 'A real run start is required for Lifestyle coverage');
  const project = connections?.preferenceChatProject, inventory = connections?.preferenceChats;
  check(id(project?.projectId) && project.required === true && project.includeArchived === true && project.discoverEveryRun === true, 'Require discovery of every active and archived Lifestyle chat');
  check(project.inventoryComplete === true, 'Lifestyle inventory discovery is incomplete');
  timestamp(project.inventoryObservedAt, start, now, 'inventory discovery');
  check(Array.isArray(inventory) && inventory.every(chat => typeof chat.archived === 'boolean'), 'Lifestyle inventory must identify active and archived chats');
  const inventoryIds = uniqueIds(inventory.map(chat => chat.id), 'inventory');
  const receipt = project.inventoryCoverage;
  check(receipt?.version === 1 && receipt.projectId === project.projectId && ['connector', 'browser-ui'].includes(receipt.method), 'Record current Lifestyle inventory coverage evidence');
  const receiptTime = timestamp(receipt.checkedAt, start, now, 'inventory receipt');
  for (const scope of ['active', 'archived']) {
    const actual = inventoryScope(receipt[scope], scope, receipt.method, start, now, receiptTime);
    const expected = inventory.filter(chat => chat.archived === (scope === 'archived')).map(chat => chat.id);
    check(same(actual, expected), `Lifestyle ${scope} discovery does not match the current inventory`);
  }
  const checkpoint = interests?.lifestyleReviewCheckpoint;
  check(checkpoint?.projectId === project.projectId && checkpoint.complete === true, 'Complete the current Lifestyle project review');
  timestamp(checkpoint.discoveredAt, start, now, 'review discovery');
  const reviewedAt = timestamp(checkpoint.reviewedAt, start, now, 'review completion');
  check(Array.isArray(checkpoint.chats), 'Record per-chat Lifestyle message coverage');
  const reviewedIds = uniqueIds(checkpoint.chats.map(chat => chat.chatId), 'review checkpoint');
  check(same(reviewedIds, inventoryIds), 'Lifestyle message review must cover exactly the current inventory');
  for (const chat of checkpoint.chats) {
    check(chat.complete === true, 'A required Lifestyle chat remains unread');
    const observedAt = timestamp(chat.reviewedAt, start, now, 'chat review');
    check(observedAt <= reviewedAt, 'Lifestyle review completion predates a chat review');
    const method = chat.checkpointMethod || 'connector';
    check(['connector', 'browser-ui'].includes(method), 'Unknown Lifestyle message checkpoint method');
    if (chat.empty === true) {
      check(!chat.latestReviewedMessageId && !chat.latestReviewedMessageHash && !chat.latestReviewedSourceDate, 'An empty Lifestyle chat cannot have a message checkpoint');
    } else if (method === 'browser-ui') {
      check(/^[a-f0-9]{64}$/.test(chat.latestReviewedMessageHash || ''), 'Record the actual visible Lifestyle user-message checkpoint');
    } else {
      check(id(chat.latestReviewedMessageId), 'Record the actual latest reviewed Lifestyle message identity');
      check(id(chat.latestReviewedSourceDate), 'Record the actual Lifestyle message source date');
    }
    if (chat.latestReviewedSourceDate != null) {
      const sourceDate = Date.parse(chat.latestReviewedSourceDate);
      check(Number.isFinite(sourceDate) && sourceDate <= observedAt, 'Lifestyle message source date is invalid or in the future');
    }
  }
  return {complete: true, inventoryCount: inventoryIds.length, activeCount: inventory.filter(chat => !chat.archived).length, archivedCount: inventory.filter(chat => chat.archived).length, reviewedCount: reviewedIds.length, discoveredAt: project.inventoryObservedAt, reviewedAt: checkpoint.reviewedAt};
}
