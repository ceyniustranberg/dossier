import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isLocalRequest } from "./local.ts";

describe("only this machine may talk to Dossier", () => {
  test("a browser tab or a command-line client on this machine gets through", () => {
    for (const host of ["localhost:4747", "127.0.0.1:4747", "[::1]:4747", "localhost", "LOCALHOST:4747"]) assert.equal(isLocalRequest(host, null), true, host);
    assert.equal(isLocalRequest("localhost:4747", "http://localhost:4747"), true);
    assert.equal(isLocalRequest("127.0.0.1:4747", "http://localhost:4747"), true);
  });

  test("a page on another site is refused, whatever it asks for", () => {
    assert.equal(isLocalRequest("localhost:4747", "https://evil.example"), false);
    assert.equal(isLocalRequest("localhost:4747", "null"), false);
    assert.equal(isLocalRequest("localhost:4747", ""), false);
  });

  test("a domain name pointed at 127.0.0.1 is refused by its Host header", () => {
    for (const host of ["evil.example:4747", "localhost.evil.example", "127.0.0.1.evil.example:4747", "evil.example"]) assert.equal(isLocalRequest(host, null), false, host);
    assert.equal(isLocalRequest("evil.example:4747", "http://evil.example:4747"), false);
  });

  test("a request with no usable Host header is refused", () => {
    for (const host of [null, "", "not a host", "localhost:4747/../x"]) assert.equal(isLocalRequest(host as string | null, null), false, String(host));
  });
});
