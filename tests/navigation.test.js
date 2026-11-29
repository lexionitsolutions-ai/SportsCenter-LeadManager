import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIMARY_PAGES,TOOL_PAGES,homeForRole,primaryForRole,toolsForRole} from '../src/navigation.js';

test('administrators open Enquiry and get Dashboard and three business destinations',()=>{
 assert.equal(homeForRole('admin'),'inquiries');
 assert.deepEqual(primaryForRole('admin'),['dashboard','inquiries','sales','services']);
 assert.equal(new Set(PRIMARY_PAGES).size,4);
 assert.equal(TOOL_PAGES.at(-1),'machines');
 assert.ok(TOOL_PAGES.includes('staff')&&TOOL_PAGES.includes('agent'));
});
test('technician navigation retains its service-only permissions',()=>{
 assert.equal(homeForRole('technician'),'services');
 assert.deepEqual(primaryForRole('technician'),['services']);
 assert.deepEqual(toolsForRole('technician'),['services']);
});
