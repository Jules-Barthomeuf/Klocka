import test from "node:test";
import assert from "node:assert/strict";
import { estSuivi, evenementsDepuis } from "./simulateur-suivi.js";

test("estSuivi : l'équipe n'est pas suivie", () => {
  assert.equal(estSuivi({ role: "admin" }), false);
  assert.equal(estSuivi({ role: "user" }), true);
  assert.equal(estSuivi(null), false);
});

test("evenementsDepuis : l'ouverture puis les questions, après la dernière lecture", () => {
  const s = [{ session: "a", nom: "Paul", projet: "KFC", ouverte_le: "2026-12-05T08:00:00Z", messages: [{ le: "2026-12-05T08:01:00Z", question: "Bon projet ?" }, { le: "2026-12-05T07:00:00Z", question: "vieux" }] }];
  const ev = evenementsDepuis(s, "2026-12-05T07:30:00Z");
  assert.deepEqual(ev.map((e) => e.type), ["ouverture", "message"]);
  assert.equal(ev[1].question, "Bon projet ?");
  assert.equal(evenementsDepuis(s, "2026-12-05T08:00:30Z").length, 1);
});
