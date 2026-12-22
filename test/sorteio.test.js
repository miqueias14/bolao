import { test } from "node:test";
import assert from "node:assert/strict";
import { quandoSera } from "../docs/sorteio.js";

for (const [quando, texto] of [
  ["2026-12-22T17:00:00Z", "Faltam 9 dias"],
  ["2026-12-23T02:00:00Z", "Faltam 9 dias"], // ainda é dia 22 no Brasil
  ["2026-12-30T12:00:00Z", "É amanhã"],
  ["2026-12-31T12:00:00Z", "É hoje"],
  ["2027-01-02T12:00:00Z", "Já aconteceu"],
]) test(`em ${quando} diz "${texto}"`, () => assert.equal(quandoSera(new Date(quando)), texto));
