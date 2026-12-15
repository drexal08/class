import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  platformAttention,
  type AttentionAccount,
  type AttentionSchool,
} from "./attention";

const school = (
  name: string,
  admins: string[] = ["admin@example.com"],
  disabled = false,
): AttentionSchool => ({ name, admins, disabled });

const account = (
  email: string,
  role = "STUDENT",
  schools: string[] = [],
  cohorts: string[] = ["S4"],
): AttentionAccount => ({ email, role, schools, cohorts });

describe("what the platform console should surface first", () => {
  it("says nothing when every school has an admin and every account is placed", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [account("student@example.com")],
    });
    assert.deepEqual(items, []);
  });

  it("flags a school with no active admin as a warning", () => {
    const items = platformAttention({
      schools: [school("Cornerstone", [])],
      accounts: [],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].severity, "warning");
    assert.equal(items[0].tab, "schools");
    assert.match(items[0].title, /1 school has no active admin/);
    assert.match(items[0].detail, /Cornerstone/);
  });

  it("counts the schools, not the admins, when several are unadministered", () => {
    const items = platformAttention({
      schools: [school("A", []), school("B", []), school("C")],
      accounts: [],
    });
    assert.match(items[0].title, /2 schools have no active admin/);
    assert.match(items[0].detail, /A, B/);
  });

  it("does not ask for an admin on a school that is switched off", () => {
    const items = platformAttention({
      schools: [school("A", [], true)],
      accounts: [],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].key, "disabled-schools");
    assert.equal(items[0].severity, "info");
  });

  it("lists a switched-off school separately from an unadministered one", () => {
    const items = platformAttention({
      schools: [school("A", []), school("B", ["x"], true)],
      accounts: [],
    });
    assert.deepEqual(
      items.map((item) => item.key),
      ["school-without-admin", "disabled-schools"],
    );
  });

  it("flags students who belong to no school and no cohort", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [
        account("placed@example.com"),
        account("loose@example.com", "STUDENT", [], []),
      ],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].key, "student-without-school");
    assert.match(items[0].title, /1 student account is in no school or cohort/);
  });

  it("sends the unplaced students to the panel that sets them aside", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [account("loose@example.com", "STUDENT", [], [])],
    });
    assert.equal(items[0].tab, "people");
  });

  it("does not flag a student who is only in a cohort", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [account("student@example.com", "STUDENT", [], ["S4"])],
    });
    assert.deepEqual(items, []);
  });

  it("does not call a teacher without a school an unplaced student", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [account("teacher@example.com", "TEACHER", [], [])],
    });
    assert.deepEqual(items, []);
  });

  it("finds an address shared by two accounts, ignoring case and space", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [
        account("Same@Example.com "),
        account("same@example.com"),
        account("other@example.com"),
      ],
    });
    assert.deepEqual(
      items.map((item) => item.key),
      ["duplicate-accounts"],
    );
    assert.match(items[0].title, /1 address is on more than one account/);
  });

  it("counts two separate duplicated addresses twice", () => {
    const items = platformAttention({
      schools: [school("Cornerstone")],
      accounts: [
        account("a@example.com"),
        account("a@example.com"),
        account("b@example.com"),
        account("b@example.com"),
      ],
    });
    assert.match(items[0].title, /2 addresses are on more than one account/);
  });

  it("cuts a long list of names instead of trailing off", () => {
    const items = platformAttention({
      schools: [
        school("Alpha", []),
        school("Beta", []),
        school("Gamma", []),
        school("Delta", []),
        school("Epsilon", []),
      ],
      accounts: [],
    });
    assert.match(items[0].detail, /Alpha, Beta, Gamma and 2 more/);
  });

  it("places the blocking finding first", () => {
    const items = platformAttention({
      schools: [school("A", []), school("B", ["x"], true)],
      accounts: [account("a@example.com", "STUDENT", []), account("b@example.com"), account("b@example.com")],
    });
    assert.equal(items[0].severity, "warning");
    assert.equal(items[0].key, "school-without-admin");
  });
});
