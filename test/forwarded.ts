

import assert from "assert";
import test from "node:test";
import { IncomingMessage } from "node:http";
import { setConfig } from "../lib/config.ts";


test("parses simple key-value pairs", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const header = "for=1.2.3.4;proto=https;host=example.com";
  const result = parseForwardedHeader(header);
  assert.deepEqual(result, {
    for: "1.2.3.4",
    proto: "https",
    host: "example.com"
  });
});

test("handles quoted values", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const header = 'for="1.2.3.4";proto="https";host="example.com"';
  const result = parseForwardedHeader(header);
  assert.deepEqual(result, {
    for: "1.2.3.4",
    proto: "https",
    host: "example.com"
  });
});

test("handles extra spaces and semicolons", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const header = "for = 1.2.3.4 ; proto = https ; host = example.com ;";
  const result = parseForwardedHeader(header);
  assert.deepEqual(result, {
    for: "1.2.3.4",
    proto: "https",
    host: "example.com"
  });
});

test("returns empty object for empty string", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const result = parseForwardedHeader("");
  assert.deepEqual(result, {});
});

test("stops parsing at comma", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const header = "for=1.2.3.4;proto=https,for=5.6.7.8";
  const result = parseForwardedHeader(header);
  assert.deepEqual(result, {
    for: "1.2.3.4",
    proto: "https"
  });
});

test("handles missing values", async () => {
  const { parseForwardedHeader } = await import("../lib/forwarded.js");
  const header = "for=;proto=https";
  const result = parseForwardedHeader(header);
  assert.deepEqual(result, {
    for: "",
    proto: "https"
  });
});

// getRequestOrigin tests

// import { Socket } from "node:net";

function mockIncomingMessage(options: {
  headers?: Record<string, string>,
  socket?: Partial<{ remoteAddress: string, remotePort: number, localAddress: string, localPort: number, encrypted?: boolean }>
}): IncomingMessage {
  const msg = Object.create(IncomingMessage.prototype);
  msg.headers = options.headers || {};

  // Create a plain object for the mock socket
  const socket = {
    remoteAddress: options.socket?.remoteAddress ?? "10.0.0.1",
    remotePort: options.socket?.remotePort ?? 12345,
    localAddress: options.socket?.localAddress ?? "127.0.0.1",
    localPort: options.socket?.localPort ?? 80,
    encrypted: options.socket?.encrypted ?? false,
    remoteFamily: "IPv4"
  };

  msg.socket = socket;
  return msg;
}

test("getRequestOrigin parses forwarded header with proto and host", async () => {
  const { getRequestOrigin } = await import("../lib/forwarded.js");
  const socket = {
    remoteAddress: "10.0.0.1",
    remotePort: 12345,
    localAddress: "127.0.0.1",
    localPort: 8080,
    encrypted: false,
    remoteFamily: "IPv4"
  };
  const req = mockIncomingMessage({
    headers: {
      host: "original.com",
      forwarded: "for=1.2.3.4;proto=https;host=example.com"
    },
    socket: socket
  });
  const origin = getRequestOrigin(req, () => ({
    localAddress: socket.localAddress,
    localPort: socket.localPort,
    remoteAddress: "1.2.3.4",
    remotePort: socket.remotePort,
    remoteFamily: socket.remoteFamily as "IPv4" | "IPv6"
  }));
  assert.equal(origin.remoteAddress, "1.2.3.4");
  assert.equal(origin.host, "example.com");
  assert.equal(origin.encrypted, true);
  assert.equal(origin.localPort, 443);
});

test("getRequestOrigin parses forwarded header with IPv6 and port", async() => {
  setConfig("FORWARDED_HEADER", "0.0.0.0/0");
  const { parseForwardedHeader, getRequestOrigin } = await import("../lib/forwarded.js")
  const socket = {
      remoteAddress: "fe80::1",
      remotePort: 12345,
      localAddress: "127.0.0.1",
      localPort: 8080,
      encrypted: false,
      remoteFamily: "IPv6"
  };
  const req = mockIncomingMessage({
    headers: {
      host: "original.com",
      forwarded: "for=[2001:db8::1]:8080;proto=http;host=example.com:8080"
    },
    socket: socket
  });
  const origin = getRequestOrigin(req, () => ({
    localAddress: socket.localAddress,
    localPort: socket.localPort,
    remoteAddress: "2001:db8::1",
    remotePort: 8080,
    remoteFamily: socket.remoteFamily as "IPv4" | "IPv6"
  }));
  assert.equal(origin.remoteAddress, "2001:db8::1");
  assert.equal(origin.remotePort, 8080);
  assert.equal(origin.host, "example.com:8080");
  assert.equal(origin.localPort, 8080);
  assert.equal(origin.encrypted, false);
});

test("getRequestOrigin falls back to socket info if no forwarded header", async () => {
  setConfig("FORWARDED_HEADER", "0.0.0.0/0");
  const { parseForwardedHeader, getRequestOrigin } = await import("../lib/forwarded.js")
  const socket = {
      remoteAddress: "fe80::1",
      remotePort: 12345,
      localAddress: "127.0.0.1",
      localPort: 8080,
      encrypted: false,
      remoteFamily: "IPv6"
  };


  const req = mockIncomingMessage({
    headers: {
      host: "original.com"
    },
    socket: socket
  });
  const origin = getRequestOrigin(req, (soc) => ({
    localAddress: socket.localAddress,
    localPort: socket.localPort,
    remoteAddress: socket.remoteAddress,
    remotePort: socket.remotePort,
    remoteFamily: socket.remoteFamily as "IPv4" | "IPv6"
  }));
  assert.equal(origin.remoteAddress, "fe80::1");
  assert.equal(origin.host, "original.com");
  assert.equal(origin.localPort, 8080);
  assert.equal(origin.encrypted, false);
});
