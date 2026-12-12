import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesMagicBytes } from "../src/validate.js";

test("accepts real PDF, PNG and JPEG signatures", () => {
  assert.equal(matchesMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "application/pdf"), true);
  assert.equal(matchesMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]), "image/png"), true);
  assert.equal(matchesMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"), true);
});

test("rejects a file whose content does not match its declared type", () => {
  assert.equal(matchesMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), "application/pdf"), false);
  assert.equal(matchesMagicBytes(new Uint8Array([1, 2, 3]), "text/plain"), false);
});
