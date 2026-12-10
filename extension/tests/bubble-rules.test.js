import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/bubble-rules.js";

const { hostBlocked, shouldShow, addToBlocklist } = globalThis.LingoBubbleRules;

test("hostBlocked matches exact hosts and subdomains", () => {
  const list = "bank.com\nmail.google.com";
  assert.equal(hostBlocked("bank.com", list), true);
  assert.equal(hostBlocked("online.bank.com", list), true);
  assert.equal(hostBlocked("mail.google.com", list), true);
  assert.equal(hostBlocked("docs.google.com", list), false);
  assert.equal(hostBlocked("notbank.com", list), false);
});

test("hostBlocked ignores www, case, blank lines and comments", () => {
  assert.equal(hostBlocked("www.Example.com", "  EXAMPLE.com \n\n# note"), true);
});

test("hostBlocked accepts pasted URLs", () => {
  assert.equal(hostBlocked("github.com", "https://github.com/some/repo"), true);
});

test("shouldShow needs the feature on and some selected text", () => {
  const base = { enabled: true, text: "hello", hostname: "a.com", blocklist: "" };
  assert.equal(shouldShow(base), true);
  assert.equal(shouldShow({ ...base, enabled: false }), false);
  assert.equal(shouldShow({ ...base, text: "   " }), false);
});

test("shouldShow is false on blocked sites", () => {
  assert.equal(shouldShow({ enabled: true, text: "hi", hostname: "bank.com", blocklist: "bank.com" }), false);
});

test("shouldShow is false for very long selections", () => {
  assert.equal(shouldShow({ enabled: true, text: "x".repeat(5001), hostname: "a.com", blocklist: "" }), false);
});

test("addToBlocklist appends the host without www, once", () => {
  assert.equal(addToBlocklist("", "www.bank.com"), "bank.com");
  assert.equal(addToBlocklist("a.com", "b.com"), "a.com\nb.com");
  assert.equal(addToBlocklist("a.com\nb.com", "b.com"), "a.com\nb.com");
});

test("addToBlocklist keeps the user's comments and formatting", () => {
  assert.equal(addToBlocklist("# banks\nbank.com\n", "shop.com"), "# banks\nbank.com\nshop.com");
});

test("hostBlocked accepts wildcard entries", () => {
  assert.equal(hostBlocked("online.mybank.com", "*.mybank.com"), true);
  assert.equal(hostBlocked("mybank.com", "*.mybank.com"), true);
});

test("hostBlocked ignores ports in entries", () => {
  assert.equal(hostBlocked("intranet", "intranet:8443"), true);
  assert.equal(hostBlocked("localhost", "localhost:3000/app"), true);
});

const { keyboardPoint } = globalThis.LingoBubbleRules;

test("keyboardPoint uses the text field when the selection is inside one", () => {
  const fieldRect = { left: 100, bottom: 300, right: 600, top: 200 };
  assert.deepEqual(keyboardPoint({ fieldRect, rangeRects: [] }), { x: 100, y: 300 });
});

test("keyboardPoint uses the end of the page selection otherwise", () => {
  const rangeRects = [{ right: 50, bottom: 20 }, { right: 80, bottom: 40 }];
  assert.deepEqual(keyboardPoint({ fieldRect: null, rangeRects }), { x: 80, y: 40 });
});

test("keyboardPoint is null without a field or selection rects", () => {
  assert.equal(keyboardPoint({ fieldRect: null, rangeRects: [] }), null);
});
