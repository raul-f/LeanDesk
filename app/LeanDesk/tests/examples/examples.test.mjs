import test from 'node:test'
import { withDesk } from './harness.mjs'
import { exercise } from './suite.mjs'

test('LeanDesk worksheets', (t) => exercise(t, withDesk))
