import test from "node:test";
import assert from "node:assert/strict";
import { memeCouleur } from "../src/lib/couleur-accent.js";

test("memeCouleur : l'accent blanc vaut l'encre, une teinte franche non", () => {
  assert.equal(memeCouleur("242 242 240", " 242 242 240"), true);
  assert.equal(memeCouleur("235 236 233", "242 242 240"), true);
  assert.equal(memeCouleur("167 171 237", "242 242 240"), false);
  assert.equal(memeCouleur("", "242 242 240"), false);
});
