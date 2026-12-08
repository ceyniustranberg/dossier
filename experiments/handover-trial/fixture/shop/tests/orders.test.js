import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../src/db.js";
import { createQueue } from "../src/queue.js";
import { confirmOrder, emailJob } from "../src/orders.js";

test("confirming an order emails the customer that it is paid", async () => {
  const db = createDb(), queue = createQueue(), outbox = [];
  queue.on("email", emailJob(db, outbox));
  await confirmOrder(db, queue, { id: "o1", total: 42 });
  await queue.drain();
  assert.equal(outbox[0].subject, "Order o1 is paid");
});
