import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROJECTS, ROLE_LABELS, TOPIC_LABELS, chosenIds } from './topics.mjs';
import { PROJECTS as UPDATE_PROJECTS } from './email/update.mjs';
import { roleTopicMap, topicMap, topicsFor, experienceTopic } from './index.mjs';

test('chosenIds keeps known ids once, in the map order', () => {
  assert.deepEqual(chosenIds(['react', 'c', 'react'], TOPIC_LABELS), ['c', 'react']);
  assert.deepEqual(chosenIds(['role-baker-hill-intern'], ROLE_LABELS), ['role-baker-hill-intern']);
  assert.deepEqual(chosenIds(['b', 'a'], new Map([['a', 1], ['b', 2]])), ['a', 'b']);
});

test('chosenIds refuses anything that is not a non-empty list of known ids', () => {
  const bad = [undefined, null, 'c', {}, [], [1], ['nope'], ['c', 'nope'], ['__proto__'], ['constructor'], ['toString'], [['c']], Array(21).fill('c')];
  for (const value of bad) assert.equal(chosenIds(value, TOPIC_LABELS), null, JSON.stringify(value));
  assert.equal(chosenIds(['toString'], new Map()), null);
});

test('PROJECTS is the email module\'s own map, not a copy', () => {
  assert.equal(PROJECTS, UPDATE_PROJECTS);
});

test('topicsFor reads NEWSLETTER_TOPICS once for any key list', () => {
  const env = { NEWSLETTER_TOPICS: { qpu: 'q-1', experience: 'e-1', 'role-baker-hill-intern': 'r-1', flinstone: 'bad id' } };
  assert.deepEqual([...topicsFor(env, ['qpu', 'flinstone', 'nope'])], [['qpu', 'q-1']]);
  assert.deepEqual([...topicsFor({ NEWSLETTER_TOPICS: JSON.stringify(env.NEWSLETTER_TOPICS) }, ['experience'])], [['experience', 'e-1']]);
  for (const NEWSLETTER_TOPICS of [undefined, '', 'not json', '[]', ['qpu'], null, 5]) assert.equal(topicsFor({ NEWSLETTER_TOPICS }, ['qpu']).size, 0);
  assert.equal(topicsFor({ NEWSLETTER_TOPICS: {} }, ['toString']).size, 0);
});

test('topicMap, roleTopicMap and experienceTopic are views of topicsFor', () => {
  const env = { NEWSLETTER_TOPICS: { qpu: 'q-1', experience: 'e-1', 'role-emr-client-project': 'r-1', 'role-unknown': 'x-1' } };
  assert.deepEqual([...topicMap(env)], [['qpu', 'q-1']]);
  assert.deepEqual([...roleTopicMap(env)], [['role-emr-client-project', 'r-1']]);
  assert.equal(experienceTopic(env), 'e-1');
});
